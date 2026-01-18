-- ============================================================================
-- File: supabase/migrations/20260117090800_ms_dspd_unique_snapshot_signal.sql
-- Purpose:
--   Unique index for snapshot decision rows, but only if the expected columns exist.
--   Defensive because different environments may name the snapshot FK differently.
-- ============================================================================

do $$
declare
  has_table boolean;
  has_deploy_snapshot_id boolean;
  has_signal_id boolean;
begin
  select to_regclass('public.ms_deploy_snapshot_production_decisions') is not null
    into has_table;

  if not has_table then
    -- Nothing to do in environments without this table/view
    return;
  end if;

  select exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'ms_deploy_snapshot_production_decisions'
      and column_name = 'deploy_snapshot_id'
  ) into has_deploy_snapshot_id;

  select exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'ms_deploy_snapshot_production_decisions'
      and column_name = 'signal_id'
  ) into has_signal_id;

  if has_deploy_snapshot_id and has_signal_id then
    execute 'create unique index if not exists ms_dspd_unique_snapshot_signal
             on public.ms_deploy_snapshot_production_decisions (deploy_snapshot_id, signal_id)';
  end if;
end $$;
