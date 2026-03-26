# Decisions

_Last updated: 2026-03-26_

This file tracks **architectural/product decisions that are already visible in the repo**, not aspirational ideas.

## Confirmed decisions in the current codebase

### 1) The app is DB-driven and view-centric

The UI mostly reads from Supabase views instead of embedding business logic in React components.

Examples:

- `v_production_decisions`
- `v_production_decisions_explain`
- `v_signal_entries_enriched`
- `v_ms_logic_version_changelog`
- `v_ms_snapshot_health`
- `v_ms_snapshot_regression_latest`
- `v_ms_decision_churn_24h`
- `v_ms_decision_churn_7d`
- `v_ms_contract_health`

**Why it matters:** this means the database contract is a first-class product surface and must be documented/testable.

### 2) Decision logic versioning is a product feature, not just an implementation detail

The repo contains dedicated logic-version pages, activation/snapshot migrations, and helper code that compare active logic vs latest snapshot.

**Implication:** changes to decision semantics are expected and must be inspectable over time.

### 3) Deploy snapshots are the safety boundary for decision changes

The repo includes snapshot tables/views and a server action that calls `ms_take_deploy_snapshot` instead of inserting directly.

**Implication:** DB-side RPCs own cooldown/idempotency/safety, and the UI should stay thin.

### 4) Read-only operator pages should fail soft

Several routes intentionally show demo rows or explanatory banners when:

- RLS blocks access
- views are missing
- auth is incomplete
- no rows are visible

**Implication:** operator UX should remain inspectable even in partially configured environments.

### 5) Supabase auth plumbing exists, but full product auth is still deferred

The login page explicitly says ecosystem auth is not wired yet. Middleware/session refresh exists, but auth UX is still transitional.

**Implication:** docs should distinguish between "session plumbing exists" and "user auth is finished".

## Decisions that appear stale or superseded

### The old roadmap no longer matches the center of gravity

`ROADMAP.md` still frames the product around generic entities like:

- profiles
- roles
- signals/tags/votes
- comments
- org switching

Some of that may still matter, but the repo’s current center of gravity is clearly:

- production decisioning
- explainability
- snapshot/regression analysis
- operator health tooling

**Working assumption:** roadmap text should not be treated as the best source of truth for current implementation status.

## Guardrails for future work

When making changes, prefer these rules unless an explicit counter-decision is recorded:

1. **Keep business rules in DB contracts where practical.**
2. **Keep pages resilient under missing auth/RLS.**
3. **Use snapshot/version history for changes that affect operator trust.**
4. **Document contract changes alongside migrations.**
5. **Treat operator clarity as a feature, not garnish.**
