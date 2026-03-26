# Operator Charter

_Last updated: 2026-03-26_

Mercy Signal appears to be evolving into an **operator-facing decision console for production health**. This charter is a short statement of what the operator surfaces should optimize for.

## Primary goal

Help an operator answer:

- what needs attention now?
- why does it need attention?
- did the decision logic change?
- did a deployment/regression make things better or worse?
- can I trust what I’m seeing?

## Product principles

### 1) Explainability over mystery

A status without context is weak. Operator views should make it easy to inspect:

- source rows
- severity / confidence / trend
- suggested actions
- evidence timeline
- logic version context

### 2) Safe degradation over blank failure

If auth, RLS, or DB objects are missing, the UI should:

- fail soft
- explain what is missing
- avoid throwing raw implementation noise at the operator
- show demo/example states when that helps orientation

### 3) Database contract is part of the product

The authoritative behavior lives heavily in views, functions, and migrations. Changes to those contracts are product changes, not just backend plumbing.

### 4) Versioned decision logic builds trust

Operators need to know:

- which logic version is active
- which logic version produced the latest snapshot
- when versions were deployed
- whether a regression correlates with a logic change

### 5) Read-only first is acceptable

A strong read-only operator console is already valuable. Editing/triage controls should only be added when they improve safety and clarity.

## Non-goals for now

Based on the current repo shape, these do **not** appear to be the immediate center of gravity:

- rich collaboration features
- social/comment-heavy workflows
- broad multi-tenant admin UX
- generic CRUD for its own sake

Those may return later, but operator signal quality and decision trust are the sharper problems right now.

## Operational standard

A change is good if it improves at least one of these:

- trust in the data
- clarity of the decision reason
- visibility into logic/version drift
- ability to detect regressions quickly
- resilience when auth/RLS/configuration is imperfect
