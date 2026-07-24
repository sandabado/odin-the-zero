import { NextResponse } from "next/server";
import { issueReadingNonce } from "@/lib/wallet/nonce-store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST() {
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
