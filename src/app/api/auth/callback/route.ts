// ============================================================================
// File: src/app/api/auth/callback/route.ts
// Project: Mercy Signal
// Purpose:
//   - OAuth callback: exchange code for Supabase session
//   - Write Supabase auth cookies onto the redirect response (host-correct)
// Notes:
//   - Avoids res.request.cookies (not available in some Next.js versions)
//   - For exchangeCodeForSession, setAll() is what matters
// ============================================================================

import { NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";

export const runtime = "nodejs";

function safeNextPath(next: string | null): string {
  if (!next) return "/decisions";
  if (!next.startsWith("/")) return "/decisions";
  if (next.startsWith("//")) return "/decisions";
  return next;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const next = safeNextPath(url.searchParams.get("next"));

  if (!code) {
    return NextResponse.redirect(new URL(`/auth/error?reason=missing_code`, url.origin));
  }

  // Create the redirect response FIRST so we can attach cookies to it.
  const redirectTo = new URL(next, url.origin);
  const res = NextResponse.redirect(redirectTo);

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        // We don't need to read cookies for the code exchange in this route.
        // The important part is writing the new session cookies onto `res`.
        getAll() {
          return [];
        },
        setAll(cookiesToSet) {
          for (const c of cookiesToSet) {
            res.cookies.set(c.name, c.value, c.options);
          }
        },
      },
    }
  );

  const { error } = await supabase.auth.exchangeCodeForSession(code);

  if (error) {
    return NextResponse.redirect(new URL(`/auth/error?reason=exchange_failed`, url.origin));
  }

  return res;
}
