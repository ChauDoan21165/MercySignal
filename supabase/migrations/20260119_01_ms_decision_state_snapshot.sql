-- ============================================================================
-- Migration: 20260119_01_ms_decision_state_snapshot
-- Project: Mercy Signal
-- Purpose:
--   Persist decision outputs over time (time-series) so we can compute churn.
-- Notes:
--   - This is NOT the deploy snapshot table; this is decision-state history
--     captured at snapshot-time or on demand.
--   - Keep rows minimal but sufficient for churn + monitoring.
-- ============================================================================

begin;

create table if not exists public.ms_decision_state_snapshot (
  id bigserial primary key,

  -- Link to the deploy snapshot that triggered capture (nullable if you ever do ad-hoc captures)
  deploy_snapshot_id bigint null,

  captured_at timestamptz not null default now(),

  -- Decision identity
  signal_id uuid not null,

  -- Key decision outputs (stable + useful for churn)
  production_status text not null,
  severity_score_7d numeric not null default 0,
  prod_issues_24h integer not null default 0,
  prod_issues_7d integer not null default 0,
  minutes_since_last_prod_issue integer null,

  suggested_action_code text null,

  -- Optional explainability outputs (nullable if base view)
  trend_24h_vs_7d text null,
  confidence text null,
  severity_label text null,
  status_reason_code text null,

  constraint ms_decision_state_snapshot_status_chk
    check (production_status in ('incident','investigate','watch','ok')),

  constraint ms_decision_state_snapshot_confidence_chk
    check (confidence is null or confidence in ('high','medium','low')),

  constraint ms_decision_state_snapshot_trend_chk
    check (trend_24h_vs_7d is null or trend_24h_vs_7d in ('worsening','stable','improving'))
);

-- Helpful indexes
create index if not exists ms_dss_signal_captured_idx
  on public.ms_decision_state_snapshot (signal_id, captured_at desc);

create index if not exists ms_dss_captured_idx
  on public.ms_decision_state_snapshot (captured_at desc);

create index if not exists ms_dss_deploy_snapshot_idx
  on public.ms_decision_state_snapshot (deploy_snapshot_id, captured_at desc);

commit;
