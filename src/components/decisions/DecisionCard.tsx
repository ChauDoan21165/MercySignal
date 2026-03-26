// ============================================================================
// File: src/components/decisions/DecisionCard.tsx
// Project: Mercy Signal
// Purpose:
//   Presentational card for a single production decision.
// Notes:
//   - Pure UI component (no data fetching)
//   - Safe to reuse in lists or detail pages
//   - Intentionally minimal (logic lives elsewhere)
// ============================================================================

import React from "react";

type ProductionStatus = "incident" | "investigate" | "watch" | "ok";

export type DecisionCardRow = {
  signal_id: string;
  severity_score_7d: number;
  production_status: ProductionStatus;
};

function statusClass(status: ProductionStatus): string {
  switch (status) {
    case "incident":
      return "text-red-400";
    case "investigate":
      return "text-amber-400";
    case "watch":
      return "text-blue-400";
    case "ok":
    default:
      return "text-emerald-400";
  }
}

export function DecisionCard({ row }: { row: DecisionCardRow }) {
  return (
    <div className="rounded-2xl border border-neutral-800 bg-neutral-900 p-4">
      <div className={`text-sm font-medium ${statusClass(row.production_status)}`}>
        {row.production_status}
      </div>

      <div className="mt-1 font-mono text-sm text-neutral-200">
        {row.signal_id}
      </div>

      <div className="mt-2 text-lg font-semibold text-neutral-100">
        severity {row.severity_score_7d}
      </div>
    </div>
  );
}
