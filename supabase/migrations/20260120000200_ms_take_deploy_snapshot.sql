-- Purpose:
--   Canonical RPC to take a deploy snapshot.
--   Allows multiple snapshots over time for the same logic_version_id.
--   Supports cooldown to prevent spam.
--   Returns the inserted snapshot row.

begin;

create or replace function public.ms_take_deploy_snapshot(
  p_logic_version_id text default null,
  p_git_sha text default null,
  p_reason text default 'ui',
  p_notes text default null,
  p_cooldown_minutes integer default 10
)
returns public.ms_deploy_snapshot
language plpgsql
security definer
set search_path = public
as $$
declare
  v_logic_version_id text;
  v_latest public.ms_deploy_snapshot;
  v_now timestamptz := now();
  v_cutoff timestamptz := v_now - make_interval(mins => greatest(coalesce(p_cooldown_minutes, 0), 0));
  v_row public.ms_deploy_snapshot;
begin
  -- Resolve logic_version_id: caller can pass it, otherwise use active one.
  if p_logic_version_id is not null and length(trim(p_logic_version_id)) > 0 then
    v_logic_version_id := trim(p_logic_version_id);
  else
    select id into v_logic_version_id
    from public.ms_decision_logic_version
    where is_active = true
    order by created_at desc
    limit 1;

    if v_logic_version_id is null then
      raise exception 'No active logic version found and p_logic_version_id was not provided.';
    end if;
  end if;

  -- Cooldown: if a snapshot exists within the cutoff window for this logic version, return it.
  select *
  into v_latest
  from public.ms_deploy_snapshot
  where logic_version_id = v_logic_version_id
    and created_at >= v_cutoff
  order by created_at desc
  limit 1;

  if v_latest.id is not null then
    return v_latest;
  end if;

  -- Insert a new snapshot
  insert into public.ms_deploy_snapshot (
    created_at,
    reason,
    git_sha,
    notes,
    logic_version_id
  )
  values (
    v_now,
    nullif(trim(coalesce(p_reason, 'ui')), ''),
    nullif(trim(coalesce(p_git_sha, '')), ''),
    nullif(trim(coalesce(p_notes, '')), ''),
    v_logic_version_id
  )
  returning * into v_row;

  return v_row;
end;
$$;

-- Lock it down: only allow authenticated usage (adjust role if you use service role from server)
revoke all on function public.ms_take_deploy_snapshot(text, text, text, text, integer) from public;
grant execute on function public.ms_take_deploy_snapshot(text, text, text, text, integer) to authenticated;

commit;
