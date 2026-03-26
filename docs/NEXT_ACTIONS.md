# Next Actions

_Last updated: 2026-03-26_

These are the safest high-value follow-ups based on the repo as it exists today.

## Priority 1 — documentation alignment

### 1) Replace the stock README

Current problem:

- `README.md` still describes a default create-next-app starter.

What to do:

- rewrite it around the actual product
- document the main routes
- document required env vars
- explain the Supabase dependency
- explain demo-data / RLS fallback behavior

Why this is high value:

- anyone opening the repo currently gets the wrong mental model immediately

### 2) Add a DB contract index

Current problem:

- the repo has many migrations and several critical views/RPCs, but no quick index of what the app expects to exist.

What to do:

- create a short contract doc listing the authoritative app-facing views/functions
- for each object, note which route depends on it

Suggested first cut:

- `v_production_decisions`
- `v_production_decisions_explain`
- `v_signal_entries_enriched`
- `v_ms_logic_version_changelog`
- `v_ms_snapshot_health`
- `v_ms_snapshot_regression_latest`
- `v_ms_decision_churn_24h`
- `v_ms_decision_churn_7d`
- `v_ms_contract_health`
- `ms_take_deploy_snapshot(...)`

## Priority 2 — auth and route clarity

### 3) Reconcile middleware protection with current route map

Current problem:

- middleware protects `/dashboard` and `/decisions`, but the app now also exposes `/logic`, `/monitoring`, and `/ops`.
- comments reference route behavior that may no longer reflect reality.

What to do:

- decide which routes should require auth
- make matcher/comments consistent with that decision
- avoid accidental public/private drift

### 4) Decide whether placeholder login still matches intent

Current problem:

- login page says ecosystem auth is pending
- codebase also includes magic-link action and auth callback plumbing

What to do:

- either commit to a dev-auth path and document it
- or strip the half-wired UI path and keep auth purely placeholder

## Priority 3 — validation and confidence

### 5) Add lightweight tests or smoke checks for DB-dependent helpers

Good candidates:

- `fetchDecisionList`
- `fetchSnapshotHealth`
- entitlement fallback behavior
- route-level demo fallback expectations when data is absent

Why:

- these helpers encode important failure-soft behavior

### 6) Add operator notes for snapshot workflow

Current problem:

- snapshotting is important, but the happy path is implicit in migrations and server actions

What to do:

- document when snapshots are created
- document what cooldown/idempotency guarantees exist
- explain how operators should interpret snapshot health and regression pages

## Lower-priority cleanup

- clean up stale roadmap language that no longer matches the product
- document the expected local dev setup for Supabase-backed pages
- review dirty worktree changes before mixing more feature work into this branch
