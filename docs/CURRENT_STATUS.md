# Current Status

_Last updated: 2026-03-26_

## Executive summary

Mercy Signal is no longer just a blank Next.js starter. The repo now contains a working read-only operator surface for production decision data backed by Supabase views/RPCs, with substantial database logic already present.

The main app shape today is:

- **Framework:** Next.js App Router + TypeScript
- **Auth plumbing:** Supabase SSR client, middleware session refresh, placeholder login/bootstrap routes
- **Primary UI surfaces:**
  - `/decisions` — production decision list
  - `/decisions/[signal_id]` — signal drill-down + evidence timeline
  - `/logic` — decision logic changelog
  - `/logic/[logic_version_id]` — logic version detail + deploy history
  - `/monitoring` — snapshot health, regressions, churn
  - `/ops` — DB contract health checks
- **Database maturity:** many Supabase migrations already define decision semantics, snapshotting, regression/churn views, logic versioning, entitlements, and contract-health checks

## What is implemented now

### Application layer

- Root app layout and home page exist.
- `/decisions` reads from `v_production_decisions` via `src/lib/decisions/list.ts`.
- `/decisions/[signal_id]` prefers `v_production_decisions_explain`, falls back to `v_production_decisions`, and shows evidence from `v_signal_entries_enriched`.
- `/logic` and `/logic/[logic_version_id]` expose decision logic versions and deployment history.
- `/monitoring` reads snapshot health, regression, and churn views.
- `/ops` reads `v_ms_contract_health`.
- UI is intentionally **read-only / operator-facing** in many places and designed to degrade safely to demo data when RLS or missing DB objects block access.

### Auth/session layer

- Middleware refreshes Supabase auth cookies.
- Middleware currently protects `/dashboard` and `/decisions`.
- `/login` is a placeholder page explaining that ecosystem auth is not finished yet.
- There are dev/bootstrap auth routes, but auth UX is not production-finished.

### Database layer

The migration history suggests the DB is the most advanced part of the project. Important themes already present:

- production issue classification functions
- production decision views
- decision explanation fields and quality tuning
- suggested action code normalization/locking
- decision logic versions + activation
- deploy snapshots + idempotent snapshot RPC
- snapshot health/regression/churn/drilldown views
- entitlements/profile-related views
- contract health checks

## Current constraints / rough edges

- `README.md` is still mostly stock create-next-app boilerplate.
- `docs/` was empty before this pass.
- Middleware comments mention `/dashboard`, but the visible app focus is now broader (`/logic`, `/monitoring`, `/ops`).
- Placeholder/demo fallbacks are intentionally common because live data depends on Supabase auth/RLS and migrated DB objects.
- Worktree is **already dirty** with many in-progress code and migration changes unrelated to this doc task.

## Reality check

This project looks more like a **production-health decision console** than the generic “signals/tags/votes” app described in the older roadmap. The database and operator tooling have moved ahead of the written documentation.

## Near-term need

The highest-value need is documentation catch-up:

1. keep operator docs aligned with actual routes/views/RPCs
2. clarify what is authoritative in the DB contract
3. separate current reality from future roadmap items
