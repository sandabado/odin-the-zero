"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAccount } from "wagmi";
import { WalletConnectButton } from "@/components/wallet/WalletConnectButton";

type AccountReading = {
  house: number;
  element: string;
  archetype: string;
  pillar: string;
  bound_at: string;
};

type AccountMembership = {
  status: string;
  tier: string;
  amount_cents: number | null;
  currency: string | null;
  started_at: string | null;
  current_period_end: string | null;
  canceled_at: string | null;
  updated_at: string;
};

type AccountData = {
  walletAddress: string;
  reading: AccountReading | null;
  membership: AccountMembership | null;
};

type AccountResponse = Partial<AccountData> & {
  error?: string;
};

function displayDate(value: string | null) {
  if (!value) return "Not available";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not available";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
  }).format(date);
}

function displayPrice(amount: number | null, currency: string | null) {
  if (amount === null || !currency) return "Not available";
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: currency.toUpperCase(),
    }).format(amount / 100);
  } catch {
    return `${amount / 100} ${currency.toUpperCase()}`;
  }
}

export function AccountDashboard({
  checkoutReturned,
}: {
  checkoutReturned: boolean;
}) {
  const { address, isConnected } = useAccount();
  const [account, setAccount] = useState<AccountData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function loadAccount() {
      setLoading(true);
      setError(null);

      try {
        const response = await fetch("/api/observer/account", {
          cache: "no-store",
          credentials: "same-origin",
          signal: controller.signal,
        });
        const data = (await response.json()) as AccountResponse;
        if (!response.ok) {
          throw new Error(
            data.error ||
              (response.status === 401
                ? "Verify your wallet from a reading to open this account."
                : "Your account could not be loaded."),
          );
        }
        if (
          typeof data.walletAddress !== "string" ||
          data.reading === undefined ||
          data.membership === undefined
        ) {
          throw new Error("The account response was incomplete.");
        }

        setAccount({
          walletAddress: data.walletAddress,
          reading: data.reading,
          membership: data.membership,
        });
      } catch (reason) {
        if (controller.signal.aborted) return;
        setAccount(null);
        setError(
          reason instanceof Error
            ? reason.message
            : "Your account could not be loaded.",
        );
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    void loadAccount();
    return () => controller.abort();
  }, [checkoutReturned, reloadKey]);

  const connectedWalletMismatch = Boolean(
    account?.walletAddress &&
      address &&
      account.walletAddress.toLowerCase() !== address.toLowerCase(),
  );
  const membershipIsActive =
    account?.membership?.status === "active" ||
    account?.membership?.status === "trialing";

  return (
    <main className="observer-account-page">
      <header className="observer-account-hero">
        <p>Wallet-bound profile</p>
        <h1>Your Observer Account</h1>
        <span>
          One public address. One private origin. One place to re-enter the
          field.
        </span>
      </header>

      {checkoutReturned ? (
        <section className="observer-account-success" role="status">
          <strong>
            {membershipIsActive
              ? "Guild membership active ✓"
              : "Guild checkout received"}
          </strong>
          <p>
            {membershipIsActive
              ? "Your webhook-verified membership is now reflected in this account."
              : "Stripe is synchronizing the verified membership record. Refresh in a moment if it does not appear yet."}
          </p>
        </section>
      ) : null}

      <section className="observer-account-wallet">
        <div>
          <span>Identity</span>
          <h2>
            {account
              ? "Wallet verified"
              : isConnected
                ? "Wallet connected"
                : "Connect your wallet"}
          </h2>
          <p>
            {account?.walletAddress ??
              address ??
              "Connect the wallet used to claim your Dodecanic reading."}
          </p>
        </div>
        <WalletConnectButton />
      </section>

      {connectedWalletMismatch ? (
        <p className="observer-account-warning" role="alert">
          This account session belongs to a different wallet than the one
          currently connected. Rebind a reading with the connected wallet
          before making account changes.
        </p>
      ) : null}

      {loading ? (
        <div className="observer-account-loading">Loading verified account…</div>
      ) : error ? (
        <section className="observer-account-empty">
          <span>Account verification required</span>
          <h2>Bind your public reading.</h2>
          <p>{error}</p>
          <Link href="/observer/reading">Take or bind a reading →</Link>
          <button
            className="observer-account-retry"
            type="button"
            onClick={() => setReloadKey((current) => current + 1)}
          >
            Retry account lookup
          </button>
        </section>
      ) : account?.reading ? (
        <section className="observer-account-reading">
          <header>
            <div>
              <span>Dodecanic identity</span>
              <h2>House {account.reading.house}</h2>
            </div>
            <strong>{account.reading.pillar}</strong>
          </header>
          <div>
            <article>
              <span>House</span>
              <strong>{account.reading.house}</strong>
            </article>
            <article>
              <span>Element</span>
              <strong>{account.reading.element}</strong>
            </article>
            <article>
              <span>Archetype</span>
              <strong>{account.reading.archetype}</strong>
            </article>
            <article>
              <span>Pillar</span>
              <strong>{account.reading.pillar}</strong>
            </article>
          </div>
          <p className="observer-account-recorded">
            Public result bound {displayDate(account.reading.bound_at)}. Birth
            coordinates are not stored in this database record.
          </p>
        </section>
      ) : (
        <section className="observer-account-empty">
          <span>No bound reading found</span>
          <h2>Decode your House first.</h2>
          <p>
            Your public result appears here after you verify its wallet claim.
            Birth coordinates remain private in your browser.
          </p>
          <Link href="/observer/reading">Take the Dodecanic reading →</Link>
        </section>
      )}

      {!loading && !error && account ? (
        account.membership ? (
          <section className="observer-account-membership">
            <header>
              <div>
                <span>Guild membership</span>
                <h2>{account.membership.tier}</h2>
              </div>
              <strong data-active={membershipIsActive}>
                {account.membership.status}
              </strong>
            </header>
            <div>
              <article>
                <span>Rate</span>
                <strong>
                  {displayPrice(
                    account.membership.amount_cents,
                    account.membership.currency,
                  )}
                </strong>
              </article>
              <article>
                <span>Started</span>
                <strong>{displayDate(account.membership.started_at)}</strong>
              </article>
              <article>
                <span>Next billing</span>
                <strong>
                  {membershipIsActive
                    ? displayDate(account.membership.current_period_end)
                    : "Inactive"}
                </strong>
              </article>
            </div>
          </section>
        ) : (
          <section className="observer-account-empty observer-account-membership-empty">
            <span>Guild membership inactive</span>
            <h2>Enter the network when ready.</h2>
            <p>
              Membership status is populated only by verified Stripe webhook
              events.
            </p>
            <Link href="/observer/guild">Join the Guild →</Link>
          </section>
        )
      ) : null}

      <nav className="observer-account-actions" aria-label="Account actions">
        <Link href="/observer/quincunx">
          <span>Living instrument</span>
          <strong>Open the Quincunx →</strong>
        </Link>
        {!membershipIsActive ? (
          <Link href="/observer/guild">
            <span>Membership</span>
            <strong>Enter the Guild →</strong>
          </Link>
        ) : (
          <Link href="/observer">
            <span>Observer OS</span>
            <strong>Return to the field →</strong>
          </Link>
        )}
      </nav>
    </main>
  );
}
