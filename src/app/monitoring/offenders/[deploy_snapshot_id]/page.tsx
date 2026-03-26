// ============================================================================
// File: src/app/monitoring/page.tsx
// Version: 20260120-04-monitoring-wire-offenders-nav+formatting-clean
// Project: Mercy Signal
// Purpose:
//   Minimal monitoring dashboard:
//     - Snapshot health (freshness + cadence + drift)
//     - Regression summary (latest snapshot vs previous)
//     - Decision churn top signals (24h/7d)
// Notes:
//   - Server Component
//   - RLS may block access; shows a simple banner when empty.
// ============================================================================

import React from "react";
import Link from "next/link";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type SnapshotHealthRow = {
  active_logic_version_id: string | null;
  active_description: string | null;

  latest_snapshot_logic_version_id: string | null;
  latest_snapshot_at: string | null;
  minutes_since_latest_snapshot: number | null;

  snapshots_24h: number | null;
  snapshots_7d: number | null;

  is_synced: boolean | null;
  missing_snapshot: boolean | null;
  is_stale_24h: boolean | null;
};

type RegressionRow = {
  latest_deploy_snapshot_id: number | string | null;
  latest_logic_version_id: string | null;
  latest_snapshot_at: string | null;

  prev_deploy_snapshot_id: number | string | null;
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

type Churn24hRow = {
  signal_id: string;
  status_flips_24h: number;
  action_flips_24h: number;
  last_status_flip_at: string | null;
  last_action_flip_at: string | null;
  severity_volatility_24h: string | number;
};

type Churn7dRow = {
  signal_id: string;
  status_flips_7d: number;
  action_flips_7d: number;
  last_status_flip_at: string | null;
  last_action_flip_at: string | null;
  severity_volatility_7d: string | number;
};

function pillClass(base: string) {
  return `inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${base}`;
}

function okPill() {
  return pillClass("bg-emerald-50 text-emerald-700 ring-emerald-200");
}
function warnPill() {
  return pillClass("bg-amber-50 text-amber-700 ring-amber-200");
}
function neutralPill() {
  return pillClass("bg-slate-50 text-slate-700 ring-slate-200");
}
function badPill() {
  return pillClass("bg-red-50 text-red-700 ring-red-200");
}

function fmtMinutes(n: number | null) {
  if (n == null || !Number.isFinite(n)) return "—";
  if (n < 60) return `${Math.floor(n)}m`;
  const h = Math.floor(n / 60);
  const m = Math.floor(n % 60);
  if (h < 24) return `${h}h ${m}m`;
  const d = Math.floor(h / 24);
  return `${d}d ${h % 24}h`;
}

function fmtIso(s: string | null) {
  return s ?? "—";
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

export default async function MonitoringPage() {
  const supabase = await createSupabaseServerClient();

  const healthRes = await supabase.from("v_ms_snapshot_health").select("*").limit(1);
  const health: SnapshotHealthRow | null =
    !healthRes.error && healthRes.data && healthRes.data[0] ? (healthRes.data[0] as SnapshotHealthRow) : null;

  const regressionRes = await supabase.from("v_ms_snapshot_regression_latest").select("*").limit(1);
  const regression: RegressionRow | null =
    !regressionRes.error && regressionRes.data && regressionRes.data[0]
      ? (regressionRes.data[0] as RegressionRow)
      : null;

  const churn24Res = await supabase
    .from("v_ms_decision_churn_24h")
    .select("*")
    .order("status_flips_24h", { ascending: false })
    .limit(12);

  const churn7Res = await supabase
    .from("v_ms_decision_churn_7d")
    .select("*")
    .order("status_flips_7d", { ascending: false })
    .limit(12);

  const churn24: Churn24hRow[] = !churn24Res.error && churn24Res.data ? (churn24Res.data as Churn24hRow[]) : [];
  const churn7: Churn7dRow[] = !churn7Res.error && churn7Res.data ? (churn7Res.data as Churn7dRow[]) : [];

  const blocked = !!healthRes.error && !!regressionRes.error && !!churn24Res.error && !!churn7Res.error;

  const healthState =
    !health
      ? "unknown"
      : health.missing_snapshot
        ? "missing"
        : health.is_stale_24h
          ? "stale"
          : health.is_synced === false
            ? "drift"
            : "ok";

  const healthPill = healthState === "ok" ? okPill() : healthState === "unknown" ? neutralPill() : warnPill();

  const regressionState = !regression
    ? "no data"
    : regression.regression_flag
      ? "regression"
      : regression.improvement_flag
        ? "improvement"
        : "stable";

  const regressionPill =
    regressionState === "regression"
      ? badPill()
      : regressionState === "improvement"
        ? okPill()
        : regressionState === "stable"
          ? neutralPill()
          : warnPill();

  const latestSnapshotId =
    regression?.latest_deploy_snapshot_id != null ? String(regression.latest_deploy_snapshot_id) : null;

  const prevSnapshotId = regression?.prev_deploy_snapshot_id != null ? String(regression.prev_deploy_snapshot_id) : null;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 text-neutral-100">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-neutral-100">Monitoring</h1>
          <div className="mt-2 text-sm text-neutral-400">Snapshot health + regression + decision churn (DB-driven).</div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/monitoring/snapshots"
            className="rounded-full bg-neutral-900 px-3 py-1 text-xs font-medium text-neutral-200 ring-1 ring-neutral-700 hover:bg-neutral-800 hover:text-neutral-100"
          >
            Snapshots
          </Link>

          <Link
            href="/monitoring/regressions"
            className="rounded-full bg-neutral-900 px-3 py-1 text-xs font-medium text-neutral-200 ring-1 ring-neutral-700 hover:bg-neutral-800 hover:text-neutral-100"
          >
            Regressions
          </Link>

          <Link
            href="/monitoring/offenders"
            className="rounded-full bg-neutral-900 px-3 py-1 text-xs font-medium text-neutral-200 ring-1 ring-neutral-700 hover:bg-neutral-800 hover:text-neutral-100"
          >
            Offenders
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
          <div className="font-semibold">Monitoring data is not accessible</div>
          <div className="mt-1 text-amber-100/90">
            These views are likely RLS-protected or not deployed yet. Confirm migrations applied and that your user can
            read the monitoring views.
          </div>
          <div className="mt-2 text-xs text-amber-100/80">
            <span className="font-mono">
              health: {healthRes.error?.message ?? "ok"} · regression: {regressionRes.error?.message ?? "ok"} · churn24:{" "}
              {churn24Res.error?.message ?? "ok"} · churn7: {churn7Res.error?.message ?? "ok"}
            </span>
          </div>
        </div>
      ) : null}

      {/* Snapshot health card */}
      <div className="mt-6 rounded-2xl border border-neutral-800 bg-neutral-900 p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-neutral-100">Snapshot health</div>
            <div className="mt-1 text-xs text-neutral-400">Active vs latest snapshot + freshness + cadence.</div>
          </div>

          <span className={healthPill}>{healthState}</span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl bg-neutral-800 p-3">
            <div className="text-neutral-400">Latest snapshot age</div>
            <div className="mt-1 font-semibold text-neutral-100">
              {fmtMinutes(health?.minutes_since_latest_snapshot ?? null)}
            </div>
          </div>

          <div className="rounded-xl bg-neutral-800 p-3">
            <div className="text-neutral-400">Snapshots (24h)</div>
            <div className="mt-1 font-semibold text-neutral-100">{health?.snapshots_24h ?? "—"}</div>
          </div>

          <div className="rounded-xl bg-neutral-800 p-3">
            <div className="text-neutral-400">Snapshots (7d)</div>
            <div className="mt-1 font-semibold text-neutral-100">{health?.snapshots_7d ?? "—"}</div>
          </div>

          <div className="rounded-xl bg-neutral-800 p-3">
            <div className="text-neutral-400">Latest snapshot at</div>
            <div className="mt-1 font-mono text-xs text-neutral-200">{fmtIso(health?.latest_snapshot_at ?? null)}</div>
          </div>
        </div>

        <div className="mt-4 text-xs text-neutral-400">
          Active logic: <span className="font-mono text-neutral-200">{health?.active_logic_version_id ?? "—"}</span> ·
          Snapshot logic:{" "}
          <span className="font-mono text-neutral-200">{health?.latest_snapshot_logic_version_id ?? "—"}</span>
        </div>
      </div>

      {/* Regression card */}
      <div className="mt-4 rounded-2xl border border-neutral-800 bg-neutral-900 p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-neutral-100">Latest regression</div>
            <div className="mt-1 text-xs text-neutral-400">Latest snapshot vs previous snapshot (aggregate diffs).</div>
          </div>

          <span className={regressionPill}>{regressionState}</span>
        </div>

        {regression ? (
          <>
            <div className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl bg-neutral-800 p-3">
                <div className="text-neutral-400">Δ incidents</div>
                <div className="mt-1 text-lg font-semibold text-neutral-100">
                  {fmtDeltaInt(regression.delta_incident_count)}
                </div>
                <div className="mt-1 text-xs text-neutral-400">{fmtDeltaRate(regression.delta_incident_rate)}</div>
              </div>

              <div className="rounded-xl bg-neutral-800 p-3">
                <div className="text-neutral-400">Δ investigate</div>
                <div className="mt-1 text-lg font-semibold text-neutral-100">
                  {fmtDeltaInt(regression.delta_investigate_count)}
                </div>
                <div className="mt-1 text-xs text-neutral-400">
                  attention {fmtDeltaRate(regression.delta_active_attention_rate)}
                </div>
              </div>

              <div className="rounded-xl bg-neutral-800 p-3">
                <div className="text-neutral-400">Δ avg severity</div>
                <div className="mt-1 text-lg font-semibold text-neutral-100">
                  {fmtDeltaScore(regression.delta_avg_severity_score_7d)}
                </div>
                <div className="mt-1 text-xs text-neutral-400">
                  p90 {fmtDeltaScore(regression.delta_p90_severity_score_7d)}
                </div>
              </div>

              <div className="rounded-xl bg-neutral-800 p-3">
                <div className="text-neutral-400">Δ confidence</div>
                <div className="mt-1 text-sm font-semibold text-neutral-100">
                  low {fmtDeltaRate(regression.delta_confidence_low_rate)}
                </div>
                <div className="mt-1 text-sm text-neutral-200">
                  high {fmtDeltaRate(regression.delta_confidence_high_rate)}
                </div>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-400">
              <div>
                Latest: <span className="font-mono text-neutral-200">{regression.latest_logic_version_id ?? "—"}</span>{" "}
                <span className="text-neutral-500">·</span>{" "}
                <span className="font-mono text-neutral-200">{fmtIso(regression.latest_snapshot_at)}</span>
                {" · "}
                Prev: <span className="font-mono text-neutral-200">{regression.prev_logic_version_id ?? "—"}</span>{" "}
                <span className="text-neutral-500">·</span>{" "}
                <span className="font-mono text-neutral-200">{fmtIso(regression.prev_snapshot_at)}</span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Link href="/monitoring/regressions" className="text-neutral-200 hover:underline">
                  View history →
                </Link>

                <Link href="/monitoring/offenders" className="text-neutral-200 hover:underline">
                  View offenders →
                </Link>

                {prevSnapshotId ? (
                  <Link
                    href={`/monitoring/snapshots/${prevSnapshotId}`}
                    className="rounded-full bg-neutral-900 px-3 py-1 text-[11px] font-medium text-neutral-200 ring-1 ring-neutral-700 hover:bg-neutral-800 hover:text-neutral-100"
                    title="Open previous snapshot drilldown"
                  >
                    Prev #{prevSnapshotId}
                  </Link>
                ) : null}

                {latestSnapshotId ? (
                  <>
                    <Link
                      href={`/monitoring/snapshots/${latestSnapshotId}`}
                      className="rounded-full bg-neutral-900 px-3 py-1 text-[11px] font-medium text-neutral-200 ring-1 ring-neutral-700 hover:bg-neutral-800 hover:text-neutral-100"
                      title="Open latest snapshot drilldown"
                    >
                      Latest #{latestSnapshotId}
                    </Link>

                    <Link
                      href={`/monitoring/offenders/${latestSnapshotId}`}
                      className="rounded-full bg-neutral-900 px-3 py-1 text-[11px] font-medium text-neutral-200 ring-1 ring-neutral-700 hover:bg-neutral-800 hover:text-neutral-100"
                      title="Open offenders for this snapshot (vs its previous)"
                    >
                      Offenders #{latestSnapshotId}
                    </Link>
                  </>
                ) : null}
              </div>
            </div>
          </>
        ) : (
          <div className="mt-3 rounded-xl border border-neutral-800 bg-neutral-950/30 p-3 text-xs text-neutral-400">
            No regression row yet. Take at least two deploy snapshots to enable snapshot-to-snapshot comparison.
          </div>
        )}
      </div>

      {/* Churn tables */}
      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-neutral-800 bg-neutral-900 p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="text-sm font-semibold text-neutral-100">Top churn (24h)</div>
            <div className="text-xs text-neutral-400">{churn24.length} rows</div>
          </div>

          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs text-neutral-400">
                <tr>
                  <th className="px-2 py-2 text-left">signal</th>
                  <th className="px-2 py-2 text-right">status flips</th>
                  <th className="px-2 py-2 text-right">action flips</th>
                  <th className="px-2 py-2 text-right">sev volatility</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-800">
                {churn24.map((r) => (
                  <tr key={r.signal_id} className="hover:bg-neutral-800/40">
                    <td className="px-2 py-2">
                      <Link
                        href={`/decisions/${r.signal_id}`}
                        className="font-mono text-xs text-neutral-200 hover:underline"
                      >
                        {r.signal_id}
                      </Link>
                    </td>
                    <td className="px-2 py-2 text-right font-semibold text-neutral-100">{r.status_flips_24h}</td>
                    <td className="px-2 py-2 text-right text-neutral-200">{r.action_flips_24h}</td>
                    <td className="px-2 py-2 text-right text-neutral-200">
                      {toNum(r.severity_volatility_24h).toFixed(0)}
                    </td>
                  </tr>
                ))}
                {churn24.length === 0 ? (
                  <tr>
                    <td className="px-2 py-3 text-xs text-neutral-400" colSpan={4}>
                      No churn data yet. Take at least two deploy snapshots to create transitions.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-2xl border border-neutral-800 bg-neutral-900 p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="text-sm font-semibold text-neutral-100">Top churn (7d)</div>
            <div className="text-xs text-neutral-400">{churn7.length} rows</div>
          </div>

          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs text-neutral-400">
                <tr>
                  <th className="px-2 py-2 text-left">signal</th>
                  <th className="px-2 py-2 text-right">status flips</th>
                  <th className="px-2 py-2 text-right">action flips</th>
                  <th className="px-2 py-2 text-right">sev volatility</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-800">
                {churn7.map((r) => (
                  <tr key={r.signal_id} className="hover:bg-neutral-800/40">
                    <td className="px-2 py-2">
                      <Link
                        href={`/decisions/${r.signal_id}`}
                        className="font-mono text-xs text-neutral-200 hover:underline"
                      >
                        {r.signal_id}
                      </Link>
                    </td>
                    <td className="px-2 py-2 text-right font-semibold text-neutral-100">{r.status_flips_7d}</td>
                    <td className="px-2 py-2 text-right text-neutral-200">{r.action_flips_7d}</td>
                    <td className="px-2 py-2 text-right text-neutral-200">
                      {toNum(r.severity_volatility_7d).toFixed(0)}
                    </td>
                  </tr>
                ))}
                {churn7.length === 0 ? (
                  <tr>
                    <td className="px-2 py-3 text-xs text-neutral-400" colSpan={4}>
                      No churn data yet. Take at least two deploy snapshots to create transitions.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="mt-6 text-xs text-neutral-400">
        Next: offenders by regression window + per-logic-version grouping (logic changes vs data changes).
      </div>
    </div>
  );
}
