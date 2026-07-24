import { AdminShell } from "@/components/admin/AdminShell";
import { requireAuth } from "@/lib/auth/session";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

const EMPTY_STATS = {
  totalReadings: 0,
  activeMembers: 0,
  totalPeople: 0,
  publishedContent: 0,
  coherence: 0,
};

export default async function ObserverAdminPage() {
  const user = await requireAuth();
  const admin = getSupabaseAdminClient();

  if (!admin) {
    return (
      <AdminShell
        userEmail={user.email}
        stats={EMPTY_STATS}
        recentReadings={[]}
        recentMemberships={[]}
        dataError="The server-side Supabase connection is not configured."
      />
    );
  }

  const [
    readingsCountResult,
    activeMembersResult,
    recentReadingsResult,
    recentMembershipsResult,
    peopleCountResult,
    publishedContentResult,
    telemetryResult,
  ] = await Promise.all([
    admin
      .from("dodecanic_readings")
      .select("*", { count: "exact", head: true }),
    admin
      .from("guild_memberships")
      .select("*", { count: "exact", head: true })
      .in("status", ["active", "trialing"]),
    admin
      .from("dodecanic_readings")
      .select(
        "id,wallet_address,house,element,archetype,pillar,bound_at",
      )
      .order("bound_at", { ascending: false })
      .limit(10),
    admin
      .from("guild_memberships")
      .select(
        "id,wallet_address,status,tier,started_at,current_period_end,created_at",
      )
      .order("created_at", { ascending: false })
      .limit(10),
    admin.from("people").select("*", { count: "exact", head: true }),
    admin
      .from("content_publications")
      .select("*", { count: "exact", head: true })
      .eq("status", "published"),
    admin
      .from("telemetry_snapshots")
      .select("overall_coherence,snapshot_time")
      .order("snapshot_time", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const queryErrors = [
    readingsCountResult.error,
    activeMembersResult.error,
    recentReadingsResult.error,
    recentMembershipsResult.error,
    peopleCountResult.error,
    publishedContentResult.error,
    telemetryResult.error,
  ].filter((error) => error !== null);

  if (queryErrors.length > 0) {
    console.error(
      "[observer-admin] dashboard query failures",
      queryErrors.map((error) => error.message),
    );
  }

  return (
    <AdminShell
      userEmail={user.email}
      stats={{
        totalReadings: readingsCountResult.count ?? 0,
        activeMembers: activeMembersResult.count ?? 0,
        totalPeople: peopleCountResult.count ?? 0,
        publishedContent: publishedContentResult.count ?? 0,
        coherence: telemetryResult.data?.overall_coherence ?? 0,
      }}
      recentReadings={recentReadingsResult.data ?? []}
      recentMemberships={recentMembershipsResult.data ?? []}
      dataError={
        queryErrors.length > 0
          ? "Some live metrics could not be loaded. Check the server log for details."
          : undefined
      }
    />
  );
}
