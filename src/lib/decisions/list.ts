// ============================================================================
// File: src/lib/decisions/list.ts
// Project: Mercy Signal
// Purpose:
//   Data access for Production Decisions list.
// Notes:
//   - Server-only
//   - Read-only
//   - Page-safe abstraction
// ============================================================================

export type ProductionStatus = "incident" | "investigate" | "watch" | "ok";

export type DecisionListRow = {
  signal_id: string;
  severity_score_7d: number;
  production_status: ProductionStatus;
};

type SupabaseSelectResult = { data: unknown[] | null; error?: { message?: string } | null };

type SupabaseLike = {
  from: (name: string) => {
    select: (s: string) => Promise<SupabaseSelectResult>;
  };
};

export async function fetchDecisionList(
  supabase: unknown
): Promise<{ rows: DecisionListRow[]; sourceName: string }> {
  const sb = supabase as SupabaseLike;

  const { data } = await sb
    .from("v_production_decisions")
    .select("signal_id, severity_score_7d, production_status");

  return {
    rows: (data ?? []) as DecisionListRow[],
    sourceName: "v_production_decisions",
  };
}
