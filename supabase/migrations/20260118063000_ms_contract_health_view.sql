-- ============================================================================
-- File: supabase/migrations/20260118063000_ms_contract_health_view.sql
-- Version: 20260118-09-contract-health-view-fixed
-- Project: Mercy Signal
-- Purpose:
--   Create a lightweight read-only "contract health" view that surfaces
--   invariants and drift risks as rows you can query/monitor.
-- Notes:
--   - Read-only
--   - Defensive: uses to_regclass() so missing objects do not error
--   - No assumptions about optional columns beyond created_at
--   - One row per check:
--       check_key, status, details, checked_at
-- ============================================================================

create or replace view public.v_ms_contract_health as
with
-- ---------------------------------------------------------------------------
-- Existence flags (avoid hard failures when objects are missing)
-- ---------------------------------------------------------------------------
objs as (
  select
    to_regclass('public.ms_decision_logic_version') is not null as has_logic_table,
    to_regclass('public.ms_deploy_snapshot') is not null as has_snapshot_table,
    to_regclass('public.v_ms_active_logic_version') is not null as has_active_view,
    to_regclass('public.v_active_decision_logic_version') is not null as has_active_view_legacy
),

-- ---------------------------------------------------------------------------
-- Active logic id (try views first; fall back to table where is_active=true)
-- ---------------------------------------------------------------------------
active_logic as (
  select
    coalesce(
      (case when (select has_active_view from objs)
        then (select logic_version_id::text
              from public.v_ms_active_logic_version
              limit 1)
        else null end),

      (case when (select has_active_view_legacy from objs)
        then (select decision_version_id::text
              from public.v_active_decision_logic_version
              limit 1)
        else null end),

      (case when (select has_logic_table from objs)
        then (select id::text
              from public.ms_decision_logic_version
              where is_active = true
              order by created_at desc nulls last
              limit 1)
        else null end)
    ) as active_logic_id,

    coalesce(
      (case when (select has_active_view from objs) then 'v_ms_active_logic_version' end),
      (case when (select has_active_view_legacy from objs) then 'v_active_decision_logic_version' end),
      (case when (select has_logic_table from objs) then 'ms_decision_logic_version.is_active' end),
      'none'
    ) as active_source
),

-- Count active rows (exactly one invariant)
active_count as (
  select
    case
      when (select has_logic_table from objs) then
        (select count(*)::int
         from public.ms_decision_logic_version
         where is_active = true)
      else null
    end as active_rows
),

-- ---------------------------------------------------------------------------
-- Latest deploy snapshot (logic id + timestamp)
-- ---------------------------------------------------------------------------
latest_snapshot as (
  select
    case
      when (select has_snapshot_table from objs) then
        (select logic_version_id::text
         from public.ms_deploy_snapshot
         order by created_at desc nulls last
         limit 1)
      else null
    end as snapshot_logic_id,

    case
      when (select has_snapshot_table from objs) then
        (select created_at::text
         from public.ms_deploy_snapshot
         order by created_at desc nulls last
         limit 1)
      else null
    end as snapshot_created_at_text
),

-- ---------------------------------------------------------------------------
-- Orphan snapshot detection
-- ---------------------------------------------------------------------------
orphan_snapshots as (
  select
    case
      when (select has_snapshot_table from objs)
       and (select has_logic_table from objs)
      then (
        select count(*)::int
        from public.ms_deploy_snapshot s
        left join public.ms_decision_logic_version l
          on l.id = s.logic_version_id
        where l.id is null
      )
      else null
    end as orphan_count
)

-- ============================================================================
-- Final contract health rows
-- ============================================================================
select
  check_key,
  status,
  details,
  now() as checked_at
from (

  -- 1) Active logic exists
  select
    'active_logic_exists' as check_key,
    case when (select active_logic_id from active_logic) is not null
         then 'ok' else 'fail' end as status,
    jsonb_build_object(
      'active_logic_id', (select active_logic_id from active_logic),
      'source', (select active_source from active_logic)
    )::text as details

  union all

  -- 2) Exactly one active logic
  select
    'active_logic_exactly_one',
    case
      when (select active_rows from active_count) is null then 'skip'
      when (select active_rows from active_count) = 1 then 'ok'
      else 'fail'
    end,
    jsonb_build_object(
      'active_rows', (select active_rows from active_count)
    )::text

  union all

  -- 3) Latest snapshot exists
  select
    'latest_snapshot_exists',
    case
      when (select snapshot_logic_id from latest_snapshot) is not null then 'ok'
      else 'fail'
    end,
    jsonb_build_object(
      'snapshot_logic_id', (select snapshot_logic_id from latest_snapshot),
      'snapshot_created_at', (select snapshot_created_at_text from latest_snapshot)
    )::text

  union all

  -- 4) Drift detection
  select
    'logic_drift_active_vs_snapshot',
    case
      when (select active_logic_id from active_logic) is null then 'skip'
      when (select snapshot_logic_id from latest_snapshot) is null then 'fail'
      when (select active_logic_id from active_logic)
        = (select snapshot_logic_id from latest_snapshot)
      then 'ok'
      else 'fail'
    end,
    jsonb_build_object(
      'active_logic_id', (select active_logic_id from active_logic),
      'snapshot_logic_id', (select snapshot_logic_id from latest_snapshot),
      'snapshot_created_at', (select snapshot_created_at_text from latest_snapshot)
    )::text

  union all

  -- 5) Orphan snapshots
  select
    'snapshot_orphans',
    case
      when (select orphan_count from orphan_snapshots) is null then 'skip'
      when (select orphan_count from orphan_snapshots) = 0 then 'ok'
      else 'fail'
    end,
    jsonb_build_object(
      'orphan_count', (select orphan_count from orphan_snapshots)
    )::text

) checks;
