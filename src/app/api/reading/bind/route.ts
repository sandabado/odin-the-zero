import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getAddress, verifyMessage, type Hex } from "viem";
import { buildReadingClaimMessage, type PublicReadingClaim } from "@/lib/wallet/reading-claim";
import { issueReadingNonce } from "@/lib/wallet/nonce-store";
import {
  createWalletSession,
  verifyWalletSession,
  WALLET_SESSION_COOKIE,
  WALLET_SESSION_MAX_AGE_SECONDS,
} from "@/lib/wallet/session";
import { HOUSES, pillarForElement } from "@/lib/reading/house-calculator";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

type BindPayload = {
  action?: unknown;
  address?: unknown;
  signature?: unknown;
  chainId?: unknown;
  nonce?: unknown;
  issuedAt?: unknown;
  expirationTime?: unknown;
  claimHash?: unknown;
  reading?: unknown;
};

const HASH_PATTERN = /^0x[0-9a-f]{64}$/i;
const NONCE_PATTERN = /^[0-9a-f]{32}$/i;

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PRIVATE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
  Vary: "Cookie",
};

function parseReading(value: unknown): PublicReadingClaim | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Record<string, unknown>;
  if (
    !Number.isInteger(candidate.house) ||
    typeof candidate.house !== "number" ||
    candidate.house < 1 ||
    candidate.house > HOUSES.length ||
    typeof candidate.element !== "string" ||
    typeof candidate.archetype !== "string" ||
    typeof candidate.pillar !== "string"
  ) {
    return null;
  }

  const canonicalHouse = HOUSES[candidate.house - 1];
  if (
    candidate.element !== canonicalHouse.element ||
    candidate.archetype !== canonicalHouse.archetype ||
    candidate.pillar !== pillarForElement(canonicalHouse.element)
  ) {
    return null;
  }

  return {
    house: candidate.house,
    element: candidate.element,
    archetype: candidate.archetype,
    pillar: candidate.pillar,
  };
}

export async function POST(request: Request) {
  let body: BindPayload;
  try {
    body = (await request.json()) as BindPayload;
  } catch {
    return NextResponse.json(
      { error: "Reading claim must be valid JSON." },
      { status: 400 },
    );
  }

  if (body.action === "nonce") {
    try {
      const nonce = await issueReadingNonce();
      return NextResponse.json(nonce, {
        headers: { "Cache-Control": "no-store" },
      });
    } catch {
      console.error("Reading nonce issuance failed.");
      return NextResponse.json(
        { error: "Secure wallet binding is temporarily unavailable." },
        {
          status: 503,
          headers: { "Cache-Control": "no-store" },
        },
      );
    }
  }

  const reading = parseReading(body.reading);
  if (
    typeof body.address !== "string" ||
    typeof body.signature !== "string" ||
    typeof body.chainId !== "number" ||
    !Number.isSafeInteger(body.chainId) ||
    body.chainId <= 0 ||
    typeof body.nonce !== "string" ||
    typeof body.issuedAt !== "string" ||
    typeof body.expirationTime !== "string" ||
    typeof body.claimHash !== "string" ||
    !reading ||
    !HASH_PATTERN.test(body.claimHash) ||
    !NONCE_PATTERN.test(body.nonce)
  ) {
    return NextResponse.json({ error: "Incomplete reading claim." }, { status: 400 });
  }

  const issuedAt = Date.parse(body.issuedAt);
  const expirationTime = Date.parse(body.expirationTime);
  const now = Date.now();
  if (!Number.isFinite(issuedAt) || !Number.isFinite(expirationTime)
    || issuedAt > now + 30_000 || expirationTime <= now || expirationTime - issuedAt > 5 * 60 * 1000) {
    return NextResponse.json({ error: "Reading claim has expired." }, { status: 400 });
  }

  let address: `0x${string}`;
  try {
    address = getAddress(body.address);
  } catch {
    return NextResponse.json({ error: "Invalid wallet address." }, { status: 400 });
  }

  const url = new URL(request.url);
  const forwardedHost = request.headers.get("x-forwarded-host");
  const domain = forwardedHost ?? request.headers.get("host") ?? url.host;
  const forwardedProto = request.headers.get("x-forwarded-proto");
  const protocol = forwardedProto ?? url.protocol.replace(":", "");
  const uri = `${protocol}://${domain}`;
  const message = buildReadingClaimMessage({
    domain,
    address,
    uri,
    chainId: body.chainId,
    nonce: body.nonce,
    issuedAt: body.issuedAt,
    expirationTime: body.expirationTime,
    claimHash: body.claimHash,
    reading,
  });

  const valid = await verifyMessage({
    address,
    message,
    signature: body.signature as Hex,
  }).catch(() => false);

  if (!valid) {
    return NextResponse.json({ error: "Signature or nonce verification failed." }, { status: 401 });
  }

  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Reading persistence is not configured." },
      { status: 503 },
    );
  }

  const boundAt = new Date().toISOString();
  const walletAddress = address.toLowerCase();
  const {
    data: persisted,
    error: persistenceError,
  } = await supabase.rpc("bind_dodecanic_reading", {
    p_nonce: body.nonce,
    p_wallet_address: walletAddress,
    p_claim_hash: body.claimHash.toLowerCase(),
    p_house: reading.house,
    p_element: reading.element,
    p_archetype: reading.archetype,
    p_pillar: reading.pillar,
    p_signature: body.signature,
    p_message: message,
    p_chain_id: body.chainId,
    p_bound_at: boundAt,
  });

  if (persistenceError) {
    console.error(
      "Reading persistence failed:",
      persistenceError.code ?? "unknown",
    );
    return NextResponse.json(
      { error: "Your signature was verified, but the reading could not be saved. Please try again." },
      { status: 503 },
    );
  }
  if (!persisted) {
    return NextResponse.json(
      { error: "Signature or nonce verification failed." },
      { status: 401 },
    );
  }

  let sessionToken: string;
  try {
    sessionToken = createWalletSession(walletAddress);
  } catch {
    console.error("Wallet session creation failed.");
    return NextResponse.json(
      { error: "Your reading was saved, but account access could not be created. Please bind again." },
      { status: 503 },
    );
  }

  const response = NextResponse.json({
    bound: true,
    verified: true,
    address,
    reading,
    claimHash: body.claimHash,
    boundAt,
    persisted: true,
    message: "Signature verified. The public reading is saved; birth coordinates remain in this browser.",
  }, {
    headers: { "Cache-Control": "no-store" },
  });

  response.cookies.set(WALLET_SESSION_COOKIE, sessionToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: WALLET_SESSION_MAX_AGE_SECONDS,
    priority: "high",
  });

  return response;
}

export async function GET() {
  const cookieStore = await cookies();
  const session = verifyWalletSession(
    cookieStore.get(WALLET_SESSION_COOKIE)?.value,
  );

  if (!session) {
    return NextResponse.json(
      { error: "Verify your wallet from a reading before opening this account." },
      { status: 401, headers: PRIVATE_HEADERS },
    );
  }

  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Account persistence is not configured." },
      { status: 503, headers: PRIVATE_HEADERS },
    );
  }

  const [readingResult, membershipResult] = await Promise.all([
    supabase
      .from("dodecanic_readings")
      .select("house, element, archetype, pillar, bound_at")
      .eq("wallet_address", session.address)
      .maybeSingle(),
    supabase
      .from("guild_memberships")
      .select(
        "status, tier, amount_cents, currency, started_at, current_period_end, canceled_at, updated_at",
      )
      .eq("wallet_address", session.address)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  if (readingResult.error || membershipResult.error) {
    console.error(
      "ØDIN account query failed:",
      readingResult.error?.code ??
        membershipResult.error?.code ??
        "unknown",
    );
    return NextResponse.json(
      { error: "Your account could not be loaded. Please try again." },
      { status: 503, headers: PRIVATE_HEADERS },
    );
  }

  return NextResponse.json(
    {
      walletAddress: session.address,
      reading: readingResult.data,
      membership: membershipResult.data,
    },
    { headers: PRIVATE_HEADERS },
  );
}
