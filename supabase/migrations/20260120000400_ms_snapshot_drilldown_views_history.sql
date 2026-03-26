-- ============================================================================
-- Migration: 20260120_04_ms_snapshot_drilldown_views_history
-- Project: Mercy Signal
-- Purpose:
--   Make snapshot drilldown work for ANY deploy_snapshot_id (not just latest):
--     - v_ms_snapshot_pairs (snapshot -> previous snapshot)
--     - v_ms_snapshot_changed_signals_history (per snapshot pair, per signal)
--     - v_ms_snapshot_offenders_history (top offenders per snapshot)
--     - v_ms_snapshot_status_transition_counts_history (status matrix per snapshot)
-- Notes:
--   - Depends on:
--       * v_ms_snapshot_metrics (from 20260119_05_ms_snapshot_regression_views)
--       * ms_decision_state_snapshot (captured per snapshot)
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- Pair each snapshot with its previous snapshot (chronological)
-- ----------------------------------------------------------------------------
create or replace view public.v_ms_snapshot_pairs as
with ordered as (
  select
    m.deploy_snapshot_id,
    m.snapshot_at,
    row_number() over (order by m.snapshot_at asc, m.deploy_snapshot_id asc) as rn
  from public.v_ms_snapshot_metrics m
)
select
  cur.deploy_snapshot_id,
  prev.deploy_snapshot_id as prev_deploy_snapshot_id
from ordered cur
join ordered prev
  on prev.rn = cur.rn - 1;

-- ----------------------------------------------------------------------------
-- Changed signals (history): per snapshot vs its previous snapshot
-- ----------------------------------------------------------------------------
create or replace view public.v_ms_snapshot_changed_signals_history as
with now_state as (
  select
    p.deploy_snapshot_id,
    p.prev_deploy_snapshot_id,
    d.signal_id,
    d.production_status,
    d.suggested_action_code,
    d.severity_score_7d
  from public.v_ms_snapshot_pairs p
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
  from public.v_ms_snapshot_pairs p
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
    (n.severity_score_7d - pv.severity_score_7d)::numeric(12,2) as severity_delta
  from now_state n
  left join prev_state pv
    on pv.deploy_snapshot_id = n.deploy_snapshot_id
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
-- Status transition counts (history): per snapshot pair matrix
-- ----------------------------------------------------------------------------
create or replace view public.v_ms_snapshot_status_transition_counts_history as
select
  deploy_snapshot_id,
  prev_deploy_snapshot_id,
  coalesce(status_prev, 'none')::text as status_prev,
  coalesce(status_now, 'none')::text as status_now,
  count(*)::int as transitions
from public.v_ms_snapshot_changed_signals_history
group by deploy_snapshot_id, prev_deploy_snapshot_id, coalesce(status_prev, 'none'), coalesce(status_now, 'none');

-- ----------------------------------------------------------------------------
-- Offenders (history): filter negative movers per snapshot, sortable
-- ----------------------------------------------------------------------------
create or replace view public.v_ms_snapshot_offenders_history as
select *
from public.v_ms_snapshot_changed_signals_history
where
  coalesce(severity_delta, 0) > 0
  or status_changed
order by deploy_snapshot_id desc, change_score desc, signal_id asc;

commit;
