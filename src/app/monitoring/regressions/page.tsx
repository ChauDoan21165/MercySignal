// ============================================================================
// File: src/app/monitoring/regressions/page.tsx
// Version: 20260119-01-monitoring-regressions-timeline (lint fixed)
// Project: Mercy Signal
// Purpose:
//   Regression history timeline:
//     - List last N snapshot comparisons (each snapshot vs previous)
//     - Show regression/improvement/stable pill + key deltas
//     - Deep links to snapshot detail pages
// Notes:
//   - Server Component
//   - Uses v_ms_snapshot_regression_history (one row per deploy_snapshot_id that has a prev)
//   - If RLS blocks or view missing, shows an explicit banner.
// ============================================================================

import Link from "next/link";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type RegressionHistoryRow = {
  deploy_snapshot_id: number;
  prev_deploy_snapshot_id: number;
  logic_version_id: string | null;
  snapshot_at: string | null;

  prev_logic_version_id: string | null;
  prev_snapshot_at: string | null;

  delta_incident_count: number | null;
  delta_investigate_count: number | null;
  delta_watch_count: number | null;
  delta_ok_count: number | null;

  delta_incident_rate: number | string | null;
  delta_active_attention_rate: number | string | null;

  delta_avg_severity_score_7d: number | string | null;
  delta_p90_severity_score_7d: number | string | null;

  delta_confidence_low_rate: number | string | null;
  delta_confidence_high_rate: number | string | null;

  regression_flag: boolean | null;
  improvement_flag: boolean | null;
};

function pillClass(base: string) {
  return `inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${base}`;
}

function okPill() {
  return pillClass("bg-emerald-50 text-emerald-700 ring-emerald-200");
}

// NOTE: warnPill removed (was unused and failed lint)

function neutralPill() {
  return pillClass("bg-slate-50 text-slate-700 ring-slate-200");
}
function badPill() {
  return pillClass("bg-red-50 text-red-700 ring-red-200");
}

function toNum(x: unknown): number {
  if (typeof x === "number" && Number.isFinite(x)) return x;
  if (typeof x === "string") {
    const n = Number(x);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

function fmtDeltaInt(n: number | null) {
  if (n == null || !Number.isFinite(n)) return "—";
  const sign = n > 0 ? "+" : "";
  return `${sign}${n}`;
}

function fmtDeltaRate(x: number | string | null) {
  if (x == null) return "—";
  const n = toNum(x);
  const sign = n > 0 ? "+" : "";
  return `${sign}${(n * 100).toFixed(1)}pp`;
}

function fmtDeltaScore(x: number | string | null) {
  if (x == null) return "—";
  const n = toNum(x);
  const sign = n > 0 ? "+" : "";
  return `${sign}${n.toFixed(0)}`;
}

function regressionState(r: RegressionHistoryRow): "regression" | "improvement" | "stable" {
  if (r.regression_flag) return "regression";
  if (r.improvement_flag) return "improvement";
  return "stable";
}

function regressionPill(state: "regression" | "improvement" | "stable") {
  if (state === "regression") return badPill();
  if (state === "improvement") return okPill();
  return neutralPill();
}

export default async function MonitoringRegressionsPage() {
  const supabase = await createSupabaseServerClient();

  const res = await supabase
    .from("v_ms_snapshot_regression_history")
    .select(
      `
      deploy_snapshot_id,
      prev_deploy_snapshot_id,
      logic_version_id,
      snapshot_at,
      prev_logic_version_id,
      prev_snapshot_at,
      delta_incident_count,
      delta_investigate_count,
      delta_watch_count,
      delta_ok_count,
      delta_incident_rate,
      delta_active_attention_rate,
      delta_avg_severity_score_7d,
      delta_p90_severity_score_7d,
      delta_confidence_low_rate,
      delta_confidence_high_rate,
      regression_flag,
      improvement_flag
    `
    )
    .order("snapshot_at", { ascending: false })
    .limit(50);

  const rows: RegressionHistoryRow[] = !res.error && res.data ? (res.data as RegressionHistoryRow[]) : [];
  const blocked = !!res.error;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 text-neutral-100">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="text-sm text-neutral-400">
            <Link href="/monitoring" className="hover:underline">
              Monitoring
            </Link>{" "}
            <span className="text-neutral-600">/</span> <span className="text-neutral-200">Regressions</span>
          </div>

          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-neutral-100">Regression history</h1>
          <div className="mt-2 text-sm text-neutral-400">
            Snapshot-to-snapshot diffs (latest first). Click a snapshot id to inspect drilldown.
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/monitoring/snapshots"
            className="rounded-full bg-neutral-900 px-3 py-1 text-xs font-medium text-neutral-200 ring-1 ring-neutral-700 hover:bg-neutral-800 hover:text-neutral-100"
          >
            Snapshots
          </Link>
          <Link
            href="/decisions"
            className="rounded-full bg-neutral-900 px-3 py-1 text-xs font-medium text-neutral-200 ring-1 ring-neutral-700 hover:bg-neutral-800 hover:text-neutral-100"
          >
            Decisions
          </Link>
          <Link
            href="/logic"
            className="rounded-full bg-neutral-900 px-3 py-1 text-xs font-medium text-neutral-200 ring-1 ring-neutral-700 hover:bg-neutral-800 hover:text-neutral-100"
          >
            Logic
          </Link>
        </div>
      </div>

      {blocked ? (
        <div className="mt-4 rounded-2xl border border-amber-300/30 bg-amber-200/10 p-4 text-sm text-amber-100">
          <div className="font-semibold">Regression history is not accessible</div>
          <div className="mt-1 text-amber-100/90">
            Verify migrations applied and that your user can read monitoring views.
          </div>
          <div className="mt-2 text-xs text-amber-100/80">
            <span className="font-mono">{res.error?.message ?? "unknown_error"}</span>
          </div>
        </div>
      ) : null}

      <div className="mt-6 overflow-x-auto rounded-2xl border border-neutral-800 bg-neutral-900">
        <table className="w-full text-sm">
          <thead className="text-xs text-neutral-400">
            <tr className="border-b border-neutral-800">
              <th scope="col" className="px-3 py-3 text-left">state</th>
              <th scope="col" className="px-3 py-3 text-left">snapshot</th>
              <th scope="col" className="px-3 py-3 text-left">prev</th>
              <th scope="col" className="px-3 py-3 text-left">logic</th>
              <th scope="col" className="px-3 py-3 text-right">Δ incidents</th>
              <th scope="col" className="px-3 py-3 text-right">Δ attention</th>
              <th scope="col" className="px-3 py-3 text-right">Δ avg sev</th>
              <th scope="col" className="px-3 py-3 text-right">Δ conf low</th>
              <th scope="col" className="px-3 py-3 text-left">time</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-neutral-800">
            {rows.map((r) => {
              const state = regressionState(r);
              const pill = regressionPill(state);

              return (
                <tr key={`${r.deploy_snapshot_id}-${r.prev_deploy_snapshot_id}`} className="hover:bg-neutral-800/40">
                  <td className="px-3 py-3">
                    <span className={pill}>{state}</span>
                  </td>

                  <td className="px-3 py-3">
                    <Link
                      href={`/monitoring/snapshots/${r.deploy_snapshot_id}`}
                      className="font-mono text-neutral-200 hover:underline"
                    >
                      #{r.deploy_snapshot_id}
                    </Link>
                  </td>

                  <td className="px-3 py-3">
                    <Link
                      href={`/monitoring/snapshots/${r.prev_deploy_snapshot_id}`}
                      className="font-mono text-neutral-300 hover:underline"
                    >
                      #{r.prev_deploy_snapshot_id}
                    </Link>
                  </td>

                  <td className="px-3 py-3">
                    {r.logic_version_id ? (
                      <Link
                        href={`/logic/${r.logic_version_id}`}
                        className="font-mono text-xs text-neutral-200 hover:underline"
                      >
                        {r.logic_version_id}
                      </Link>
                    ) : (
                      <span className="text-neutral-500">—</span>
                    )}
                  </td>

                  <td className="px-3 py-3 text-right font-semibold text-neutral-100">
                    {fmtDeltaInt(r.delta_incident_count)}
                    <div className="mt-0.5 text-[11px] text-neutral-400">{fmtDeltaRate(r.delta_incident_rate)}</div>
                  </td>

                  <td className="px-3 py-3 text-right text-neutral-200">
                    {fmtDeltaInt(r.delta_investigate_count)}
                    <div className="mt-0.5 text-[11px] text-neutral-400">
                      {fmtDeltaRate(r.delta_active_attention_rate)}
                    </div>
                  </td>

                  <td className="px-3 py-3 text-right text-neutral-200">
                    {fmtDeltaScore(r.delta_avg_severity_score_7d)}
                    <div className="mt-0.5 text-[11px] text-neutral-400">
                      p90 {fmtDeltaScore(r.delta_p90_severity_score_7d)}
                    </div>
                  </td>

                  <td className="px-3 py-3 text-right text-neutral-200">
                    {fmtDeltaRate(r.delta_confidence_low_rate)}
                    <div className="mt-0.5 text-[11px] text-neutral-400">
                      high {fmtDeltaRate(r.delta_confidence_high_rate)}
                    </div>
                  </td>

                  <td className="px-3 py-3 font-mono text-xs text-neutral-300">{r.snapshot_at ?? "—"}</td>
                </tr>
              );
            })}

            {rows.length === 0 && !blocked ? (
              <tr>
                <td className="px-3 py-4 text-xs text-neutral-400" colSpan={9}>
                  No regression history yet. Take at least two deploy snapshots from{" "}
                  <span className="font-mono">/decisions</span>.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <div className="mt-6 text-xs text-neutral-400">
        Tip: the snapshot detail page shows transition counts + changed signals for a regression drilldown.
      </div>
    </div>
  );
}
