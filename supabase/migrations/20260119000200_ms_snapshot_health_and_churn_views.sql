-- ============================================================================
-- Migration: 20260119_02_ms_snapshot_health_and_churn_views
-- Project: Mercy Signal
-- Purpose:
--   Monitoring views:
--     - Snapshot health (freshness + cadence)
--     - Decision churn over 24h and 7d
-- Notes:
--   - These views assume:
--       * public.ms_deploy_snapshot exists (created_at is the canonical timestamp)
--       * public.ms_decision_logic_version exists (is_active boolean)
--       * public.ms_decision_state_snapshot exists (from prior migration)
--   - IMPORTANT:
--       We do NOT reference inserted_at, because the table contract uses created_at.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- Helper: normalized snapshot timestamp (canonical: created_at)
-- ----------------------------------------------------------------------------
create or replace view public.v_ms_deploy_snapshot_normalized as
select
  s.*,
  s.created_at as snapshot_at
from public.ms_deploy_snapshot s;

-- ----------------------------------------------------------------------------
-- Snapshot health: latest snapshot, age, cadence
-- ----------------------------------------------------------------------------
create or replace view public.v_ms_snapshot_health as
with active as (
  select id as logic_version_id, description
  from public.ms_decision_logic_version
  where is_active = true
  order by id
  limit 1
),
latest as (
  select
    n.logic_version_id,
    n.snapshot_at,
    n.reason,
    n.git_sha
  from public.v_ms_deploy_snapshot_normalized n
  where n.snapshot_at is not null
  order by n.snapshot_at desc
  limit 1
),
counts_7d as (
  select
    count(*)::int as snapshots_7d
  from public.v_ms_deploy_snapshot_normalized n
  where n.snapshot_at >= now() - interval '7 days'
),
counts_24h as (
  select
    count(*)::int as snapshots_24h
  from public.v_ms_deploy_snapshot_normalized n
  where n.snapshot_at >= now() - interval '24 hours'
)
select
  a.logic_version_id as active_logic_version_id,
  a.description as active_description,

  l.logic_version_id as latest_snapshot_logic_version_id,
  l.snapshot_at as latest_snapshot_at,
  l.reason as latest_snapshot_reason,
  l.git_sha as latest_snapshot_git_sha,

  -- freshness
  case
    when l.snapshot_at is null then null
    else floor(extract(epoch from (now() - l.snapshot_at)) / 60)::int
  end as minutes_since_latest_snapshot,

  -- cadence
  c7.snapshots_7d,
  c24.snapshots_24h,

  -- drift
  case
    when a.logic_version_id is null then null
    when l.logic_version_id is null then null
    else (a.logic_version_id = l.logic_version_id)
  end as is_synced,

  -- flags (deterministic thresholds)
  (l.snapshot_at is null) as missing_snapshot,

  case
    when l.snapshot_at is null then false
    else (now() - l.snapshot_at) > interval '24 hours'
  end as is_stale_24h
from active a
left join latest l on true
cross join counts_7d c7
cross join counts_24h c24;

-- ----------------------------------------------------------------------------
-- Decision churn base: compute transitions per signal
-- ----------------------------------------------------------------------------
create or replace view public.v_ms_decision_transitions as
select
  d.signal_id,
  d.captured_at,
  d.deploy_snapshot_id,

  d.production_status as status_now,
  lag(d.production_status) over (
    partition by d.signal_id
    order by d.captured_at
  ) as status_prev,

  d.suggested_action_code as action_now,
  lag(d.suggested_action_code) over (
    partition by d.signal_id
    order by d.captured_at
  ) as action_prev,

  d.severity_score_7d as severity_now,
  lag(d.severity_score_7d) over (
    partition by d.signal_id
    order by d.captured_at
  ) as severity_prev
from public.ms_decision_state_snapshot d;

-- ----------------------------------------------------------------------------
-- Churn (24h): per-signal flip counts + last flip time
-- ----------------------------------------------------------------------------
create or replace view public.v_ms_decision_churn_24h as
with t as (
  select *
  from public.v_ms_decision_transitions
  where captured_at >= now() - interval '24 hours'
)
select
  signal_id,

  count(*) filter (where status_prev is not null and status_now <> status_prev)::int as status_flips_24h,
  count(*) filter (where action_prev is not null and action_now is distinct from action_prev)::int as action_flips_24h,

  max(captured_at) filter (where status_prev is not null and status_now <> status_prev) as last_status_flip_at,
  max(captured_at) filter (where action_prev is not null and action_now is distinct from action_prev) as last_action_flip_at,

  -- lightweight severity volatility (absolute delta sum)
  coalesce(sum(abs(severity_now - coalesce(severity_prev, severity_now)))::numeric, 0) as severity_volatility_24h
from t
group by signal_id;

-- ----------------------------------------------------------------------------
-- Churn (7d): same metrics over a longer window
-- ----------------------------------------------------------------------------
create or replace view public.v_ms_decision_churn_7d as
with t as (
  select *
  from public.v_ms_decision_transitions
  where captured_at >= now() - interval '7 days'
)
select
  signal_id,

  count(*) filter (where status_prev is not null and status_now <> status_prev)::int as status_flips_7d,
  count(*) filter (where action_prev is not null and action_now is distinct from action_prev)::int as action_flips_7d,

  max(captured_at) filter (where status_prev is not null and status_now <> status_prev) as last_status_flip_at,
  max(captured_at) filter (where action_prev is not null and action_now is distinct from action_prev) as last_action_flip_at,

  coalesce(sum(abs(severity_now - coalesce(severity_prev, severity_now)))::numeric, 0) as severity_volatility_7d
from t
group by signal_id;

commit;
