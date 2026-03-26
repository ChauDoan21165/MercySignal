// ============================================================================
// File: src/app/logic/page.tsx
// Version: 20260120-02-logic-changelog-snapshot-health-inline-fallback
// Project: Mercy Signal
// Purpose:
//   Operator-facing changelog of decision logic versions.
//   Snapshot health is rendered inline as a temporary fallback.
// Notes:
//   - Server Component
//   - Read-only
//   - Uses v_ms_logic_version_changelog
// ============================================================================

import Link from "next/link";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { fetchSnapshotHealth } from "@/lib/snapshot/health";

type Status = "active" | "deployed" | "defined_only";

type LogicChangelogRow = {
  logic_version_id: string;
  description: string | null;
  created_at: string | null;
  is_active: boolean | null;
  first_deployed_at: string | null;
  last_deployed_at: string | null;
  deploy_count: number | null;
  status: Status | string | null;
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
    case "defined_only":
    default:
      return pillClass("bg-slate-50 text-slate-700 ring-slate-200");
  }
}

function boolPill(v: boolean | null) {
  if (v == null) return pillClass("bg-slate-50 text-slate-600 ring-slate-200");
  return v
    ? pillClass("bg-emerald-50 text-emerald-700 ring-emerald-200")
    : pillClass("bg-slate-50 text-slate-700 ring-slate-200");
}

function currentPill() {
  return pillClass("bg-emerald-50 text-emerald-700 ring-emerald-200");
}

function formatDate(s: string | null): string {
  if (!s) return "—";
  return s.replace("T", " ").replace("Z", " UTC");
}

function safeNum(n: unknown, fallback = 0) {
  return typeof n === "number" && Number.isFinite(n) ? n : fallback;
}

function demoRows(): LogicChangelogRow[] {
  return [
    {
      logic_version_id: "initial",
      description: "Initial decision logic version",
      created_at: "2026-01-17 12:17:50+00",
      is_active: true,
      first_deployed_at: "2026-01-17 12:30:00+00",
      last_deployed_at: "2026-01-18 01:00:00+00",
      deploy_count: 2,
      status: "active",
    },
    {
      logic_version_id: "v2",
      description: "tuned thresholds",
      created_at: "2026-01-14 17:49:22+00",
      is_active: false,
      first_deployed_at: "2026-01-14 18:00:00+00",
      last_deployed_at: "2026-01-14 18:00:00+00",
      deploy_count: 1,
      status: "deployed",
    },
  ];
}

export default async function LogicChangelogPage() {
  const supabase = await createSupabaseServerClient();

  const snapshotHealthResult = await fetchSnapshotHealth(supabase);
  const snapshotHealth = snapshotHealthResult.ok ? snapshotHealthResult.health : null;

  const activeLogicVersionId = snapshotHealth?.active_logic_version_id ?? null;
  const snapshotLogicVersionId = snapshotHealth?.latest_snapshot_logic_version_id ?? null;
  const snapshotAt = snapshotHealth?.latest_snapshot_at ?? null;

  const { data, error } = await supabase
    .from("v_ms_logic_version_changelog")
    .select(
      `
      logic_version_id,
      description,
      created_at,
      is_active,
      first_deployed_at,
      last_deployed_at,
      deploy_count,
      status
    `
    )
    .order("created_at", { ascending: false });

  const rows = (data ?? []) as LogicChangelogRow[];
  const showDemo = rows.length === 0;

  const banner = showDemo
    ? {
        title: "No rows visible",
        body:
          "This changelog is read from a DB view that may be RLS-protected. If you expect data, check auth/RLS or view permissions. Showing demo rows.",
        hint: error?.message ?? "no_rows_or_blocked",
      }
    : null;

  const finalRows = showDemo ? demoRows() : rows;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 text-neutral-100">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-neutral-100">
            Logic Version Changelog
          </h1>
          <div className="mt-2 text-sm text-neutral-300">
            Source:{" "}
            <span className="font-mono text-neutral-200">
              v_ms_logic_version_changelog
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/decisions"
            className="rounded-xl bg-neutral-800 px-3 py-2 text-sm text-neutral-100 ring-1 ring-neutral-700 hover:bg-neutral-700"
          >
            Back to Decisions
          </Link>

          <div className="text-xs text-neutral-400">
            Rows:{" "}
            <span className="font-medium text-neutral-200">
              {finalRows.length}
            </span>
            {showDemo ? (
              <span className="ml-2 rounded-full bg-neutral-800 px-2 py-0.5 text-[11px] text-neutral-200 ring-1 ring-neutral-700">
                demo
              </span>
            ) : null}
          </div>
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

      {!snapshotHealthResult.ok ? (
        <div className="mt-2 text-xs text-amber-200/80">
          Snapshot health unavailable:{" "}
          <span className="font-mono text-amber-100/90">
            {snapshotHealthResult.errorHint ?? "query_failed"}
          </span>
        </div>
      ) : null}

      {banner ? (
        <div className="mt-4 rounded-2xl border border-amber-300/30 bg-amber-200/10 p-4 text-sm text-amber-100">
          <div className="font-semibold">{banner.title}</div>
          <div className="mt-1 text-amber-100/90">{banner.body}</div>
          <div className="mt-2 text-xs text-amber-100/80">
            hint: <span className="font-mono">{banner.hint}</span>
          </div>
        </div>
      ) : null}

      <div className="mt-6 overflow-hidden rounded-2xl border border-neutral-800 bg-neutral-900">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-neutral-950/40 text-xs uppercase text-neutral-400">
              <tr>
                <th scope="col" className="px-4 py-3">Version</th>
                <th scope="col" className="px-4 py-3">Status</th>
                <th scope="col" className="px-4 py-3">Active</th>
                <th scope="col" className="px-4 py-3">Deploys</th>
                <th scope="col" className="px-4 py-3">Created</th>
                <th scope="col" className="px-4 py-3">First deployed</th>
                <th scope="col" className="px-4 py-3">Last deployed</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-neutral-800">
              {finalRows.map((r) => {
                const isActive = r.is_active === true || r.status === "active";
                const trClass = isActive
                  ? "bg-emerald-950/20 hover:bg-emerald-950/25"
                  : "hover:bg-neutral-950/30";

                return (
                  <tr key={r.logic_version_id} className={trClass}>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <Link
                          href={`/logic/${r.logic_version_id}`}
                          className="font-mono text-neutral-100 underline decoration-neutral-700 underline-offset-4 hover:text-white"
                        >
                          {r.logic_version_id}
                        </Link>
                        {isActive ? (
                          <span className={currentPill()}>current</span>
                        ) : null}
                      </div>
                      <div className="mt-1 text-xs text-neutral-400">
                        {r.description ?? "—"}
                      </div>
                    </td>

                    <td className="px-4 py-3">
                      <span className={statusPill(r.status)}>
                        {r.status ?? "defined_only"}
                      </span>
                    </td>

                    <td className="px-4 py-3">
                      <span className={boolPill(r.is_active ?? null)}>
                        {r.is_active ? "true" : "false"}
                      </span>
                    </td>

                    <td className="px-4 py-3 text-neutral-200">
                      {safeNum(r.deploy_count, 0)}
                    </td>

                    <td className="px-4 py-3 text-neutral-300">
                      {formatDate(r.created_at)}
                    </td>
                    <td className="px-4 py-3 text-neutral-300">
                      {formatDate(r.first_deployed_at)}
                    </td>
                    <td className="px-4 py-3 text-neutral-300">
                      {formatDate(r.last_deployed_at)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="mt-4 text-xs text-neutral-400">
        Click a version id to view deployment timeline.
      </div>
    </div>
  );
}