-- ============================================================================
-- File: supabase/migrations/20260117090900_ms_dspd_indexes.sql
-- Purpose:
--   Add helpful indexes for ms_deploy_snapshot_production_decisions
--   but only if the referenced columns exist (defensive).
-- ============================================================================

do $$
declare
  has_table boolean;
  has_deploy_snapshot_id boolean;
  has_signal_id boolean;
  has_logic_version_id boolean;
  has_created_at boolean;
begin
  select to_regclass('public.ms_deploy_snapshot_production_decisions') is not null
    into has_table;

  if not has_table then
    return;
  end if;

  select exists (
    select 1 from information_schema.columns
    where table_schema='public'
      and table_name='ms_deploy_snapshot_production_decisions'
      and column_name='deploy_snapshot_id'
  ) into has_deploy_snapshot_id;

  select exists (
    select 1 from information_schema.columns
    where table_schema='public'
      and table_name='ms_deploy_snapshot_production_decisions'
      and column_name='signal_id'
  ) into has_signal_id;

  select exists (
    select 1 from information_schema.columns
    where table_schema='public'
      and table_name='ms_deploy_snapshot_production_decisions'
      and column_name='logic_version_id'
  ) into has_logic_version_id;

  select exists (
    select 1 from information_schema.columns
    where table_schema='public'
      and table_name='ms_deploy_snapshot_production_decisions'
      and column_name='created_at'
  ) into has_created_at;

  -- fast "latest snapshot decisions" fetch
  if has_deploy_snapshot_id then
    execute 'create index if not exists ms_dspd_deploy_snapshot_id_idx
             on public.ms_deploy_snapshot_production_decisions (deploy_snapshot_id)';
  end if;

  -- common fetch patterns (only if columns exist)
  if has_signal_id then
    execute 'create index if not exists ms_dspd_signal_id_idx
             on public.ms_deploy_snapshot_production_decisions (signal_id)';
  end if;

  if has_logic_version_id then
    execute 'create index if not exists ms_dspd_logic_version_id_idx
             on public.ms_deploy_snapshot_production_decisions (logic_version_id)';
  end if;

  if has_created_at then
    execute 'create index if not exists ms_dspd_created_at_idx
             on public.ms_deploy_snapshot_production_decisions (created_at desc)';
  end if;

  -- composite (if both exist)
  if has_deploy_snapshot_id and has_signal_id then
    execute 'create index if not exists ms_dspd_snapshot_signal_idx
             on public.ms_deploy_snapshot_production_decisions (deploy_snapshot_id, signal_id)';
  end if;
end $$;
