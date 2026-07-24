import "server-only";
import {
  createHash,
  createHmac,
  timingSafeEqual,
} from "node:crypto";
import { isAddress } from "viem";

export const WALLET_SESSION_COOKIE = "wholebody_wallet_session";
export const WALLET_SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

type WalletSessionPayload = {
  version: 1;
  address: string;
  issuedAt: number;
  expiresAt: number;
};

function walletSessionKey() {
  const secret =
    process.env.WALLET_SESSION_SECRET ??
    process.env.NEXTAUTH_SECRET ??
    process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!secret) {
    throw new Error("Wallet session signing is not configured.");
  }

  return createHash("sha256")
    .update("wholebody-wallet-session-v1")
    .update(secret)
    .digest();
}

function signPayload(encodedPayload: string) {
  return createHmac("sha256", walletSessionKey())
    .update(encodedPayload)
    .digest("base64url");
}

export function createWalletSession(address: string) {
  const issuedAt = Math.floor(Date.now() / 1000);
  const payload: WalletSessionPayload = {
    version: 1,
    address: address.toLowerCase(),
    issuedAt,
    expiresAt: issuedAt + WALLET_SESSION_MAX_AGE_SECONDS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString(
    "base64url",
  );

  return `${encodedPayload}.${signPayload(encodedPayload)}`;
}

export function verifyWalletSession(token: string | undefined) {
  if (!token) return null;

  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encodedPayload, providedSignature] = parts;

  let expected: Buffer;
  let provided: Buffer;
  try {
    expected = Buffer.from(signPayload(encodedPayload), "base64url");
    provided = Buffer.from(providedSignature, "base64url");
  } catch {
    return null;
  }

  if (
    expected.length !== provided.length ||
    !timingSafeEqual(expected, provided)
  ) {
    return null;
  }

  try {
    const payload = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8"),
    ) as Partial<WalletSessionPayload>;
    const now = Math.floor(Date.now() / 1000);

    if (
      payload.version !== 1 ||
      typeof payload.address !== "string" ||
      !isAddress(payload.address) ||
      typeof payload.issuedAt !== "number" ||
      typeof payload.expiresAt !== "number" ||
      payload.issuedAt > now + 30 ||
      payload.expiresAt <= now ||
      payload.expiresAt - payload.issuedAt >
        WALLET_SESSION_MAX_AGE_SECONDS
    ) {
      return null;
    }

    return {
      address: payload.address.toLowerCase(),
      issuedAt: payload.issuedAt,
      expiresAt: payload.expiresAt,
    };
  } catch {
    return null;
  }
}
