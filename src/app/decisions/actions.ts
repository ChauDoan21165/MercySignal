// ============================================================================
// File: src/app/decisions/actions.ts
// Version: 20260118-02-decisions-snapshot-server-action-rpc
// Project: Mercy Signal
// Purpose:
//   Server Action to create a deploy snapshot via a safe DB RPC and return a
//   user-visible result.
// Notes:
//   - No direct insert into ms_deploy_snapshot anymore.
//   - Calls ms_take_deploy_snapshot() so DB enforces RLS + cooldown/idempotency.
// ============================================================================

"use server";

import { createSupabaseServerClient } from "@/lib/supabase/server";

export type SnapshotActionState = {
  ok: boolean | null;
  message: string | null;
  created_at?: string | null;
  logic_version_id?: string | null;
};

function okState(message: string, extra?: Partial<SnapshotActionState>): SnapshotActionState {
  return { ok: true, message, ...extra };
}

function errState(message: string): SnapshotActionState {
  return { ok: false, message };
}

type RpcSnapshotResult =
  | {
      ok?: boolean | null;
      message?: string | null;
      logic_version_id?: string | null;
      created_at?: string | null;
    }
  | null
  | undefined;

function normalizeRpcResult(data: unknown): { ok: boolean; message: string; created_at?: string | null; logic_version_id?: string | null } {
  const row = (Array.isArray(data) ? (data as unknown[])[0] : data) as RpcSnapshotResult;

  const ok = row?.ok;
  const message = row?.message;
  const created_at = row?.created_at ?? null;
  const logic_version_id = row?.logic_version_id ?? null;

  // Default behavior if RPC doesn't return ok/message (still keep UI usable)
  if (typeof ok === "boolean" && typeof message === "string") {
    return { ok, message, created_at, logic_version_id };
  }

  return {
    ok: true,
    message: logic_version_id
      ? `Snapshot created for ${logic_version_id}${created_at ? ` at ${created_at}` : ""}.`
      : `Snapshot created.`,
    created_at,
    logic_version_id,
  };
}

export async function createDeploySnapshot(
  _prevState: SnapshotActionState,
  _formData: FormData
): Promise<SnapshotActionState> {
  try {
    const supabase = await createSupabaseServerClient();

    // ✅ DB owns safety + idempotency + active-logic lookup
    const { data, error } = await supabase.rpc("ms_take_deploy_snapshot", {
      p_cooldown_minutes: 10,
      p_reason: "ui",
    });

    if (error) {
      return errState(`Snapshot failed: ${error.message}`);
    }

    const r = normalizeRpcResult(data);
    return r.ok
      ? okState(r.message, { created_at: r.created_at ?? null, logic_version_id: r.logic_version_id ?? null })
      : errState(r.message);
  } catch (err) {
    const e = err as unknown;
    const msg = typeof (e as { message?: unknown })?.message === "string" ? (e as { message: string }).message : "unknown error";
    return errState(`Snapshot failed: ${msg}`);
  }
}
