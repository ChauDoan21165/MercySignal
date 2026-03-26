// ============================================================================
// File: src/app/auth/bootstrap/route.ts
// Version: 20260126-01-auth-bootstrap-simplify
// Project: Mercy Signal
// Purpose:
//   Dev bootstrap route for Supabase auth testing / session wiring.
// Notes:
//   - Keeps a stable route shape for later ecosystem auth.
//   - Verifies server-side Supabase client wiring before redirecting back.
// ============================================================================

import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

export async function GET(request: Request) {
  await createSupabaseServerClient();
  return NextResponse.redirect(new URL("/decisions", request.url));
}
