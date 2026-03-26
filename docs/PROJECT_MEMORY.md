# Project Memory

_Last updated: 2026-03-26_

This file is a compact memory of what the repo currently looks like so future work does not start from the wrong assumptions.

## What Mercy Signal looks like today

Mercy Signal currently presents as a **Next.js + Supabase operator console** centered on production decision data.

Important route families already in the repo:

- `/decisions`
- `/logic`
- `/monitoring`
- `/ops`
- `/login`

## Important implementation patterns

### UI patterns

- Server Components are the default for route pages.
- Many pages are explicitly read-only.
- Several pages intentionally render demo/fallback states instead of crashing when data is blocked or absent.
- Dark neutral styling is used heavily in operator pages.

### Data patterns

- The database contract is heavily view-based.
- Decision explainability is a first-class concern.
- Snapshotting and regression analysis are core concepts.
- Logic versioning is exposed to operators, not buried internally.

### Safety patterns

- Server actions prefer DB RPCs for guarded operations.
- Helpers often normalize errors into safe fallback objects.
- The UI is designed to stay usable even under partial configuration.

## Known mismatch to remember

The repo documentation lagged behind the implementation:

- `README.md` remained boilerplate
- `docs/*.md` were empty placeholders before the 2026-03-26 documentation pass
- `ROADMAP.md` reflects an older, more generic product framing than the current codebase

## Practical advice for future sessions

When trying to understand this repo, inspect these first:

1. `src/app/decisions/page.tsx`
2. `src/app/decisions/[signal_id]/page.tsx`
3. `src/app/logic/page.tsx`
4. `src/app/monitoring/page.tsx`
5. `src/app/ops/page.tsx`
6. `src/lib/snapshot/health.ts`
7. `src/lib/decisions/list.ts`
8. recent `supabase/migrations/*`

That path gives a much truer picture than the README/roadmap alone.
