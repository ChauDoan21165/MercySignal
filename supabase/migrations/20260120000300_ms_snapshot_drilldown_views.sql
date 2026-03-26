-- ============================================================================
-- Migration: 20260120_03_ms_snapshot_drilldown_views
-- Project: Mercy Signal
-- Purpose:
--   Drilldown views for snapshot diffs:
--     - v_ms_snapshot_regression_history (per snapshot vs prev)
--     - v_ms_snapshot_status_transition_counts (status matrix per snapshot pair)
--     - v_ms_snapshot_changed_signals (per-signal delta + score per snapshot pair)
--     - v_ms_snapshot_offenders_latest (top negative movers for latest pair)
-- Notes:
--   - Depends on:
--       * v_ms_snapshot_metrics (from 20260119_05...)
--       * v_ms_snapshot_regression_latest (from 20260119_05...)
--       * ms_decision_state_snapshot (captured per snapshot)
--   - Views are deterministic; ordering should be applied by callers.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- Regression history: one row per snapshot with its previous snapshot
-- (Produces snapshot pairs for ALL snapshots, not just latest.)
-- ----------------------------------------------------------------------------
create or replace view public.v_ms_snapshot_regression_history as
with ordered as (
  select
    m.*,
    row_number() over (order by m.snapshot_at asc, m.deploy_snapshot_id asc) as rn
  from public.v_ms_snapshot_metrics m
),
pairs as (
  select
    cur.*,
    prev.deploy_snapshot_id as prev_deploy_snapshot_id,
    prev.logic_version_id as prev_logic_version_id,
    prev.snapshot_at as prev_snapshot_at,

    prev.incident_count as prev_incident_count,
    prev.investigate_count as prev_investigate_count,
    prev.watch_count as prev_watch_count,
    prev.ok_count as prev_ok_count,

    prev.incident_rate as prev_incident_rate,
    prev.active_attention_rate as prev_active_attention_rate,

    prev.avg_severity_score_7d as prev_avg_severity_score_7d,
    prev.p90_severity_score_7d as prev_p90_severity_score_7d,

    prev.confidence_low_rate as prev_confidence_low_rate,
    prev.confidence_high_rate as prev_confidence_high_rate
  from ordered cur
  join ordered prev
    on prev.rn = cur.rn - 1
)
select
  deploy_snapshot_id,
  prev_deploy_snapshot_id,
  logic_version_id,
  snapshot_at,

  prev_logic_version_id,
  prev_snapshot_at,

  (incident_count - prev_incident_count)::int as delta_incident_count,
  (investigate_count - prev_investigate_count)::int as delta_investigate_count,
  (watch_count - prev_watch_count)::int as delta_watch_count,
  (ok_count - prev_ok_count)::int as delta_ok_count,

  (incident_rate - prev_incident_rate)::numeric(12,4) as delta_incident_rate,
  (active_attention_rate - prev_active_attention_rate)::numeric(12,4) as delta_active_attention_rate,

  (avg_severity_score_7d - prev_avg_severity_score_7d)::numeric(12,2) as delta_avg_severity_score_7d,
  (p90_severity_score_7d - prev_p90_severity_score_7d)::numeric(12,2) as delta_p90_severity_score_7d,

  case
    when confidence_low_rate is null or prev_confidence_low_rate is null then null
    else (confidence_low_rate - prev_confidence_low_rate)
  end as delta_confidence_low_rate,

  case
    when confidence_high_rate is null or prev_confidence_high_rate is null then null
    else (confidence_high_rate - prev_confidence_high_rate)
  end as delta_confidence_high_rate,

  (
    (incident_count - prev_incident_count) >= 2
    or (active_attention_rate - prev_active_attention_rate) >= 0.05
    or (p90_severity_score_7d - prev_p90_severity_score_7d) >= 50
  ) as regression_flag,

  (
    (incident_count - prev_incident_count) <= -2
    or (active_attention_rate - prev_active_attention_rate) <= -0.05
  ) as improvement_flag
from pairs;

-- ----------------------------------------------------------------------------
-- Changed signals: for EVERY snapshot pair (deploy_snapshot_id vs prev)
-- ----------------------------------------------------------------------------
create or replace view public.v_ms_snapshot_changed_signals as
with pairs as (
  select
    r.deploy_snapshot_id::int as deploy_snapshot_id,
    r.prev_deploy_snapshot_id::int as prev_deploy_snapshot_id
  from public.v_ms_snapshot_regression_history r
),
now_state as (
  select
    p.deploy_snapshot_id,
    p.prev_deploy_snapshot_id,
    d.signal_id,
    d.production_status,
    d.suggested_action_code,
    d.severity_score_7d
  from pairs p
  join public.ms_decision_state_snapshot d
    on d.deploy_snapshot_id = p.deploy_snapshot_id
),
prev_state as (
  select
    p.deploy_snapshot_id,
    p.prev_deploy_snapshot_id,
    d.signal_id,
    d.production_status,
    d.suggested_action_code,
    d.severity_score_7d
  from pairs p
  join public.ms_decision_state_snapshot d
    on d.deploy_snapshot_id = p.prev_deploy_snapshot_id
),
joined as (
  select
    n.deploy_snapshot_id,
    n.prev_deploy_snapshot_id,
    n.signal_id,

    pv.production_status as status_prev,
    n.production_status as status_now,
    (pv.production_status is distinct from n.production_status) as status_changed,

    pv.suggested_action_code as action_prev,
    n.suggested_action_code as action_now,
    (pv.suggested_action_code is distinct from n.suggested_action_code) as action_changed,

    pv.severity_score_7d as severity_prev,
    n.severity_score_7d as severity_now,

    (n.severity_score_7d - coalesce(pv.severity_score_7d, n.severity_score_7d))::numeric(12,2) as severity_delta
  from now_state n
  left join prev_state pv
    on pv.deploy_snapshot_id = n.deploy_snapshot_id
   and pv.prev_deploy_snapshot_id = n.prev_deploy_snapshot_id
   and pv.signal_id = n.signal_id
)
select
  deploy_snapshot_id,
  prev_deploy_snapshot_id,
  signal_id,

  status_prev,
  status_now,
  status_changed,

  action_prev,
  action_now,
  action_changed,

  severity_prev,
  severity_now,
  severity_delta,

  (
    (case when status_changed then 120 else 0 end)
    + (case when action_changed then 25 else 0 end)
    + least(200, abs(coalesce(severity_delta, 0)))::numeric
    + (case when coalesce(severity_delta, 0) > 0 then 30 else 0 end)
  )::numeric(12,2) as change_score
from joined;

-- ----------------------------------------------------------------------------
-- Status transition counts (matrix) per snapshot pair
-- ----------------------------------------------------------------------------
create or replace view public.v_ms_snapshot_status_transition_counts as
select
  deploy_snapshot_id,
  prev_deploy_snapshot_id,
  coalesce(status_prev, 'none')::text as status_prev,
  coalesce(status_now, 'none')::text as status_now,
  count(*)::int as transitions
from public.v_ms_snapshot_changed_signals
group by
  deploy_snapshot_id,
  prev_deploy_snapshot_id,
  coalesce(status_prev, 'none'),
  coalesce(status_now, 'none');

-- ----------------------------------------------------------------------------
-- Offenders (latest): biggest negative movers for the LATEST snapshot pair
-- (Ordering should be applied by callers; view exposes rows.)
-- ----------------------------------------------------------------------------
create or replace view public.v_ms_snapshot_offenders_latest as
with reg as (
  select *
  from public.v_ms_snapshot_regression_latest
  limit 1
)
select
  c.*
from public.v_ms_snapshot_changed_signals c
join reg
  on c.deploy_snapshot_id = reg.latest_deploy_snapshot_id::int
 and c.prev_deploy_snapshot_id = reg.prev_deploy_snapshot_id::int
where
  coalesce(c.severity_delta, 0) > 0
  or c.status_changed;

commit;
