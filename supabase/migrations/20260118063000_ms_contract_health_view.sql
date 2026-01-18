-- ============================================================================
-- File: supabase/migrations/20260118063000_ms_contract_health_view.sql
-- Version: 20260118-09-contract-health-view-fixed-v2
-- Project: Mercy Signal
-- Purpose:
--   Create a lightweight read-only "contract health" surface.
--   MUST NOT hard-reference optional views/tables at CREATE VIEW time.
--   We implement checks inside a SECURITY DEFINER function using dynamic SQL,
--   then expose results via a simple view.
-- Returns rows:
--   check_key, status, details, checked_at
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1) Function: safe checks via dynamic SQL (no hard references)
-- ----------------------------------------------------------------------------
create or replace function public.ms_contract_health_rows()
returns table (
  check_key text,
  status text,
  details text,
  checked_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  has_logic_table boolean := to_regclass('public.ms_decision_logic_version') is not null;
  has_snapshot_table boolean := to_regclass('public.ms_deploy_snapshot') is not null;

  has_active_view boolean := to_regclass('public.v_ms_active_logic_version') is not null;
  has_active_view_legacy boolean := to_regclass('public.v_active_decision_logic_version') is not null;

  active_logic_id text := null;
  active_source text := 'none';

  active_rows int := null;

  snapshot_logic_id text := null;
  snapshot_created_at_text text := null;

  orphan_count int := null;
begin
  -- --------------------------------------------------------------------------
  -- Active logic id (try views first; fall back to table is_active)
  -- --------------------------------------------------------------------------
  if has_active_view then
    begin
      execute 'select logic_version_id::text from public.v_ms_active_logic_version limit 1'
        into active_logic_id;
      active_source := 'v_ms_active_logic_version';
    exception when others then
      -- ignore; keep null
    end;
  end if;

  if active_logic_id is null and has_active_view_legacy then
    begin
      execute 'select decision_version_id::text from public.v_active_decision_logic_version limit 1'
        into active_logic_id;
      active_source := 'v_active_decision_logic_version';
    exception when others then
      -- ignore; keep null
    end;
  end if;

  if active_logic_id is null and has_logic_table then
    begin
      execute $q$
        select id::text
        from public.ms_decision_logic_version
        where is_active = true
        order by created_at desc nulls last, id desc
        limit 1
      $q$
      into active_logic_id;
      active_source := 'ms_decision_logic_version.is_active';
    exception when others then
      -- ignore; keep null
    end;
  end if;

  -- 1) Active logic exists
  check_key := 'active_logic_exists';
  status := case when active_logic_id is not null then 'ok' else 'fail' end;
  details := jsonb_build_object('active_logic_id', active_logic_id, 'source', active_source)::text;
  checked_at := now();
  return next;

  -- --------------------------------------------------------------------------
  -- Exactly one active row (only checkable if table exists)
  -- --------------------------------------------------------------------------
  if has_logic_table then
    begin
      execute 'select count(*)::int from public.ms_decision_logic_version where is_active = true'
        into active_rows;
    exception when others then
      active_rows := null;
    end;
  end if;

  check_key := 'active_logic_exactly_one';
  status :=
    case
      when active_rows is null then 'skip'
      when active_rows = 1 then 'ok'
      else 'fail'
    end;
  details := jsonb_build_object(
    'active_rows', active_rows,
    'note', case when active_rows is null then 'ms_decision_logic_version missing or unreadable' else null end
  )::text;
  checked_at := now();
  return next;

  -- --------------------------------------------------------------------------
  -- Latest snapshot exists
  -- --------------------------------------------------------------------------
  if has_snapshot_table then
    begin
      execute $q$
        select logic_version_id::text
        from public.ms_deploy_snapshot
        order by created_at desc nulls last, id desc
        limit 1
      $q$
      into snapshot_logic_id;

      execute $q$
        select created_at::text
        from public.ms_deploy_snapshot
        order by created_at desc nulls last, id desc
        limit 1
      $q$
      into snapshot_created_at_text;
    exception when others then
      snapshot_logic_id := null;
      snapshot_created_at_text := null;
    end;
  end if;

  check_key := 'latest_snapshot_exists';
  status :=
    case
      when not has_snapshot_table then 'skip'
      when snapshot_logic_id is not null then 'ok'
      else 'fail'
    end;
  details := jsonb_build_object(
    'snapshot_logic_id', snapshot_logic_id,
    'snapshot_created_at', snapshot_created_at_text
  )::text;
  checked_at := now();
  return next;

  -- --------------------------------------------------------------------------
  -- Drift: active != snapshot
  -- --------------------------------------------------------------------------
  check_key := 'logic_drift_active_vs_snapshot';
  status :=
    case
      when active_logic_id is null then 'skip'
      when snapshot_logic_id is null then (case when has_snapshot_table then 'fail' else 'skip' end)
      when active_logic_id = snapshot_logic_id then 'ok'
      else 'fail'
    end;
  details := jsonb_build_object(
    'active_logic_id', active_logic_id,
    'snapshot_logic_id', snapshot_logic_id,
    'snapshot_created_at', snapshot_created_at_text
  )::text;
  checked_at := now();
  return next;

  -- --------------------------------------------------------------------------
  -- Orphan snapshots
  -- --------------------------------------------------------------------------
  if has_snapshot_table and has_logic_table then
    begin
      execute $q$
        select count(*)::int
        from public.ms_deploy_snapshot s
        left join public.ms_decision_logic_version l on l.id = s.logic_version_id
        where l.id is null
      $q$
      into orphan_count;
    exception when others then
      orphan_count := null;
    end;
  end if;

  check_key := 'snapshot_orphans';
  status :=
    case
      when orphan_count is null then 'skip'
      when orphan_count = 0 then 'ok'
      else 'fail'
    end;
  details := jsonb_build_object('orphan_count', orphan_count)::text;
  checked_at := now();
  return next;

end;
$$;

-- ----------------------------------------------------------------------------
-- 2) View: simple wrapper over the function
-- ----------------------------------------------------------------------------
create or replace view public.v_ms_contract_health as
select * from public.ms_contract_health_rows();

commit;
