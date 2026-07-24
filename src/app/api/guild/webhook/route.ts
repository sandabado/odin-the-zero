import { NextRequest, NextResponse } from "next/server";
import type Stripe from "stripe";
import { isAddress } from "viem";
import { getStripeClient } from "@/lib/stripe";
import { getSupabaseAdminClient } from "@/lib/supabaseClient";

export const runtime = "nodejs";

const GUILD_MEMBERSHIP = "sovereign_guild";
const HANDLED_EVENTS = new Set<Stripe.Event.Type>([
  "checkout.session.completed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.paused",
  "customer.subscription.resumed",
  "invoice.payment_failed",
  "invoice.payment_succeeded",
]);

type AdminClient = NonNullable<ReturnType<typeof getSupabaseAdminClient>>;

class WalletIdentityError extends Error {}

function objectId(value: unknown) {
  if (
    value &&
    typeof value === "object" &&
    "id" in value &&
    typeof value.id === "string"
  ) {
    return value.id;
  }
  return null;
}

function relatedId(
  value: string | { id: string } | null | undefined,
): string | null {
  if (typeof value === "string") return value;
  return value?.id ?? null;
}

function walletAddress(value: unknown): string | null {
  return typeof value === "string" && isAddress(value)
    ? value.toLowerCase()
    : null;
}

function toIso(seconds: number | null | undefined): string | null {
  return typeof seconds === "number"
    ? new Date(seconds * 1_000).toISOString()
    : null;
}

function subscriptionPeriod(subscription: Stripe.Subscription) {
  const starts = subscription.items.data
    .map((item) => item.current_period_start)
    .filter(Number.isFinite);
  const ends = subscription.items.data
    .map((item) => item.current_period_end)
    .filter(Number.isFinite);

  return {
    currentPeriodStart: starts.length ? toIso(Math.min(...starts)) : null,
    currentPeriodEnd: ends.length ? toIso(Math.max(...ends)) : null,
  };
}

function subscriptionAmount(subscription: Stripe.Subscription) {
  const item = subscription.items.data[0];
  const unitAmount = item?.price.unit_amount;
  if (typeof unitAmount !== "number") return 1_111;
  return unitAmount * (item.quantity ?? 1);
}

async function existingMembership(
  admin: AdminClient,
  subscriptionId: string,
) {
  const { data, error } = await admin
    .from("guild_memberships")
    .select("wallet_address, stripe_subscription_id")
    .eq("stripe_subscription_id", subscriptionId)
    .maybeSingle();

  if (error) throw error;
  return data;
}

async function customerWallet(
  customer:
    | string
    | Stripe.Customer
    | Stripe.DeletedCustomer
    | null
    | undefined,
) {
  if (!customer) return null;

  const customerRecord =
    typeof customer === "string"
      ? await getStripeClient().customers.retrieve(customer)
      : customer;

  if ("deleted" in customerRecord && customerRecord.deleted) return null;
  return walletAddress(customerRecord.metadata.wallet_address);
}

async function resolveSubscriptionWallet(
  admin: AdminClient,
  subscription: Stripe.Subscription,
) {
  const fromMetadata = walletAddress(subscription.metadata.wallet_address);
  if (fromMetadata) return fromMetadata;

  const membership = await existingMembership(admin, subscription.id);
  const fromMembership = walletAddress(membership?.wallet_address);
  if (fromMembership) return fromMembership;

  return customerWallet(subscription.customer);
}

async function upsertMembership(
  admin: AdminClient,
  subscription: Stripe.Subscription,
  event: Stripe.Event,
  knownWallet?: string | null,
) {
  const existing = await existingMembership(admin, subscription.id);
  const isGuildSubscription =
    subscription.metadata.membership === GUILD_MEMBERSHIP || Boolean(existing);
  if (!isGuildSubscription) return false;

  const wallet =
    knownWallet ??
    walletAddress(existing?.wallet_address) ??
    (await resolveSubscriptionWallet(admin, subscription));
  if (!wallet) {
    throw new WalletIdentityError(
      `Guild subscription ${subscription.id} has no verified wallet identity.`,
    );
  }

  const period = subscriptionPeriod(subscription);
  const customerId = relatedId(subscription.customer);
  const canceledAt = toIso(subscription.canceled_at);
  const { error } = await admin.rpc(
    "upsert_guild_membership_from_stripe",
    {
      p_wallet_address: wallet,
      p_stripe_subscription_id: subscription.id,
      p_status: subscription.status,
      p_tier: "guild",
      p_amount_cents: subscriptionAmount(subscription),
      p_currency: subscription.currency,
      p_started_at:
        toIso(subscription.start_date) ?? new Date().toISOString(),
      p_cancel_at_period_end: subscription.cancel_at_period_end,
      p_metadata: {
        membership: GUILD_MEMBERSHIP,
      },
      p_event_created: event.created,
      p_event_id: event.id,
      ...(customerId ? { p_stripe_customer_id: customerId } : {}),
      ...(period.currentPeriodStart
        ? { p_current_period_start: period.currentPeriodStart }
        : {}),
      ...(period.currentPeriodEnd
        ? { p_current_period_end: period.currentPeriodEnd }
        : {}),
      ...(canceledAt ? { p_canceled_at: canceledAt } : {}),
    },
  );

  if (error) throw error;
  return true;
}

async function retrieveSubscription(
  value: string | Stripe.Subscription | null,
) {
  if (!value) return null;
  return typeof value === "string"
    ? getStripeClient().subscriptions.retrieve(value)
    : value;
}

async function upsertTransaction(
  admin: AdminClient,
  values: {
    amountCents: number;
    currency: string;
    description: string;
    event: Stripe.Event;
    status: "failed" | "pending" | "settled";
    stripeRef: string;
    wallet: string;
    checkoutSessionId?: string;
    subscriptionId?: string;
  },
) {
  const { error } = await admin.rpc(
    "upsert_transaction_from_stripe",
    {
      p_type: "membership",
      p_amount_cents: values.amountCents,
      p_currency: values.currency,
      p_stripe_ref: values.stripeRef,
      p_status: values.status,
      p_description: values.description,
      p_metadata: {
        wallet_address: values.wallet,
        membership: GUILD_MEMBERSHIP,
        ...(values.checkoutSessionId
          ? { checkout_session_id: values.checkoutSessionId }
          : {}),
        ...(values.subscriptionId
          ? { stripe_subscription_id: values.subscriptionId }
          : {}),
      },
      p_event_created: values.event.created,
      p_event_id: values.event.id,
    },
  );

  if (error) throw error;
}

async function processCheckoutSession(
  admin: AdminClient,
  event: Stripe.CheckoutSessionCompletedEvent,
) {
  const session = event.data.object;
  if (
    session.mode !== "subscription" ||
    session.metadata?.membership !== GUILD_MEMBERSHIP
  ) {
    return;
  }

  const subscription = await retrieveSubscription(session.subscription);
  if (!subscription) {
    throw new Error(`Guild checkout ${session.id} has no subscription.`);
  }

  const wallet =
    walletAddress(session.metadata.wallet_address) ??
    walletAddress(subscription.metadata.wallet_address) ??
    (await customerWallet(session.customer));
  if (!wallet) {
    throw new WalletIdentityError(
      `Guild checkout ${session.id} has no verified wallet identity.`,
    );
  }

  await upsertMembership(admin, subscription, event, wallet);

  const invoiceId = relatedId(session.invoice);
  await upsertTransaction(admin, {
    amountCents: session.amount_total ?? subscriptionAmount(subscription),
    currency: session.currency ?? subscription.currency,
    description: "Guild membership — monthly",
    event,
    status:
      session.payment_status === "paid" ||
      session.payment_status === "no_payment_required"
        ? "settled"
        : "pending",
    // The invoice event uses the same reference, so the initial payment remains
    // one ledger row even when Stripe delivers both webhook types.
    stripeRef: invoiceId ?? session.id,
    wallet,
    checkoutSessionId: session.id,
    subscriptionId: subscription.id,
  });
}

function invoiceSubscription(
  invoice: Stripe.Invoice,
): string | Stripe.Subscription | null {
  return invoice.parent?.subscription_details?.subscription ?? null;
}

async function processInvoice(
  admin: AdminClient,
  event:
    | Stripe.InvoicePaymentFailedEvent
    | Stripe.InvoicePaymentSucceededEvent,
) {
  const invoice = event.data.object;
  const subscriptionValue = invoiceSubscription(invoice);
  const subscriptionId = relatedId(subscriptionValue);
  if (!subscriptionId) return;

  const membership = await existingMembership(admin, subscriptionId);
  const parentMetadata =
    invoice.parent?.subscription_details?.metadata ?? undefined;
  const isGuildInvoice =
    parentMetadata?.membership === GUILD_MEMBERSHIP || Boolean(membership);
  if (!isGuildInvoice) return;

  const wallet =
    walletAddress(membership?.wallet_address) ??
    walletAddress(parentMetadata?.wallet_address) ??
    (await customerWallet(invoice.customer));
  if (!wallet) {
    throw new WalletIdentityError(
      `Guild invoice ${invoice.id} has no verified wallet identity.`,
    );
  }

  await upsertTransaction(admin, {
    amountCents:
      event.type === "invoice.payment_succeeded"
        ? invoice.amount_paid
        : invoice.amount_due,
    currency: invoice.currency,
    description:
      event.type === "invoice.payment_succeeded"
        ? "Guild membership — monthly recurring"
        : "Guild membership — payment failed",
    event,
    status:
      event.type === "invoice.payment_succeeded" ? "settled" : "failed",
    stripeRef: invoice.id,
    wallet,
    subscriptionId,
  });
}

async function processEvent(admin: AdminClient, event: Stripe.Event) {
  switch (event.type) {
    case "checkout.session.completed":
      await processCheckoutSession(admin, event);
      break;
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
    case "customer.subscription.paused":
    case "customer.subscription.resumed":
      await upsertMembership(admin, event.data.object, event);
      break;
    case "invoice.payment_failed":
    case "invoice.payment_succeeded":
      await processInvoice(admin, event);
      break;
  }
}

async function releaseEventClaim(admin: AdminClient, eventId: string) {
  const { error } = await admin
    .from("stripe_webhook_events")
    .delete()
    .eq("event_id", eventId);
  if (error) {
    console.error("Could not release failed Stripe event claim", {
      eventId,
      code: error.code,
    });
  }
}

export async function POST(request: NextRequest) {
  const signature = request.headers.get("stripe-signature");
  const webhookSecret =
    process.env.STRIPE_GUILD_WEBHOOK_SECRET ||
    process.env.STRIPE_WEBHOOK_SECRET;

  if (!signature) {
    return NextResponse.json(
      { error: "Stripe signature is missing." },
      { status: 400 },
    );
  }
  if (!webhookSecret) {
    return NextResponse.json(
      { error: "Guild webhook is not configured." },
      { status: 503 },
    );
  }

  let event: Stripe.Event;
  try {
    event = getStripeClient().webhooks.constructEvent(
      await request.text(),
      signature,
      webhookSecret,
    );
  } catch (error) {
    console.error(
      "Guild webhook signature verification failed:",
      error instanceof Error ? error.message : "Unknown error",
    );
    return NextResponse.json(
      { error: "Webhook signature verification failed." },
      { status: 400 },
    );
  }

  if (!HANDLED_EVENTS.has(event.type)) {
    return NextResponse.json({ received: true, handled: false });
  }

  const admin = getSupabaseAdminClient();
  if (!admin) {
    return NextResponse.json(
      { error: "Guild persistence is not configured." },
      { status: 503 },
    );
  }

  const { error: claimError } = await admin
    .from("stripe_webhook_events")
    .insert({
      event_id: event.id,
      event_type: event.type,
      object_id: objectId(event.data.object),
      payload: JSON.parse(JSON.stringify(event)),
      processed_at: new Date().toISOString(),
    });

  const duplicate = claimError?.code === "23505";
  if (claimError && !duplicate) {
    console.error("Could not claim Stripe event", {
      eventId: event.id,
      code: claimError.code,
    });
    return NextResponse.json(
      { error: "Webhook persistence is temporarily unavailable." },
      { status: 503 },
    );
  }

  try {
    await processEvent(admin, event);
    return NextResponse.json({
      received: true,
      handled: true,
      ...(duplicate ? { duplicate: true } : {}),
    });
  } catch (error) {
    // A fresh failed claim is released so Stripe can retry it. A duplicate
    // record may represent a previously completed delivery, so its audit row
    // stays intact while the idempotent effects are retried.
    if (!duplicate) await releaseEventClaim(admin, event.id);
    const isIdentityError = error instanceof WalletIdentityError;
    console.error("Guild Stripe event processing failed", {
      eventId: event.id,
      eventType: event.type,
      reason: error instanceof Error ? error.message : "Unknown error",
    });
    return NextResponse.json(
      {
        error: isIdentityError
          ? "Guild event has no verified wallet identity."
          : "Webhook processing failed.",
      },
      { status: isIdentityError ? 422 : 503 },
    );
  }
}
