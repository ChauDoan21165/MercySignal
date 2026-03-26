// ============================================================================
// File: src/app/auth/callback/route.ts
// Project: Mercy Signal
// Purpose:
//   - OAuth callback: exchange code -> Supabase session -> set cookies -> redirect
// Notes:
//   - MUST set cookies on the NextResponse (response cookies) so browser receives them
//   - Avoids cookies() store edge-cases by reading from request headers
//   - runtime=nodejs avoids edge cookie quirks
// ============================================================================

import { NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";

export const runtime = "nodejs";

function safeNextPath(next: string | null): string {
  // Only allow relative paths to avoid open-redirects.
  if (!next) return "/decisions";
  if (!next.startsWith("/")) return "/decisions";
  if (next.startsWith("//")) return "/decisions";
  return next;
}

function parseCookieHeader(cookieHeader: string | null): { name: string; value: string }[] {
  if (!cookieHeader) return [];
  return cookieHeader
    .split(";")
    .map((p) => p.trim())
    .filter(Boolean)
    .map((kv) => {
      const idx = kv.indexOf("=");
      if (idx === -1) return { name: kv, value: "" };
      return { name: kv.slice(0, idx), value: kv.slice(idx + 1) };
    });
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const next = safeNextPath(url.searchParams.get("next"));

  if (!code) {
    return NextResponse.redirect(new URL(`/auth/error?reason=missing_code`, url.origin));
  }

  // Create the response FIRST, so we can attach Set-Cookie to it.
  const redirectUrl = new URL(next, url.origin);
  const res = NextResponse.redirect(redirectUrl);

  // Read incoming cookies from request headers (most compatible)
  const incoming = parseCookieHeader(req.headers.get("cookie"));

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          // @supabase/ssr expects an array of { name, value }
          return incoming;
        },
        setAll(cookiesToSet) {
          // IMPORTANT: set cookies on the RESPONSE so the browser receives them
          for (const c of cookiesToSet) {
            res.cookies.set(c.name, c.value, c.options);
          }
        },
      },
    }
  );

  const { error } = await supabase.auth.exchangeCodeForSession(code);

  if (error) {
    // Surface the real reason in your terminal logs (do not leak to user)
    const _err = error as unknown;
    const safeName = typeof (_err as Record<string, unknown>).name === "string" ? (_err as Record<string, unknown>).name : undefined;
    const safeStatus = typeof (_err as Record<string, unknown>).status === "string" ? (_err as Record<string, unknown>).status : undefined;

    console.error("[auth/callback] exchangeCodeForSession failed:", {
      message: error.message,
      name: safeName,
      status: safeStatus,
    });

    return NextResponse.redirect(new URL(`/auth/error?reason=exchange_failed`, url.origin));
  }

  return res;
}
