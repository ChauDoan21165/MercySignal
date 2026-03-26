-- ============================================================================
-- RPC: ms_take_deploy_snapshot
-- Purpose:
--   Create a deploy snapshot for the currently-active decision logic version.
--   Idempotent behavior:
--     - If a snapshot exists within cooldown -> return it.
--     - If insertion conflicts due to unique(logic_version_id) -> return existing.
-- Notes:
--   - Assumes ms_deploy_snapshot has created_at (NOT inserted_at).
--   - Keeps return type stable: returns a single row of ms_deploy_snapshot.
-- ============================================================================

create or replace function public.ms_take_deploy_snapshot(
  p_cooldown_minutes integer default 10,
  p_reason text default 'ui',
  p_git_sha text default null,
  p_notes text default null
)
returns public.ms_deploy_snapshot
language plpgsql
security definer
set search_path = public
as $$
declare
  v_active_logic_id text;
  v_existing public.ms_deploy_snapshot%rowtype;
  v_now timestamptz := now();
begin
  -- Active logic version
  select lv.id
    into v_active_logic_id
  from public.ms_decision_logic_version lv
  where lv.is_active = true
  order by lv.id
  limit 1;

  if v_active_logic_id is null then
    raise exception 'No active logic version found in ms_decision_logic_version (is_active=true)';
  end if;

  -- Latest existing snapshot for this logic version (if any)
  select s.*
    into v_existing
  from public.ms_deploy_snapshot s
  where s.logic_version_id = v_active_logic_id
  order by s.created_at desc, s.id desc
  limit 1;

  -- Cooldown check
  if found and (v_now - v_existing.created_at) < make_interval(mins => greatest(p_cooldown_minutes, 0)) then
    return v_existing;
  end if;

  -- Try insert. If unique constraint blocks (one-per-logic), return existing instead.
  begin
    insert into public.ms_deploy_snapshot (
      created_at,
      reason,
      git_sha,
      notes,
      logic_version_id
    )
    values (
      v_now,
      p_reason,
      p_git_sha,
      p_notes,
      v_active_logic_id
    )
    returning * into v_existing;

    return v_existing;

  exception
    when unique_violation then
      -- Someone already has a snapshot for this logic_version_id (or raced us).
      select s.*
        into v_existing
      from public.ms_deploy_snapshot s
      where s.logic_version_id = v_active_logic_id
      order by s.created_at desc, s.id desc
      limit 1;

      if v_existing.id is null then
        raise; -- extremely unlikely: conflict but nothing found
      end if;

      return v_existing;
  end;

end;
$$;
