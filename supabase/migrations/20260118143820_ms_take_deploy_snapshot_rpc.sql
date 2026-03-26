-- ============================================================================
-- Migration: 20260118143820_ms_take_deploy_snapshot_rpc
-- Purpose:
--   - Provide SECURITY DEFINER RPC ms_take_deploy_snapshot() to insert safely.
--   - Block direct inserts via RLS (RPC only).
--   - Add idempotency (1 snapshot per logic_version per minute) + cooldown.
-- Notes:
--   - Fixes earlier issues:
--       * generated column must be IMMUTABLE -> use UTC timestamp without TZ
--       * pg_policies uses policyname/cmd (not polname/polcmd)
--       * cannot rename function parameters on CREATE OR REPLACE -> DROP then CREATE
-- ============================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1) Idempotency guard: 1 snapshot per minute per logic_version_id
--    Use an immutable generated column (UTC minute bucket).
-- ---------------------------------------------------------------------------
alter table public.ms_deploy_snapshot
  add column if not exists snapshot_minute_utc timestamp
  generated always as (date_trunc('minute', created_at at time zone 'UTC')) stored;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'ms_deploy_snapshot_logic_minute_uniq'
  ) then
    alter table public.ms_deploy_snapshot
      add constraint ms_deploy_snapshot_logic_minute_uniq
      unique (logic_version_id, snapshot_minute_utc);
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 2) RLS: block direct inserts (only allow via RPC)
--    - Enable RLS
--    - Drop any INSERT / ALL policies (defensive)
-- ---------------------------------------------------------------------------
alter table public.ms_deploy_snapshot enable row level security;

do $$
declare
  pol record;
begin
  for pol in
    select policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = 'ms_deploy_snapshot'
      and (cmd = 'INSERT' or cmd = 'ALL')
  loop
    execute format('drop policy if exists %I on public.ms_deploy_snapshot', pol.policyname);
  end loop;
end $$;

-- Optional: allow authenticated reads (harmless operational metadata).
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'ms_deploy_snapshot'
      and policyname = 'ms_deploy_snapshot_select_authenticated'
  ) then
    create policy ms_deploy_snapshot_select_authenticated
      on public.ms_deploy_snapshot
      for select
      to authenticated
      using (auth.uid() is not null);
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 3) RPC: ms_take_deploy_snapshot()
--    IMPORTANT: drop first to avoid "cannot change name of input parameter"
-- ---------------------------------------------------------------------------

-- Drop any prior variants we may have created historically (defensive).
-- (If a signature doesn't exist, IF EXISTS makes it a no-op.)
drop function if exists public.ms_take_deploy_snapshot(integer, text);
drop function if exists public.ms_take_deploy_snapshot(integer);
drop function if exists public.ms_take_deploy_snapshot(text);
drop function if exists public.ms_take_deploy_snapshot();

create function public.ms_take_deploy_snapshot(
  cooldown_minutes integer default 10,
  reason_in text default 'manual'
)
returns table (
  ok boolean,
  message text,
  logic_version_id text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_logic_id text;
  v_last timestamptz;
  v_created timestamptz;
  v_cooldown interval := make_interval(mins => greatest(cooldown_minutes, 0));
begin
  -- Must be authenticated (Supabase JWT present)
  if auth.uid() is null then
    return query
      select false, 'unauthorized (auth required)', null::text, null::timestamptz;
    return;
  end if;

  -- Active logic version (authoritative)
  select id
    into v_logic_id
  from public.ms_decision_logic_version
  where is_active = true
  order by created_at desc
  limit 1;

  if v_logic_id is null then
    return query
      select false, 'no active logic_version_id found', null::text, null::timestamptz;
    return;
  end if;

  -- Cooldown check
  select max(created_at)
    into v_last
  from public.ms_deploy_snapshot
  where logic_version_id = v_logic_id;

  if v_last is not null and v_cooldown > interval '0 minutes' and (now() - v_last) < v_cooldown then
    return query
      select
        false,
        format(
          'cooldown: last snapshot %s seconds ago (min %s minutes)',
          extract(epoch from (now() - v_last))::int,
          cooldown_minutes
        ),
        v_logic_id,
        v_last;
    return;
  end if;

  -- Try insert
  begin
    insert into public.ms_deploy_snapshot (logic_version_id, reason, git_sha, notes)
    values (v_logic_id, reason_in, null, 'via ms_take_deploy_snapshot()')
    returning created_at into v_created;

    return query
      select true, 'snapshot created', v_logic_id, v_created;
    return;

  exception
    when unique_violation then
      -- Idempotent: snapshot already exists for this minute.
      select max(created_at)
        into v_created
      from public.ms_deploy_snapshot
      where logic_version_id = v_logic_id;

      return query
        select true, 'snapshot already exists (idempotent)', v_logic_id, v_created;
      return;
  end;

end $$;

grant execute on function public.ms_take_deploy_snapshot(integer, text) to authenticated;

commit;
