"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type AdminStats = {
  totalReadings: number;
  activeMembers: number;
  totalPeople: number;
  publishedContent: number;
  coherence: number;
};

type AdminReading = {
  id: string;
  wallet_address: string;
  house: number;
  element: string;
  archetype: string;
  pillar: string;
  bound_at: string;
};

type AdminMembership = {
  id: string;
  wallet_address: string;
  status: string;
  tier: string;
  started_at: string | null;
  current_period_end: string | null;
  created_at: string;
};

const ADMIN_NAVIGATION = [
  { label: "Dashboard", href: "/observer/admin" },
  { label: "Readings", href: "/observer/admin/readings" },
  { label: "Members", href: "/observer/admin/members" },
  { label: "People", href: "/observer/admin/people" },
  { label: "Content", href: "/observer/admin/content" },
  { label: "Finance", href: "/observer/admin/finance" },
  { label: "Media", href: "/observer/admin/media" },
] as const;

function truncateWallet(address: string) {
  return address.length > 12
    ? `${address.slice(0, 6)}…${address.slice(-4)}`
    : address;
}

function formatDate(value: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

export function AdminShell({
  userEmail,
  stats,
  recentReadings,
  recentMemberships,
  dataError,
}: {
  userEmail: string | undefined;
  stats: AdminStats;
  recentReadings: AdminReading[];
  recentMemberships: AdminMembership[];
  dataError?: string;
}) {
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);

  async function handleLogout() {
    if (signingOut) return;
    setSigningOut(true);
    setLogoutError(null);

    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.signOut({ scope: "local" });
      if (error) throw error;
      router.replace("/observer/login");
      router.refresh();
    } catch {
      setLogoutError("Logout failed. Please try again.");
      setSigningOut(false);
    }
  }

  const coherence = Math.max(0, Math.min(1, stats.coherence));

  return (
    <div className="observer-admin-shell">
      <header className="observer-admin-topbar">
        <div>
          <span aria-hidden="true">Ø</span>
          <strong>ØDIN</strong>
          <small>Root Admin</small>
        </div>
        <div>
          <span>{userEmail ?? "Authenticated Root"}</span>
          <button type="button" onClick={handleLogout} disabled={signingOut}>
            {signingOut ? "Leaving…" : "Logout"}
          </button>
        </div>
      </header>

      <div className="observer-admin-frame">
        <aside className="observer-admin-sidebar">
          <nav aria-label="Admin navigation">
            {ADMIN_NAVIGATION.map((item, index) => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={index === 0 ? "page" : undefined}
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <nav aria-label="ØDIN navigation">
            <Link href="/observer/quincunx">Quincunx</Link>
            <Link href="/observer">The Zero</Link>
            <a href="https://wholebody.earth">wholebody.earth ↗</a>
          </nav>
        </aside>

        <main className="observer-admin-main">
          <header className="observer-admin-heading">
            <p>System overview</p>
            <h1>The Whole Body at a glance.</h1>
            <span>Verified operational data from the shared Supabase layer.</span>
          </header>

          {dataError ? (
            <p className="observer-admin-notice" role="alert">
              {dataError}
            </p>
          ) : null}
          {logoutError ? (
            <p className="observer-admin-notice" role="alert">
              {logoutError}
            </p>
          ) : null}

          <section className="observer-admin-kpis" aria-label="System metrics">
            <article>
              <span>Readings</span>
              <strong>{stats.totalReadings.toLocaleString("en-US")}</strong>
            </article>
            <article>
              <span>Active members</span>
              <strong>{stats.activeMembers.toLocaleString("en-US")}</strong>
            </article>
            <article>
              <span>People</span>
              <strong>{stats.totalPeople.toLocaleString("en-US")}</strong>
            </article>
            <article>
              <span>Published</span>
              <strong>{stats.publishedContent.toLocaleString("en-US")}</strong>
            </article>
            <article>
              <span>Coherence</span>
              <strong>{(coherence * 100).toFixed(0)}%</strong>
            </article>
          </section>

          <section
            className="observer-admin-data-section"
            aria-labelledby="recent-readings-title"
          >
            <header>
              <h2 id="recent-readings-title">Recent Readings</h2>
              <span>{recentReadings.length} latest records</span>
            </header>
            {recentReadings.length === 0 ? (
              <p className="observer-admin-empty">No wallet-bound readings yet.</p>
            ) : (
              <div className="observer-admin-table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Wallet</th>
                      <th>House</th>
                      <th>Element</th>
                      <th>Archetype</th>
                      <th>Pillar</th>
                      <th>Bound</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recentReadings.map((reading) => (
                      <tr key={reading.id}>
                        <td><code>{truncateWallet(reading.wallet_address)}</code></td>
                        <td><strong>{reading.house}</strong></td>
                        <td>{reading.element}</td>
                        <td>{reading.archetype}</td>
                        <td>{reading.pillar}</td>
                        <td>{formatDate(reading.bound_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section
            className="observer-admin-data-section"
            aria-labelledby="recent-members-title"
          >
            <header>
              <h2 id="recent-members-title">Recent Members</h2>
              <span>{recentMemberships.length} latest records</span>
            </header>
            {recentMemberships.length === 0 ? (
              <p className="observer-admin-empty">No Guild memberships yet.</p>
            ) : (
              <div className="observer-admin-table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Wallet</th>
                      <th>Tier</th>
                      <th>Status</th>
                      <th>Started</th>
                      <th>Renews</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recentMemberships.map((membership) => (
                      <tr key={membership.id}>
                        <td><code>{truncateWallet(membership.wallet_address)}</code></td>
                        <td>{membership.tier}</td>
                        <td>
                          <span
                            className="observer-admin-status"
                            data-active={
                              membership.status === "active" ||
                              membership.status === "trialing"
                            }
                          >
                            {membership.status}
                          </span>
                        </td>
                        <td>
                          {formatDate(
                            membership.started_at ?? membership.created_at,
                          )}
                        </td>
                        <td>{formatDate(membership.current_period_end)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </main>
      </div>
    </div>
  );
}
