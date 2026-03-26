// ============================================================================
// File: src/app/ops/page.tsx
// Version: 20260118-01-ops-contract-health
// Project: Mercy Signal
// Purpose:
//   Operator-facing read-only health page.
//   Shows DB contract invariants from v_ms_contract_health.
// Notes:
//   - Server Component
//   - Read-only
//   - Safe under RLS: shows demo rows + debug hint if blocked/missing
// ============================================================================

import React from "react";
import Link from "next/link";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type HealthStatus = "ok" | "fail" | "skip" | string;

type ContractHealthRow = {
  check_key: string;
  status: HealthStatus;
  details: string | null;
  checked_at: string | null;
};

function pillClass(base: string) {
  return `inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${base}`;
}

function statusPill(status: HealthStatus) {
  switch (status) {
    case "ok":
      return pillClass("bg-emerald-50 text-emerald-700 ring-emerald-200");
    case "fail":
      return pillClass("bg-red-50 text-red-700 ring-red-200");
    case "skip":
      return pillClass("bg-slate-50 text-slate-700 ring-slate-200");
    default:
      return pillClass("bg-amber-50 text-amber-700 ring-amber-200");
  }
}

function formatDate(s: string | null): string {
  if (!s) return "—";
  return s.replace("T", " ").replace("Z", " UTC");
}

function demoRows(): ContractHealthRow[] {
  return [
    {
      check_key: "active_logic_exists",
      status: "ok",
      details: `{"active_logic_id":"demo-logic-001","source":"demo"}`,
      checked_at: "2026-01-18 00:00:00+00",
    },
    {
      check_key: "active_logic_exactly_one",
      status: "ok",
      details: `{"active_rows":1}`,
      checked_at: "2026-01-18 00:00:00+00",
    },
    {
      check_key: "latest_snapshot_exists",
      status: "ok",
      details: `{"snapshot_logic_id":"demo-logic-001","snapshot_created_at":"2026-01-18 00:00:00+00"}`,
      checked_at: "2026-01-18 00:00:00+00",
    },
    {
      check_key: "logic_drift_active_vs_snapshot",
      status: "ok",
      details: `{"active_logic_id":"demo-logic-001","snapshot_logic_id":"demo-logic-001","snapshot_created_at":"2026-01-18 00:00:00+00"}`,
      checked_at: "2026-01-18 00:00:00+00",
    },
    {
      check_key: "snapshot_orphans",
      status: "ok",
      details: `{"orphan_count":0}`,
      checked_at: "2026-01-18 00:00:00+00",
    },
  ];
}

export default async function OpsPage() {
  const supabase = await createSupabaseServerClient();

  const { data, error } = await supabase
    .from("v_ms_contract_health")
    .select("check_key, status, details, checked_at")
    .order("check_key", { ascending: true });

  const rows = (data as ContractHealthRow[] | null) ?? [];
  const showDemo = rows.length === 0;

  const finalRows = showDemo ? demoRows() : rows;

  const failCount = finalRows.filter((r) => r.status === "fail").length;
  const okCount = finalRows.filter((r) => r.status === "ok").length;
  const skipCount = finalRows.filter((r) => r.status === "skip").length;

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-8 text-neutral-100">
      {/* Header */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-neutral-100">Ops</h1>
          <div className="mt-1 text-sm text-neutral-400">Contract health checks (read-only)</div>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/decisions"
            className="rounded-xl bg-neutral-800 px-3 py-2 text-sm text-neutral-100 ring-1 ring-neutral-700 hover:bg-neutral-700"
          >
            Decisions
          </Link>
          <Link
            href="/logic"
            className="rounded-xl bg-neutral-800 px-3 py-2 text-sm text-neutral-100 ring-1 ring-neutral-700 hover:bg-neutral-700"
          >
            Logic
          </Link>
        </div>
      </div>

      {/* Demo banner */}
      {showDemo ? (
        <div className="mb-4 rounded-2xl border border-amber-300/30 bg-amber-200/10 p-4 text-sm text-amber-100">
          <div className="font-semibold">Demo data</div>
          <div className="mt-1 text-amber-100/90">
            Live rows are not visible. This usually means the view hasn’t been created yet, or it’s RLS-protected for
            your current session.
          </div>
          <div className="mt-2 text-xs text-amber-100/80">
            <span className="font-mono">error: {error?.message ?? "none"} · source: v_ms_contract_health</span>
          </div>
        </div>
      ) : null}

      {/* Summary */}
      <div className="mb-4 grid grid-cols-3 gap-3 text-sm">
        <div className="rounded-2xl border border-neutral-800 bg-neutral-900 p-4">
          <div className="text-neutral-400">OK</div>
          <div className="mt-1 text-2xl font-semibold text-neutral-100">{okCount}</div>
        </div>
        <div className="rounded-2xl border border-neutral-800 bg-neutral-900 p-4">
          <div className="text-neutral-400">FAIL</div>
          <div className="mt-1 text-2xl font-semibold text-neutral-100">{failCount}</div>
        </div>
        <div className="rounded-2xl border border-neutral-800 bg-neutral-900 p-4">
          <div className="text-neutral-400">SKIP</div>
          <div className="mt-1 text-2xl font-semibold text-neutral-100">{skipCount}</div>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-2xl border border-neutral-800 bg-neutral-900">
        <div className="border-b border-neutral-800 px-4 py-3 text-sm font-medium text-neutral-200">
          v_ms_contract_health
        </div>

        <div className="divide-y divide-neutral-800">
          {finalRows.map((r) => (
            <div key={r.check_key} className="px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-mono text-sm text-neutral-100">{r.check_key}</div>
                  <div className="mt-1 text-xs text-neutral-400">checked_at: {formatDate(r.checked_at)}</div>
                </div>
                <span className={statusPill(r.status)}>{String(r.status)}</span>
              </div>

              <div className="mt-2 rounded-xl border border-neutral-800 bg-neutral-950/30 p-3">
                <div className="text-xs text-neutral-400">details</div>
                <pre className="mt-1 overflow-x-auto whitespace-pre-wrap break-words text-xs text-neutral-200">
                  {r.details ?? "—"}
                </pre>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="mt-4 text-xs text-neutral-400">
        Tip: if this page shows demo rows, apply the migration that creates <span className="font-mono">public.v_ms_contract_health</span>.
      </div>
    </div>
  );
}
