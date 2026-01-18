-- ============================================================================
-- Migration: 20260117_01_ms_logic_activation
-- Purpose:
--   - Enforce exactly one active logic version (at most one active, and provide
--     a function to switch atomically).
-- ============================================================================

begin;

-- 1) At most one active row (partial unique index)
create unique index if not exists ms_decision_logic_version_one_active
on public.ms_decision_logic_version ((is_active))
where is_active = true;

-- 2) Atomically set active version (and guarantee one active after call)
create or replace function public.ms_set_active_logic_version(p_logic_version_id text)
returns void
language plpgsql
security definer
as $$
begin
  -- Turn off all
  update public.ms_decision_logic_version
  set is_active = false
  where is_active = true;

  -- Turn on target
  update public.ms_decision_logic_version
  set is_active = true
  where id = p_logic_version_id;

  if not found then
    raise exception 'ms_set_active_logic_version: logic_version_id % not found', p_logic_version_id;
  end if;
end;
$$;

revoke all on function public.ms_set_active_logic_version(text) from public;
grant execute on function public.ms_set_active_logic_version(text) to postgres;

commit;
