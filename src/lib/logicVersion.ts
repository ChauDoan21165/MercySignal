// ============================================================================
// File: src/lib/logicVersion.ts
// Project: Mercy Signal
// Purpose:
//   Helpers to fetch the active logic version and the latest deploy snapshot
//   logic version id (best-effort; safe under RLS).
// Notes:
//   - createSupabaseServerClient() returns a Promise in our App Router setup.
//   - Always await the client before calling .from() / .rpc().
// ============================================================================

import { createSupabaseServerClient } from "@/lib/supabase/server";

export type LogicVersionInfo = {
  active_logic_version_id: string | null;
  snapshot_logic_version_id: string | null;
};

export async function getLogicVersionInfo(): Promise<LogicVersionInfo> {
  const supabase = await createSupabaseServerClient();

  const [{ data: active }, { data: snapshot }] = await Promise.all([
    supabase
      .from("ms_decision_logic_version")
      .select("id")
      .eq("is_active", true)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),

    supabase
      .from("ms_deploy_snapshot")
      .select("logic_version_id, created_at, inserted_at")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  return {
    active_logic_version_id: active?.id ?? null,
    snapshot_logic_version_id: snapshot?.logic_version_id ?? null,
  };
}
