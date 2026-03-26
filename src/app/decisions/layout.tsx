// ============================================================================
// File: src/app/decisions/layout.tsx
// Project: Mercy Signal
// Purpose:
//   - Server-only entitlement gate for the /decisions area
// Notes:
//   - Assumes server Supabase client is correctly wired
//   - Auth failures are real failures (no defensive banners)
// ============================================================================

import type { ReactNode } from "react";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type MyEntitlementRow = {
  plan_code: string | null;
  status: string | null;
  starts_at: string | null;
  ends_at: string | null;
  is_entitled: boolean | null;
};

function Unauthenticated() {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10">
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-amber-900">
        <div className="font-semibold">Authentication required</div>
        <div className="mt-1 text-sm text-amber-800">
          Please sign in to view Production Decisions.
        </div>
      </div>
    </div>
  );
}

function UpgradeRequired() {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-sm">
        <div className="font-semibold">Upgrade required</div>
        <div className="mt-1 text-sm text-slate-600">
          Your plan does not include access to Production Decisions.
        </div>
      </div>
    </div>
  );
}

export default async function DecisionsLayout({
  children,
}: {
  children: ReactNode;
}) {
  // 1) Create ONE server client
  const supabase = await createSupabaseServerClient();

  // 2) Auth check (hard requirement)
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return <Unauthenticated />;
  }

  // 3) Entitlement gate
  const { data, error } = await supabase
    .from("v_my_entitlement")
    .select("plan_code, status, starts_at, ends_at, is_entitled")
    .limit(1)
    .maybeSingle<MyEntitlementRow>();

  const isEntitled = !error && data?.is_entitled === true;

  if (!isEntitled) {
    return <UpgradeRequired />;
  }

  return <>{children}</>;
}
