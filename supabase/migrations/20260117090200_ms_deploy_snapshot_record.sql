-- ============================================================================
-- Migration: 20260117_02_ms_deploy_snapshot_record
-- Purpose:
--   - Provide a single function that records a deploy snapshot for the current
--     active logic version.
--   - Works with unique(logic_version_id).
-- ============================================================================

begin;

create or replace function public.ms_record_deploy_snapshot(
  p_git_sha text,
  p_notes text default null
)
returns bigint
language plpgsql
security definer
as $$
declare
  v_logic_version_id text;
  v_id bigint;
begin
  select id into v_logic_version_id
  from public.ms_decision_logic_version
  where is_active = true
  limit 1;

  if v_logic_version_id is null then
    raise exception 'ms_record_deploy_snapshot: no active ms_decision_logic_version found';
  end if;

  insert into public.ms_deploy_snapshot (created_at, git_sha, notes, logic_version_id)
  values (now(), p_git_sha, p_notes, v_logic_version_id)
  on conflict (logic_version_id)
  do update set
    created_at = excluded.created_at,
    git_sha = excluded.git_sha,
    notes = excluded.notes
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.ms_record_deploy_snapshot(text, text) from public;
grant execute on function public.ms_record_deploy_snapshot(text, text) to postgres;

commit;
