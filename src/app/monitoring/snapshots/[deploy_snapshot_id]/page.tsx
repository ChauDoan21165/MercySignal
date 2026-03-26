// ============================================================================
// File: src/app/monitoring/snapshots/[deploy_snapshot_id]/page.tsx
// Version: 20260120-04-monitoring-snapshot-detail-drilldown-computed
// Project: Mercy Signal
// Purpose:
//   Snapshot detail: regression vs previous + transition counts + changed signals.
// Notes:
//   - Server Component
//   - Uses:
//       * v_ms_deploy_snapshot_normalized (snapshot metadata)
//       * v_ms_snapshot_regression_history (regression diff for this snapshot)
//       * ms_decision_state_snapshot (compute transitions + changed signals deterministically)
//   - Why compute in-app:
//       The earlier v_ms_snapshot_changed_signals / transition views were “latest-only”.
//       This page must work for ANY snapshot id.
// ============================================================================

import React from "react";
import Link from "next/link";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type SnapshotRow = {
  id: number;
  logic_version_id: string | null;
  reason: string | null;
  git_sha: string | null;
  notes: string | null;
  snapshot_at: string | null;
};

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

type DecisionStateRow = {
  signal_id: string;
  production_status: string | null;
  suggested_action_code: string | null;
  severity_score_7d: number | string | null;
};

type TransitionRow = {
  status_prev: string;
  status_now: string;
  transitions: number;
};

type ChangedSignalRow = {
  signal_id: string;

  status_prev: string | null;
  status_now: string | null;
  status_changed: boolean;

  action_prev: string | null;
  action_now: string | null;
  action_changed: boolean;

  severity_prev: number | string | null;
  severity_now: number | string | null;
  severity_delta: number | string | null;

  change_score: number;
};

function pillClass(base: string) {
  return `inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${base}`;
}

// Dark-theme friendly pills
function okPill() {
  return pillClass("bg-emerald-500/10 text-emerald-200 ring-emerald-500/30");
}
function warnPill() {
  return pillClass("bg-amber-500/10 text-amber-200 ring-amber-500/30");
}
function neutralPill() {
  return pillClass("bg-neutral-800 text-neutral-200 ring-neutral-700");
}
function badPill() {
  return pillClass("bg-red-500/10 text-red-200 ring-red-500/30");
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

function statusRank(s: string | null): number {
  switch ((s ?? "").toLowerCase()) {
    case "incident":
      return 4;
    case "investigate":
      return 3;
    case "watch":
      return 2;
    case "ok":
      return 1;
    case "none":
    default:
      return 0;
  }
}

function safeStatus(s: string | null): string {
  const v = (s ?? "none").toLowerCase();
  if (v === "incident" || v === "investigate" || v === "watch" || v === "ok") return v;
  return "none";
}

function computeChangeScore(args: {
  status_prev: string | null;
  status_now: string | null;
  action_prev: string | null;
  action_now: string | null;
  severity_prev: number;
  severity_now: number;
}): number {
  const statusChanged = safeStatus(args.status_prev) !== safeStatus(args.status_now);
  const actionChanged = (args.action_prev ?? null) !== (args.action_now ?? null);
  const sevDelta = args.severity_now - args.severity_prev;

  // Match the SQL weights you introduced in 20260120_03
  const score =
    (statusChanged ? 120 : 0) +
    (actionChanged ? 25 : 0) +
    Math.min(200, Math.abs(sevDelta)) +
    (sevDelta > 0 ? 30 : 0);

  return Number.isFinite(score) ? score : 0;
}

export default async function SnapshotDetailPage({
  params,
}: {
  params: { deploy_snapshot_id: string };
}) {
  const supabase = await createSupabaseServerClient();
  const id = Number(params.deploy_snapshot_id);
  const validId = Number.isFinite(id) && id > 0;

  if (!validId) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-8 text-neutral-100">
        <div className="rounded-2xl border border-amber-300/30 bg-amber-200/10 p-4 text-sm text-amber-100">
          <div className="font-semibold">Invalid snapshot id</div>
          <div className="mt-1 text-amber-100/90">Expected a positive integer.</div>
          <div className="mt-3">
            <Link href="/monitoring/snapshots" className="text-amber-100 underline">
              Back to snapshots
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const snapRes = await supabase
    .from("v_ms_deploy_snapshot_normalized")
    .select("id, logic_version_id, reason, git_sha, notes, snapshot_at")
    .eq("id", id)
    .limit(1);

  const snapshot: SnapshotRow | null =
    !snapRes.error && snapRes.data && snapRes.data[0] ? (snapRes.data[0] as SnapshotRow) : null;

  const regRes = await supabase
    .from("v_ms_snapshot_regression_history")
    .select("*")
    .eq("deploy_snapshot_id", id)
    .limit(1);

  const regression: RegressionHistoryRow | null =
    !regRes.error && regRes.data && regRes.data[0] ? (regRes.data[0] as RegressionHistoryRow) : null;

  const notFound = !snapshot && !snapRes.error;

  // Compute transitions + changed signals for THIS snapshot vs its previous snapshot.
  let transitions: TransitionRow[] = [];
  let changed: ChangedSignalRow[] = [];

  let drilldownError: string | null = null;

  if (regression?.prev_deploy_snapshot_id) {
    const prevId = regression.prev_deploy_snapshot_id;

    const nowRes = await supabase
      .from("ms_decision_state_snapshot")
      .select("signal_id, production_status, suggested_action_code, severity_score_7d")
      .eq("deploy_snapshot_id", id);

    const prevRes = await supabase
      .from("ms_decision_state_snapshot")
      .select("signal_id, production_status, suggested_action_code, severity_score_7d")
      .eq("deploy_snapshot_id", prevId);

    if (nowRes.error || prevRes.error) {
      drilldownError = `now: ${nowRes.error?.message ?? "ok"} · prev: ${prevRes.error?.message ?? "ok"}`;
    } else {
      const nowRows: DecisionStateRow[] = (nowRes.data ?? []) as DecisionStateRow[];
      const prevRows: DecisionStateRow[] = (prevRes.data ?? []) as DecisionStateRow[];

      const prevBySignal = new Map<string, DecisionStateRow>();
      for (const r of prevRows) prevBySignal.set(r.signal_id, r);

      // transitions accumulator
      const transCounts = new Map<string, number>();

      const out: ChangedSignalRow[] = [];
      for (const n of nowRows) {
        const p = prevBySignal.get(n.signal_id) ?? null;

        const statusPrev = p?.production_status ?? null;
        const statusNow = n.production_status ?? null;

        const actionPrev = p?.suggested_action_code ?? null;
        const actionNow = n.suggested_action_code ?? null;

        const sevPrev = toNum(p?.severity_score_7d ?? 0);
        const sevNow = toNum(n.severity_score_7d ?? 0);

        const statusPrevKey = safeStatus(statusPrev);
        const statusNowKey = safeStatus(statusNow);

        const statusChanged = statusPrevKey !== statusNowKey;
        const actionChanged = (actionPrev ?? null) !== (actionNow ?? null);
        const severityDelta = sevNow - sevPrev;

        const score = computeChangeScore({
          status_prev: statusPrev,
          status_now: statusNow,
          action_prev: actionPrev,
          action_now: actionNow,
          severity_prev: sevPrev,
          severity_now: sevNow,
        });

        out.push({
          signal_id: n.signal_id,
          status_prev: statusPrev,
          status_now: statusNow,
          status_changed: statusChanged,

          action_prev: actionPrev,
          action_now: actionNow,
          action_changed: actionChanged,

          severity_prev: p?.severity_score_7d ?? null,
          severity_now: n.severity_score_7d ?? null,
          severity_delta: Number.isFinite(severityDelta) ? severityDelta : 0,

          change_score: score,
        });

        const key = `${statusPrevKey}→${statusNowKey}`;
        transCounts.set(key, (transCounts.get(key) ?? 0) + 1);
      }

      // sort changed by (score desc, then worse status_now, then signal_id)
      out.sort((a, b) => {
        const ds = b.change_score - a.change_score;
        if (ds !== 0) return ds;

        const br = statusRank(b.status_now);
        const ar = statusRank(a.status_now);
        if (br !== ar) return br - ar;

        return a.signal_id.localeCompare(b.signal_id);
      });

      changed = out.slice(0, 50);

      // build transitions array sorted by count desc
      const trans: TransitionRow[] = [];
      for (const [k, v] of transCounts.entries()) {
        const [from, to] = k.split("→");
        trans.push({ status_prev: from ?? "none", status_now: to ?? "none", transitions: v });
      }
      trans.sort((a, b) => b.transitions - a.transitions || a.status_prev.localeCompare(b.status_prev) || a.status_now.localeCompare(b.status_now));
      transitions = trans.slice(0, 50);
    }
  }

  const blocked =
    !!snapRes.error ||
    (!!regression?.prev_deploy_snapshot_id && drilldownError != null && !notFound);

  const regressionState = !regression
    ? "no prev"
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

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 text-neutral-100">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="text-sm text-neutral-400">
            <Link href="/monitoring" className="hover:underline">
              Monitoring
            </Link>{" "}
            <span className="text-neutral-600">/</span>{" "}
            <Link href="/monitoring/snapshots" className="hover:underline">
              Snapshots
            </Link>{" "}
            <span className="text-neutral-600">/</span>{" "}
            <span className="font-mono text-neutral-200">{id}</span>
          </div>

          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-neutral-100">Snapshot {id}</h1>

          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-neutral-300">
            {snapshot?.logic_version_id ? (
              <Link
                href={`/logic/${snapshot.logic_version_id}`}
                className="font-mono text-xs text-neutral-200 hover:underline"
              >
                {snapshot.logic_version_id}
              </Link>
            ) : (
              <span className="text-neutral-500">—</span>
            )}

            {snapshot?.reason ? (
              <span className={pillClass("bg-neutral-800 text-neutral-200 ring-neutral-700")}>
                {snapshot.reason}
              </span>
            ) : null}

            {snapshot?.git_sha ? <span className="font-mono text-xs text-neutral-300">{snapshot.git_sha}</span> : null}

            <span className="font-mono text-xs text-neutral-400">{snapshot?.snapshot_at ?? "—"}</span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/monitoring/snapshots"
            className="rounded-full bg-neutral-900 px-3 py-1 text-xs font-medium text-neutral-200 ring-1 ring-neutral-700 hover:bg-neutral-800 hover:text-neutral-100"
          >
            All snapshots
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
        </div>
      </div>

      {blocked ? (
        <div className="mt-4 rounded-2xl border border-amber-300/30 bg-amber-200/10 p-4 text-sm text-amber-100">
          <div className="font-semibold">Snapshot detail is not accessible</div>
          <div className="mt-1 text-amber-100/90">Verify migrations applied and read access.</div>
          <div className="mt-2 text-xs text-amber-100/80">
            <span className="font-mono">
              snap: {snapRes.error?.message ?? "ok"} · reg: {regRes.error?.message ?? "ok"}
              {drilldownError ? ` · drilldown: ${drilldownError}` : ""}
            </span>
          </div>
        </div>
      ) : null}

      {notFound ? (
        <div className="mt-4 rounded-2xl border border-amber-300/30 bg-amber-200/10 p-4 text-sm text-amber-100">
          <div className="font-semibold">Snapshot not found</div>
          <div className="mt-1 text-amber-100/90">No deploy snapshot row exists for id {id}.</div>
          <div className="mt-3">
            <Link href="/monitoring/snapshots" className="text-amber-100 underline">
              Back to snapshots
            </Link>
          </div>
        </div>
      ) : null}

      {/* Regression card */}
      <div className="mt-6 rounded-2xl border border-neutral-800 bg-neutral-900 p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-neutral-100">Regression vs previous snapshot</div>
            <div className="mt-1 text-xs text-neutral-400">Aggregate diffs between this snapshot and the prior one.</div>
          </div>
          <span className={regressionPill}>{regressionState}</span>
        </div>

        {regression ? (
          <>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 text-sm">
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

            <div className="mt-4 text-xs text-neutral-400">
              Prev snapshot:{" "}
              <Link
                href={`/monitoring/snapshots/${regression.prev_deploy_snapshot_id}`}
                className="font-mono text-neutral-200 hover:underline"
              >
                {regression.prev_deploy_snapshot_id}
              </Link>{" "}
              <span className="text-neutral-600">·</span>{" "}
              <span className="font-mono text-neutral-300">{regression.prev_snapshot_at ?? "—"}</span>
            </div>
          </>
        ) : (
          <div className="mt-3 rounded-xl border border-neutral-800 bg-neutral-950/30 p-3 text-xs text-neutral-400">
            No previous snapshot to compare against (this is likely the first snapshot).
          </div>
        )}
      </div>

      {/* Transition breakdown */}
      <div className="mt-6 rounded-2xl border border-neutral-800 bg-neutral-900 p-4 shadow-sm">
        <div className="flex items-center justify-between">
          <div className="text-sm font-semibold text-neutral-100">Status transitions</div>
          <div className="text-xs text-neutral-400">{transitions.length} rows</div>
        </div>

        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs text-neutral-400">
              <tr>
                <th className="px-2 py-2 text-left">from</th>
                <th className="px-2 py-2 text-left">to</th>
                <th className="px-2 py-2 text-right">count</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-800">
              {transitions.map((r, idx) => (
                <tr key={`${r.status_prev}-${r.status_now}-${idx}`} className="hover:bg-neutral-800/40">
                  <td className="px-2 py-2 font-mono text-xs text-neutral-200">{r.status_prev}</td>
                  <td className="px-2 py-2 font-mono text-xs text-neutral-200">{r.status_now}</td>
                  <td className="px-2 py-2 text-right font-semibold text-neutral-100">{r.transitions}</td>
                </tr>
              ))}
              {transitions.length === 0 ? (
                <tr>
                  <td className="px-2 py-3 text-xs text-neutral-400" colSpan={3}>
                    No transition data (need at least two snapshots with captured decision states).
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>

      {/* Changed signals */}
      <div className="mt-6 rounded-2xl border border-neutral-800 bg-neutral-900 p-4 shadow-sm">
        <div className="flex items-center justify-between">
          <div className="text-sm font-semibold text-neutral-100">Changed signals</div>
          <div className="text-xs text-neutral-400">{changed.length} shown</div>
        </div>

        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs text-neutral-400">
              <tr>
                <th className="px-2 py-2 text-left">signal</th>
                <th className="px-2 py-2 text-left">status</th>
                <th className="px-2 py-2 text-left">action</th>
                <th className="px-2 py-2 text-right">Δ severity</th>
                <th className="px-2 py-2 text-right">score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-800">
              {changed.map((r) => (
                <tr key={r.signal_id} className="hover:bg-neutral-800/40">
                  <td className="px-2 py-2">
                    <Link
                      href={`/decisions/${r.signal_id}`}
                      className="font-mono text-xs text-neutral-200 hover:underline"
                    >
                      {r.signal_id}
                    </Link>
                  </td>
                  <td className="px-2 py-2 font-mono text-xs text-neutral-200">
                    {r.status_prev ?? "—"} <span className="text-neutral-500">→</span> {r.status_now ?? "—"}
                  </td>
                  <td className="px-2 py-2 font-mono text-xs text-neutral-300">
                    {(r.action_prev ?? "—").toString()} <span className="text-neutral-500">→</span>{" "}
                    {(r.action_now ?? "—").toString()}
                  </td>
                  <td className="px-2 py-2 text-right font-semibold text-neutral-100">
                    {fmtDeltaScore(r.severity_delta)}
                  </td>
                  <td className="px-2 py-2 text-right font-semibold text-neutral-100">{r.change_score.toFixed(0)}</td>
                </tr>
              ))}
              {changed.length === 0 ? (
                <tr>
                  <td className="px-2 py-3 text-xs text-neutral-400" colSpan={5}>
                    No changes detected for this snapshot vs previous (or drilldown data not captured).
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>

        {regression?.prev_deploy_snapshot_id ? (
          <div className="mt-3 text-xs text-neutral-500">
            Tip: this is capped at 50 rows for safety. Increase once performance is confirmed.
          </div>
        ) : null}
      </div>
    </div>
  );
}
