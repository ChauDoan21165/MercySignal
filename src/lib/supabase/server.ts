// ============================================================================
// File: src/lib/supabase/server.ts
// Project: Mercy Signal
// Purpose:
//   Supabase server client for Next.js App Router (Server Components safe).
// Notes:
//   - Server Components must NOT write cookies.
//   - Next.js 16.1.x: cookies() / headers() may be async depending on minor.
//   - We build a sync cookie snapshot for @supabase/ssr (expects getAll() sync).
// ============================================================================

import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies, headers } from "next/headers";

function mustGetEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env var: ${name}`);
  return v;
}

function parseCookieHeader(cookieHeader: string | null): Array<{ name: string; value: string }> {
  if (!cookieHeader) return [];

  return cookieHeader
    .split(";")
    .map((p) => p.trim())
    .filter(Boolean)
    .map((kv) => {
      const eq = kv.indexOf("=");
      if (eq === -1) return null;
      const name = kv.slice(0, eq).trim();
      const value = kv.slice(eq + 1).trim();
      if (!name) return null;
      return { name, value };
    })
    .filter((x): x is { name: string; value: string } => !!x);
}

async function getCookieSnapshot(): Promise<Array<{ name: string; value: string }>> {
  // 1) Prefer cookies().getAll() if present
  try {
    const store = await cookies();
    // guard for shapes where cookies() returns an object with getAll()
    if (store && typeof (store as { getAll?: unknown }).getAll === "function") {
      const all = (store as { getAll: () => Array<{ name: string; value: string }> }).getAll();
      return all.map((c) => ({ name: c.name, value: c.value }));
    }
  } catch {
    // ignore and fall back
  }

  // 2) Fallback: parse Cookie header
  try {
    const h = await headers();
    const cookieHeader = typeof (h as { get?: unknown })?.get === "function" ? (h as { get: (k: string) => string | null }).get("cookie") : null;
    return parseCookieHeader(cookieHeader);
  } catch {
    return [];
  }
}

export async function createSupabaseServerClient() {
  const supabaseUrl = mustGetEnv("NEXT_PUBLIC_SUPABASE_URL");
  const supabaseAnonKey = mustGetEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY");

  // Precompute a sync snapshot for @supabase/ssr
  const snapshot = await getCookieSnapshot();

  return createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return snapshot;
      },
      setAll() {
        // No-op in Server Components (cookie writes must happen in route handlers/middleware).
      },
    },
  });
}
