-- ============================================================================
-- File: supabase/migrations/20260117_04_suggested_action_code_check.sql
-- Purpose:
--   Legacy hardening: only add check constraint if the target column exists.
--   Mercy Signal does NOT store suggested_action_code on public.signals.
--   Decision views emit suggested_action_code as a derived value.
-- ============================================================================

do $$
begin
  -- Only attempt if the column exists (some old environments had it)
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'signals'
      and column_name = 'suggested_action_code'
  ) then
    -- Add constraint only if not already present
    if not exists (
      select 1
      from pg_constraint
      where conname = 'signals_suggested_action_code_check'
    ) then
      execute $sql$
        alter table public.signals
          add constraint signals_suggested_action_code_check
          check (suggested_action_code in (
            'do_nothing',
            'monitor_closely',
            'investigate_now',
            'rollback_or_disable',
            'page_oncall'
          )) not valid
      $sql$;

      execute 'alter table public.signals validate constraint signals_suggested_action_code_check';
    end if;
  end if;
end $$;
