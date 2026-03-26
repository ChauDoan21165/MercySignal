// ============================================================================
// File: src/app/auth/login/route.ts
// Project: Mercy Signal
// Purpose:
//   Start OAuth login via Supabase hosted auth.
// Notes:
//   - Uses Supabase /auth/v1/authorize
//   - Provider MUST match a Supabase-supported provider id (e.g. linkedin_oidc)
//   - Redirects back to /auth/callback which exchanges code for a session cookie
// ============================================================================

import { NextResponse } from "next/server";

function safeNextPath(next: string | null): string {
  if (!next) return "/decisions";
  if (!next.startsWith("/")) return "/decisions";
  if (next.startsWith("//")) return "/decisions";
  return next;
}

export async function GET(req: Request) {
  const url = new URL(req.url);

  // Where user should end up after callback completes
  const next = safeNextPath(url.searchParams.get("next"));

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const authorize = new URL("/auth/v1/authorize", supabaseUrl);

  // ✅ FIX: Supabase does NOT support provider=oidc
  // If you enabled "LinkedIn (OIDC)" in Supabase, the provider is "linkedin_oidc".
  authorize.searchParams.set("provider", "linkedin_oidc");

  // Must be absolute and must match Supabase Auth "Redirect URLs" allowlist
  const redirectTo = new URL("/auth/callback", url.origin);
  redirectTo.searchParams.set("next", next);

  authorize.searchParams.set("redirect_to", redirectTo.toString());

  return NextResponse.redirect(authorize.toString());
}
