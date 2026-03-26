// ============================================================================
// File: src/lib/snapshot/health.ts
// Version: 20260120-01-snapshot-health-module
// Project: Mercy Signal
// Purpose:
//   Single canonical fetcher for snapshot health (authoritative banners).
// Notes:
//   - Server-only (imports "server-only").
//   - Uses v_ms_snapshot_health (1 row).
//   - Accepts an already-created Supabase server client.
// ============================================================================

import "server-only";

export type SnapshotHealthRow = {
  active_logic_version_id: string | null;
  active_description: string | null;

  latest_snapshot_logic_version_id: string | null;
  latest_snapshot_at: string | null;
  latest_snapshot_reason: string | null;
  latest_snapshot_git_sha: string | null;

  minutes_since_latest_snapshot: number | null;

  snapshots_7d: number;
  snapshots_24h: number;

  is_synced: boolean | null;
  missing_snapshot: boolean;
  is_stale_24h: boolean;
};

export type SnapshotHealthResult = {
  ok: boolean;
  health: SnapshotHealthRow | null;
  source: "v_ms_snapshot_health";
  errorHint?: string;
};

type SupabaseSelectResult = { data: unknown[] | unknown | null; error?: { message?: string } | null };

type AnySupabase = {
  from: (name: string) => {
    select: (s: string) => Promise<SupabaseSelectResult> & { limit?: (n: number) => Promise<SupabaseSelectResult> };
  };
};

export async function fetchSnapshotHealth(supabase: unknown): Promise<SnapshotHealthResult> {
  try {
    const sb = supabase as AnySupabase;

    const q = sb.from("v_ms_snapshot_health").select(`
      active_logic_version_id,
      active_description,
      latest_snapshot_logic_version_id,
      latest_snapshot_at,
      latest_snapshot_reason,
      latest_snapshot_git_sha,
      minutes_since_latest_snapshot,
      snapshots_7d,
      snapshots_24h,
      is_synced,
      missing_snapshot,
      is_stale_24h
    `);

    // We want exactly one row. Some clients prefer .limit(1), some prefer .maybeSingle().
    // Use a safe pattern that works with Supabase JS:
    const { data, error } = (await (q.limit ? q.limit(1) : q)) as {
      data: unknown;
      error?: { message?: string } | null;
    };

    if (error) {
      return { ok: false, health: null, source: "v_ms_snapshot_health", errorHint: error.message ?? "query_failed" };
    }

    // data can be [] or object depending on client shape; normalize to first row
    const row =
      Array.isArray(data) ? (data[0] as SnapshotHealthRow | undefined) : (data as SnapshotHealthRow | null);

    return { ok: true, health: row ?? null, source: "v_ms_snapshot_health" };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "exception";
    return { ok: false, health: null, source: "v_ms_snapshot_health", errorHint: msg };
  }
}
