# Mercy Signal

Mercy Signal is a **Next.js + Supabase operator console** for inspecting production decision data.

The current repo is centered on:

- production decision review
- decision explainability
- logic-version history
- deploy snapshot health
- regression / churn monitoring
- DB contract visibility for operators

This is **not** a stock create-next-app starter anymore, and it is not best understood through the older generic roadmap alone.

## Current product shape

Primary route families in the app:

- `/decisions` — production decision list
- `/decisions/[signal_id]` — decision detail + evidence timeline
- `/logic` — logic version changelog
- `/logic/[logic_version_id]` — logic version detail + deploy history
- `/monitoring` — snapshot health, regressions, churn
- `/monitoring/offenders` — monitoring drill-down
- `/monitoring/regressions` — latest regression view
- `/monitoring/snapshots` — snapshot-oriented view
- `/ops` — DB contract / operator health checks
- `/login` — placeholder auth page

## Stack

- Next.js App Router
- TypeScript
- Supabase SSR auth helpers
- Supabase views / RPCs as the main application contract

## Key implementation idea

A lot of Mercy Signal’s real behavior lives in the **database contract**, not in React components.

The UI reads from app-facing views such as:

- `v_production_decisions`
- `v_production_decisions_explain`
- `v_signal_entries_enriched`
- `v_ms_logic_version_changelog`
- `v_ms_snapshot_health`
- `v_ms_snapshot_regression_latest`
- `v_ms_decision_churn_24h`
- `v_ms_decision_churn_7d`
- `v_ms_contract_health`

There is also at least one guarded RPC-driven workflow around deploy snapshots:

- `ms_take_deploy_snapshot(...)`

That means migration history and DB views are part of the product surface, not just backend plumbing.

## Auth and Data Behavior

Mercy Signal is designed with a specific approach to authentication and data availability, especially during initial setup or in environments with incomplete configurations.

### Authentication Status

Auth plumbing exists, but **product auth is not finished**.

Current state:

- middleware refreshes Supabase auth cookies
- `/decisions` is protected by middleware
- `/login` is intentionally a placeholder page
- auth callback/bootstrap routes exist for transitional/dev flows

Important nuance:

- several live views depend on RLS and `auth.uid()`
- until a real auth path is fully wired, some pages may show fallback or demo states instead of live rows

### Failure-Soft Behavior

Mercy Signal is intentionally built to **degrade safely** when setup is incomplete.

Depending on environment and permissions, pages may:

- show demo/example cards
- display explanatory banners
- fall back when RLS blocks live rows
- remain inspectable even if some DB objects or auth flows are not ready

That behavior is deliberate for operator orientation.

## Required Environment Variables

Create `.env.local` with the public Supabase values used by the app:

```bash
NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
```

These are required by:

- middleware session refresh
- server-side Supabase clients
- auth callback / login plumbing

If env vars are missing, middleware fails open instead of crashing.

## Local development

### Requirements

- Node.js `>=20 <25`
- npm `11.x` or compatible

### Install

```bash
npm install
```


### Start the app

```bash
npm run dev
```

Then open:

- <http://localhost:3000>


## Validation

Available scripts:

```bash
npm run lint
npm run build
npm run start
```

Notes:

- `npm run lint` currently runs `eslint .`
- if generated output like `.next/` or `.vercel/output/` is present, lint noise may reflect generated artifacts unless ignore rules are tightened

## Where to look first

If you are trying to understand the repo quickly, start here:

1. `src/app/decisions/page.tsx`
2. `src/app/decisions/[signal_id]/page.tsx`
3. `src/app/logic/page.tsx`
4. `src/app/monitoring/page.tsx`
5. `src/app/ops/page.tsx`
6. `src/lib/decisions/list.ts`
7. `src/lib/snapshot/health.ts`
8. `supabase/migrations/`
9. `docs/CURRENT_STATUS.md`
10. `docs/DECISIONS.md`

## Documentation notes

The freshest repo-level docs are currently:

- `docs/CURRENT_STATUS.md`
- `docs/DECISIONS.md`
- `docs/NEXT_ACTIONS.md`
- `docs/OPERATOR_CHARTER.md`
- `docs/PROJECT_MEMORY.md`

Treat those as a better description of current reality than older boilerplate or broad aspirational roadmap text.
