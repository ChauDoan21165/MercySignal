import { createSupabaseServerClient } from "@/lib/supabase/server";
import { fetchSnapshotHealth } from "@/lib/snapshot/health";
import { fetchDecisionList } from "@/lib/decisions/list";
import {
  DecisionCard,
  type DecisionCardRow,
} from "@/components/decisions/DecisionCard";
import DecisionCardLink from "./DecisionCardLink.client";

type DecisionRow = DecisionCardRow;

function demoRow(): DecisionRow {
  return {
    signal_id: "demo-signal",
    severity_score_7d: 245,
    production_status: "incident",
  };
}

export default async function DecisionsPage() {
  const supabase = await createSupabaseServerClient();

  const { rows, sourceName } = await fetchDecisionList(supabase);
  await fetchSnapshotHealth(supabase);

  const showDemo = rows.length === 0;
  const finalRows = showDemo ? [demoRow()] : rows;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 text-neutral-100">
      <h1 className="text-2xl font-semibold tracking-tight">
        Production Decisions
      </h1>

      {showDemo && (
        <div className="mt-4 rounded-lg border border-yellow-500/30 bg-yellow-500/10 px-4 py-3 text-sm text-yellow-200">
          Showing demo data because no decision rows were found.
        </div>
      )}

      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
        {finalRows.map((r) => (
          <DecisionCardLink
            key={r.signal_id}
            href={`/decisions/${r.signal_id}`}
          >
            <DecisionCard row={r} />
          </DecisionCardLink>
        ))}
      </div>

      <div className="mt-6 text-xs text-neutral-400">
        Data source: <span className="font-mono">{sourceName}</span>
      </div>
    </div>
  );
}