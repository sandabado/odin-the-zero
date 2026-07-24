-- Model nullable Stripe fields as optional RPC arguments so generated
-- TypeScript types match the real PostgreSQL contract.

drop function if exists public.upsert_guild_membership_from_stripe(
  text,
  text,
  text,
  text,
  text,
  integer,
  text,
  timestamptz,
  timestamptz,
  timestamptz,
  boolean,
  timestamptz,
  jsonb,
  bigint,
  text
);

create function public.upsert_guild_membership_from_stripe(
  p_wallet_address text,
  p_stripe_subscription_id text,
  p_status text,
  p_tier text,
  p_amount_cents integer,
  p_currency text,
  p_started_at timestamptz,
  p_cancel_at_period_end boolean,
  p_metadata jsonb,
  p_event_created bigint,
  p_event_id text,
  p_stripe_customer_id text default null,
  p_current_period_start timestamptz default null,
  p_current_period_end timestamptz default null,
  p_canceled_at timestamptz default null
)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  applied boolean;
begin
  insert into public.guild_memberships (
    wallet_address,
    stripe_customer_id,
    stripe_subscription_id,
    status,
    tier,
    amount_cents,
    currency,
    started_at,
    current_period_start,
    current_period_end,
    cancel_at_period_end,
    canceled_at,
    metadata,
    last_stripe_event_created,
    last_stripe_event_id
  )
  values (
    p_wallet_address,
    p_stripe_customer_id,
    p_stripe_subscription_id,
    p_status,
    p_tier,
    p_amount_cents,
    p_currency,
    p_started_at,
    p_current_period_start,
    p_current_period_end,
    p_cancel_at_period_end,
    p_canceled_at,
    coalesce(p_metadata, '{}'::jsonb),
    p_event_created,
    p_event_id
  )
  on conflict (stripe_subscription_id)
  do update set
    wallet_address = excluded.wallet_address,
    stripe_customer_id = excluded.stripe_customer_id,
    status = excluded.status,
    tier = excluded.tier,
    amount_cents = excluded.amount_cents,
    currency = excluded.currency,
    started_at = excluded.started_at,
    current_period_start = excluded.current_period_start,
    current_period_end = excluded.current_period_end,
    cancel_at_period_end = excluded.cancel_at_period_end,
    canceled_at = excluded.canceled_at,
    metadata = public.guild_memberships.metadata || excluded.metadata,
    last_stripe_event_created = excluded.last_stripe_event_created,
    last_stripe_event_id = excluded.last_stripe_event_id
  where public.guild_memberships.last_stripe_event_created is null
    or excluded.last_stripe_event_created >=
      public.guild_memberships.last_stripe_event_created
  returning true into applied;

  return coalesce(applied, false);
end;
$$;

revoke all on function public.upsert_guild_membership_from_stripe(
  text,
  text,
  text,
  text,
  integer,
  text,
  timestamptz,
  boolean,
  jsonb,
  bigint,
  text,
  text,
  timestamptz,
  timestamptz,
  timestamptz
) from public, anon, authenticated;
grant execute on function public.upsert_guild_membership_from_stripe(
  text,
  text,
  text,
  text,
  integer,
  text,
  timestamptz,
  boolean,
  jsonb,
  bigint,
  text,
  text,
  timestamptz,
  timestamptz,
  timestamptz
) to service_role;

notify pgrst, 'reload schema';
