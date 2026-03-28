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

type CookiePair = { name: string; value: string };

function mustGetEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env var: ${name}`);
  return v;
}

function parseCookieHeader(cookieHeader: string | null): CookiePair[] {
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
    .filter((x): x is CookiePair => x !== null);
}

async function getCookieSnapshot(): Promise<CookiePair[]> {
  // 1) Prefer cookies().getAll() if present
  try {
    const store = await cookies();

    if (store && typeof store.getAll === "function") {
      const all = store.getAll();
      return all.map((c) => ({ name: c.name, value: c.value }));
    }
  } catch {
    // ignore and fall back
  }

  // 2) Fallback: parse Cookie header
  try {
    const h = await headers();
    const cookieHeader = h.get("cookie");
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
        // No-op in Server Components.
        // Cookie writes must happen in route handlers, server actions, or middleware.
      },
    },
  });
}