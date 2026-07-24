import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  verifyWalletSession,
  WALLET_SESSION_COOKIE,
} from "@/lib/wallet/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const PRIVATE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
  Vary: "Cookie",
};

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
      "Observer account query failed:",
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
