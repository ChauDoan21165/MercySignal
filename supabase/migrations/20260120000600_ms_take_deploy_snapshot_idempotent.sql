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
  -- Find active logic version
  select lv.id
    into v_active_logic_id
  from public.ms_decision_logic_version lv
  where lv.is_active = true
  order by lv.id
  limit 1;

  if v_active_logic_id is null then
    raise exception 'No active logic version found (is_active=true)';
  end if;

  -- Latest snapshot for this logic version
  select s.*
    into v_existing
  from public.ms_deploy_snapshot s
  where s.logic_version_id = v_active_logic_id
  order by s.created_at desc, s.id desc
  limit 1;

  -- Cooldown guard
  if found
     and (v_now - v_existing.created_at)
         < make_interval(mins => greatest(p_cooldown_minutes, 0)) then
    return v_existing;
  end if;

  -- Insert or return existing (idempotent)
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
      select s.*
        into v_existing
      from public.ms_deploy_snapshot s
      where s.logic_version_id = v_active_logic_id
      order by s.created_at desc, s.id desc
      limit 1;

      return v_existing;
  end;
end;
$$;
