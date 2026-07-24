import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabaseClient";

export const dynamic = "force-dynamic";

const REQUIRED_DIMENSIONS = [
  "intention",
  "spirit",
  "time",
  "physical",
  "economy",
  "law",
  "action",
] as const;

type Dimension = (typeof REQUIRED_DIMENSIONS)[number];

function numberValue(value: unknown, fallback = 0) {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function observerIsFilled(value: unknown) {
  if (typeof value !== "string") return false;
  const normalized = value.trim().toLowerCase();
  return normalized !== "" && normalized !== "empty" && normalized !== "ø";
}

function emptyPayload(persisted: false) {
  return {
    coherence: {
      overall: 0,
      domains: {
        intention: 0,
        spirit: 0,
        time: 0,
        physical: 0,
        economy: 0,
        law: 0,
      },
      aetheric: 0,
    },
    sealStatus: "OPEN",
    edges: {
      total: 30,
      flowing: 0,
      active: 0,
    },
    houses: {
      total: 12,
      active: 0,
    },
    geometry: {
      vertices: 20,
      faces: 12,
    },
    observerSeat: {
      filled: false,
      selected: true,
      originAwaiting: true,
    },
    members: {
      active: 0,
      totalReadings: 0,
    },
    artists: {
      active: 0,
    },
    persisted,
    cycleHistory: [],
    snapshotTime: null,
    timestamp: new Date().toISOString(),
  };
}

export async function GET() {
  const admin = getSupabaseAdminClient();
  if (!admin) {
    return NextResponse.json(emptyPayload(false), {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    });
  }

  try {
    const [
      dimensionResults,
      snapshotResult,
      activeMembersResult,
      readingsResult,
      artistsResult,
    ] = await Promise.all([
      Promise.all(
        REQUIRED_DIMENSIONS.map((dimension) =>
          admin
            .from("dimension_scores")
            .select("dimension, score, created_at")
            .eq("dimension", dimension)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle(),
        ),
      ),
      admin
        .from("telemetry_snapshots")
        .select(
          "overall_coherence, dimensions, active_edges, total_edges, active_houses, total_houses, active_members, observer_seat, snapshot_time",
        )
        .order("snapshot_time", { ascending: false })
        .limit(1)
        .maybeSingle(),
      admin
        .from("guild_memberships")
        .select("id", { count: "exact", head: true })
        .in("status", ["active", "trialing"]),
      admin
        .from("dodecanic_readings")
        .select("id", { count: "exact", head: true }),
      admin
        .from("people")
        .select("id", { count: "exact", head: true })
        .eq("role", "artist")
        .eq("status", "active"),
    ]);

    const queryErrors = [
      ...dimensionResults.map((result) => result.error),
      snapshotResult.error,
      activeMembersResult.error,
      readingsResult.error,
      artistsResult.error,
    ].filter(Boolean);
    if (queryErrors.length) {
      throw queryErrors[0];
    }

    const scores = new Map<Dimension, number>();
    for (const result of dimensionResults) {
      const row = result.data;
      if (!row || !REQUIRED_DIMENSIONS.includes(row.dimension as Dimension)) {
        continue;
      }
      scores.set(
        row.dimension as Dimension,
        Math.max(0, Math.min(1, numberValue(row.score))),
      );
    }

    const complete = REQUIRED_DIMENSIONS.every((dimension) =>
      scores.has(dimension),
    );
    // The Observer contract defines coherence as the weakest latest dimension,
    // never an average and never a stale aggregate snapshot.
    const overall = complete
      ? Math.min(
          ...REQUIRED_DIMENSIONS.map(
            (dimension) => scores.get(dimension) ?? 0,
          ),
        )
      : 0;
    const snapshot = snapshotResult.data;
    const filled = observerIsFilled(snapshot?.observer_seat);
    const activeEdges = numberValue(snapshot?.active_edges);
    const totalEdges = numberValue(snapshot?.total_edges, 30);
    const activeHouses = numberValue(snapshot?.active_houses);
    const totalHouses = numberValue(snapshot?.total_houses, 12);
    const sealed =
      complete &&
      filled &&
      totalEdges > 0 &&
      activeEdges >= totalEdges &&
      totalHouses > 0 &&
      activeHouses >= totalHouses;

    const response = {
      coherence: {
        overall,
        domains: {
          intention: scores.get("intention") ?? 0,
          spirit: scores.get("spirit") ?? 0,
          time: scores.get("time") ?? 0,
          physical: scores.get("physical") ?? 0,
          economy: scores.get("economy") ?? 0,
          law: scores.get("law") ?? 0,
        },
        aetheric: scores.get("action") ?? 0,
      },
      sealStatus: sealed ? "SEALED" : "OPEN",
      edges: {
        total: totalEdges,
        flowing: activeEdges,
        active: activeEdges,
      },
      houses: {
        total: totalHouses,
        active: activeHouses,
      },
      geometry: {
        vertices: 20,
        faces: 12,
      },
      observerSeat: {
        filled,
        selected: true,
        originAwaiting: !filled,
      },
      members: {
        active: activeMembersResult.count ?? 0,
        totalReadings: readingsResult.count ?? 0,
      },
      artists: {
        active: artistsResult.count ?? 0,
      },
      persisted: true,
      cycleHistory: [],
      snapshotTime: snapshot?.snapshot_time ?? null,
      timestamp: new Date().toISOString(),
    };

    return NextResponse.json(response, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error(
      "Observer telemetry query failed:",
      error instanceof Error ? error.message : "Unknown database error",
    );
    return NextResponse.json(emptyPayload(false), {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    });
  }
}
