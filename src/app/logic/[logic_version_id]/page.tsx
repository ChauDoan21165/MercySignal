// ============================================================================
// File: src/app/logic/[logic_version_id]/page.tsx
// Version: 20260120-03-logic-detail-snapshot-health-inline-fallback
// Project: Mercy Signal
// Purpose:
//   Detail view for a single decision logic version.
//   Shows definition metadata + deployment timeline.
//   Snapshot health notice is rendered inline as a temporary fallback.
// Notes:
//   - Server Component
//   - Read-only
//   - Uses v_ms_logic_version_changelog
// ============================================================================

import React from "react";
import Link from "next/link";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { fetchSnapshotHealth } from "@/lib/snapshot/health";

type SnapshotRow = {
  logic_version_id: string;
  created_at: string | null;
};

type LogicVersionRow = {
  logic_version_id: string;
  description: string | null;
  created_at: string | null;
  is_active: boolean | null;
  status: string | null;
  first_deployed_at: string | null;
  last_deployed_at: string | null;
  deploy_count: number | null;
};

type ChangelogLiteRow = {
  logic_version_id: string;
  created_at: string | null;
};

function pillClass(base: string) {
  return `inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${base}`;
}

function statusPill(status: string | null) {
  switch (status) {
    case "active":
      return pillClass("bg-emerald-50 text-emerald-700 ring-emerald-200");
    case "deployed":
      return pillClass("bg-blue-50 text-blue-700 ring-blue-200");
    default:
      return pillClass("bg-slate-50 text-slate-700 ring-slate-200");
  }
}

function formatDate(s: string | null): string {
  if (!s) return "—";
  return s.replace("T", " ").replace("Z", " UTC");
}

function demoLogic(id: string): LogicVersionRow {
  return {
    logic_version_id: id,
    description: "Demo logic version (no DB access)",
    created_at: "2026-01-17 12:17:50+00",
    is_active: false,
    status: "deployed",
    first_deployed_at: "2026-01-17 12:30:00+00",
    last_deployed_at: "2026-01-18 01:00:00+00",
    deploy_count: 2,
  };
}

function demoSnapshots(id: string): SnapshotRow[] {
  return [
    { logic_version_id: id, created_at: "2026-01-18 01:00:00+00" },
    { logic_version_id: id, created_at: "2026-01-17 12:30:00+00" },
  ];
}

function demoChangelogList(currentId: string): ChangelogLiteRow[] {
  return [
    { logic_version_id: "20260116-demo", created_at: "2026-01-16 09:00:00+00" },
    { logic_version_id: currentId, created_at: "2026-01-17 12:17:50+00" },
    { logic_version_id: "20260118-demo", created_at: "2026-01-18 02:00:00+00" },
  ];
}

export default async function LogicVersionDetailPage({
  params,
}: {
  params: Promise<{ logic_version_id: string }>;
}) {
  const supabase = await createSupabaseServerClient();
  const { logic_version_id: id } = await params;

  const snapshotHealthResult = await fetchSnapshotHealth(supabase);
  const snapshotHealth = snapshotHealthResult.ok ? snapshotHealthResult.health : null;

  const activeLogicVersionId = snapshotHealth?.active_logic_version_id ?? null;
  const snapshotLogicVersionId = snapshotHealth?.latest_snapshot_logic_version_id ?? null;
  const snapshotAt = snapshotHealth?.latest_snapshot_at ?? null;

  const { data: metaData } = await supabase
    .from("v_ms_logic_version_changelog")
    .select(
      `
      logic_version_id,
      description,
      created_at,
      is_active,
      status,
      first_deployed_at,
      last_deployed_at,
      deploy_count
    `
    )
    .eq("logic_version_id", id)
    .maybeSingle();

  const meta = metaData ? (metaData as LogicVersionRow) : demoLogic(id);
  const showDemoMeta = !metaData;

  const { data: snaps } = await supabase
    .from("ms_deploy_snapshot")
    .select("logic_version_id, created_at")
    .eq("logic_version_id", id)
    .order("created_at", { ascending: false });

  const snapshots =
    snaps && snaps.length > 0 ? (snaps as SnapshotRow[]) : demoSnapshots(id);
  const showDemoSnaps = !snaps || snaps.length === 0;

  const { data: changelogData } = await supabase
    .from("v_ms_logic_version_changelog")
    .select("logic_version_id, created_at")
    .order("created_at", { ascending: false })
    .order("logic_version_id", { ascending: false });

  const changelog =
    changelogData && changelogData.length > 0
      ? (changelogData as ChangelogLiteRow[])
      : demoChangelogList(id);

  const idx = changelog.findIndex((r) => r.logic_version_id === id);
  const newerId = idx > 0 ? changelog[idx - 1]?.logic_version_id : null;
  const olderId =
    idx >= 0 && idx + 1 < changelog.length
      ? changelog[idx + 1]?.logic_version_id
      : null;

  const showDemoBanner = showDemoMeta || showDemoSnaps || !changelogData;

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-8 text-neutral-100">
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm text-neutral-400">
        <Link
          href="/decisions"
          className="underline underline-offset-4 hover:text-neutral-100"
        >
          Decisions
        </Link>
        <span>/</span>
        <Link
          href="/logic"
          className="underline underline-offset-4 hover:text-neutral-100"
        >
          Logic
        </Link>
        <span>/</span>
        <span className="font-mono text-neutral-200">{id}</span>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Logic Version</h1>
          <div className="mt-1 font-mono text-sm text-neutral-300">{id}</div>
        </div>

        <div className="flex items-center gap-2">
          {newerId ? (
            <Link
              href={`/logic/${newerId}`}
              className="rounded-xl bg-neutral-900 px-3 py-2 text-sm ring-1 ring-neutral-700 hover:bg-neutral-800"
            >
              ← Newer
            </Link>
          ) : (
            <span className="rounded-xl bg-neutral-900 px-3 py-2 text-sm text-neutral-500 ring-1 ring-neutral-800">
              ← Newer
            </span>
          )}

          {olderId ? (
            <Link
              href={`/logic/${olderId}`}
              className="rounded-xl bg-neutral-900 px-3 py-2 text-sm ring-1 ring-neutral-700 hover:bg-neutral-800"
            >
              Older →
            </Link>
          ) : (
            <span className="rounded-xl bg-neutral-900 px-3 py-2 text-sm text-neutral-500 ring-1 ring-neutral-800">
              Older →
            </span>
          )}
        </div>
      </div>

      {snapshotHealth && (
        <div className="mt-4 rounded-2xl border border-cyan-300/30 bg-cyan-200/10 p-4 text-sm text-cyan-50">
          <div className="font-semibold">Snapshot health</div>
          <div className="mt-2 space-y-1 opacity-90">
            <div>
              Active logic version:{" "}
              <span className="font-mono">
                {activeLogicVersionId ?? "—"}
              </span>
            </div>
            <div>
              Latest snapshot logic version:{" "}
              <span className="font-mono">
                {snapshotLogicVersionId ?? "—"}
              </span>
            </div>
            <div>
              Latest snapshot at:{" "}
              <span className="font-mono">{formatDate(snapshotAt)}</span>
            </div>
          </div>
        </div>
      )}

      {showDemoBanner && (
        <div className="mt-4 rounded-2xl border border-amber-300/30 bg-amber-200/10 p-4 text-sm">
          <div className="font-semibold">Demo data</div>
          <div className="mt-1 opacity-90">
            Some rows are shown as demo because underlying objects are
            RLS-protected.
          </div>
        </div>
      )}

      <div className="mt-6 rounded-2xl border border-neutral-800 bg-neutral-900 p-4">
        <div className="flex items-center gap-2">
          <span className={statusPill(meta.status)}>
            {meta.status ?? "defined_only"}
          </span>
          {meta.is_active && (
            <span
              className={pillClass(
                "bg-emerald-50 text-emerald-700 ring-emerald-200"
              )}
            >
              active
            </span>
          )}
        </div>

        <div className="mt-3 text-sm text-neutral-300">
          {meta.description ?? "—"}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
          <div className="rounded-xl bg-neutral-800 p-3">
            <div className="text-neutral-400">Created</div>
            <div className="mt-1">{formatDate(meta.created_at)}</div>
          </div>

          <div className="rounded-xl bg-neutral-800 p-3">
            <div className="text-neutral-400">Deploy count</div>
            <div className="mt-1">{meta.deploy_count ?? 0}</div>
          </div>

          <div className="rounded-xl bg-neutral-800 p-3">
            <div className="text-neutral-400">First deployed</div>
            <div className="mt-1">{formatDate(meta.first_deployed_at)}</div>
          </div>

          <div className="rounded-xl bg-neutral-800 p-3">
            <div className="text-neutral-400">Last deployed</div>
            <div className="mt-1">{formatDate(meta.last_deployed_at)}</div>
          </div>
        </div>
      </div>

      <div className="mt-6 rounded-2xl border border-neutral-800 bg-neutral-900">
        <div className="border-b border-neutral-800 px-4 py-3 text-sm font-medium">
          Deployment snapshots
        </div>

        <ul className="divide-y divide-neutral-800">
          {snapshots.map((s, i) => (
            <li key={`${s.logic_version_id}-${i}`} className="px-4 py-3 text-sm">
              <span className="font-mono">{formatDate(s.created_at)}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}