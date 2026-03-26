// ============================================================================
// File: src/lib/entitlement.ts
// Project: Mercy Signal
// Purpose:
//   - Fetch current user's entitlement from DB (v_my_entitlement)
//   - Server-side only
// Notes:
//   - Returns a safe fallback when unauthenticated / missing row / RLS blocks
//   - Never throws (entitlements must not crash rendering)
// ============================================================================

import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type MyEntitlement = {
  plan_code: string; // e.g. "free", "pro"
  status: "active" | "inactive" | "expired";
  starts_at: string | null;
  ends_at: string | null;
};

const FALLBACK: MyEntitlement = {
  plan_code: "free",
  status: "active",
  starts_at: null,
  ends_at: null,
};

function normalizePlanCode(v: unknown): string {
  if (typeof v !== "string") return "free";
  const s = v.trim().toLowerCase();
  return s.length ? s : "free";
}

function normalizeStatus(v: unknown): MyEntitlement["status"] {
  if (v === "active" || v === "inactive" || v === "expired") return v;
  return "active";
}

/**
 * Fetch the current user's entitlement.
 *
 * Expected fallback cases:
 * - unauthenticated (auth.uid() null => RLS/no row)
 * - authenticated but no entitlement row yet
 * - view missing / blocked / transient DB errors
 *
 * Never throws.
 */
export async function fetchMyEntitlement(): Promise<MyEntitlement> {
  try {
    const supabase = await createSupabaseServerClient();

    const { data, error } = await supabase
      .from("v_my_entitlement")
      .select("plan_code, status, starts_at, ends_at")
      .maybeSingle();

    // PostgREST often uses 406 for "no rows" with maybeSingle in some setups.
    // We treat ANY error as "safe fallback".
    if (error || !data) return FALLBACK;

    return {
      plan_code: normalizePlanCode((data as any).plan_code),
      status: normalizeStatus((data as any).status),
      starts_at: typeof (data as any).starts_at === "string" ? (data as any).starts_at : null,
      ends_at: typeof (data as any).ends_at === "string" ? (data as any).ends_at : null,
    };
  } catch {
    return FALLBACK;
  }
}

/**
 * Convenience helper: determines if entitlement allows Pro features.
 *
 * IMPORTANT:
 * - Do NOT infer entitlement from status alone.
 * - Only plan_code controls feature access.
 */
export function isPro(planCode: string | null | undefined): boolean {
  return normalizePlanCode(planCode) !== "free";
}
