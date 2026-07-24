import { getSupabaseAdminClient } from "@/lib/supabase/admin";

const NONCE_TTL_MS = 5 * 60 * 1000;

function requireAdminClient() {
  const client = getSupabaseAdminClient();
  if (!client) {
    throw new Error("Supabase service-role credentials are not configured.");
  }
  return client;
}

export async function issueReadingNonce() {
  const supabase = requireAdminClient();
  const nonce = crypto.randomUUID().replaceAll("-", "");
  const now = Date.now();
  const expiresAt = new Date(now + NONCE_TTL_MS).toISOString();
  const { error } = await supabase.from("wallet_nonces").insert({
    nonce,
    expires_at: expiresAt,
  });

  if (error) {
    throw new Error("Could not persist a wallet nonce.");
  }

  return { nonce, expiresAt };
}
