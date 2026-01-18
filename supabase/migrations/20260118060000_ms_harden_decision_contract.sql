-- ============================================================================
-- File: supabase/migrations/20260118060000_ms_harden_decision_contract.sql
-- Version: 20260118-07-harden-decision-contract-enum-safe
-- Project: Mercy Signal
-- Purpose:
--   Harden DB contract for decision outputs + deployment snapshot integrity.
--   - Canonical enums for status/action/trend/confidence/severity labels
--   - CHECK constraints added only when matching table+column exist
--   - FK from ms_deploy_snapshot.logic_version_id -> ms_decision_logic_version.id (if possible)
-- Notes:
--   - Idempotent / defensive: safe if some columns do not exist yet
--   - Uses NOT VALID + VALIDATE for FK to reduce locking
--   - IMPORTANT: Enums are append-only. Set ms_suggested_action_code values correctly now.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1) Canonical enums (safe to create even if not used yet)
-- ----------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_type where typname = 'ms_production_status') then
    create type ms_production_status as enum ('incident', 'investigate', 'watch', 'ok');
  end if;

  if not exists (select 1 from pg_type where typname = 'ms_confidence_label') then
    create type ms_confidence_label as enum ('high', 'medium', 'low');
  end if;

  if not exists (select 1 from pg_type where typname = 'ms_trend_label') then
    create type ms_trend_label as enum ('worsening', 'stable', 'improving');
  end if;

  if not exists (select 1 from pg_type where typname = 'ms_severity_label') then
    create type ms_severity_label as enum ('High', 'Medium', 'Low', 'None');
  end if;

  -- IMPORTANT:
  -- Keep this list aligned to ms_suggested_action_text(code) mapping.
  -- If you later add a new action code, you MUST:
  --   1) ALTER TYPE ms_suggested_action_code ADD VALUE '<new_code>';
  --   2) Update ms_suggested_action_text(code) mapping accordingly.
  if not exists (select 1 from pg_type where typname = 'ms_suggested_action_code') then
    create type ms_suggested_action_code as enum (
      'page_oncall',
      'investigate_now',
      'monitor',
      'no_action'
    );
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 2) CHECK constraints (only if table+column exist)
--    These constraints protect you if/when you store these fields on tables
--    (views cannot have constraints).
-- ----------------------------------------------------------------------------

-- suggested_action_code allowed values
do $$
declare
  t text;
  c text := 'suggested_action_code';
  constraint_name text;
begin
  -- Add to any table in 'public' schema that has suggested_action_code
  for t in
    select table_name
    from information_schema.columns
    where table_schema = 'public'
      and column_name = c
      and table_name in (
        -- allow-list: adjust as your schema evolves
        'signals',
        'signal_entries',
        'ms_decision_event',
        'ms_decision_output'
      )
  loop
    constraint_name := format('%s_%s_check_suggested_action_code', t, c);

    if not exists (
      select 1
      from pg_constraint
      where conname = constraint_name
    ) then
      execute format(
        'alter table public.%I add constraint %I check (%I is null or %I::text = any(enum_range(null::ms_suggested_action_code)::text[]))',
        t, constraint_name, c, c
      );
    end if;
  end loop;
end $$;

-- production_status allowed values
do $$
declare
  t text;
  c text := 'production_status';
  constraint_name text;
begin
  for t in
    select table_name
    from information_schema.columns
    where table_schema = 'public'
      and column_name = c
      and table_name in (
        'signals',
        'ms_decision_event',
        'ms_decision_output'
      )
  loop
    constraint_name := format('%s_%s_check_production_status', t, c);

    if not exists (
      select 1
      from pg_constraint
      where conname = constraint_name
    ) then
      execute format(
        'alter table public.%I add constraint %I check (%I is null or %I::text = any(enum_range(null::ms_production_status)::text[]))',
        t, constraint_name, c, c
      );
    end if;
  end loop;
end $$;

-- confidence allowed values
do $$
declare
  t text;
  c text := 'confidence';
  constraint_name text;
begin
  for t in
    select table_name
    from information_schema.columns
    where table_schema = 'public'
      and column_name = c
      and table_name in (
        'ms_decision_output',
        'ms_decision_event'
      )
  loop
    constraint_name := format('%s_%s_check_confidence', t, c);

    if not exists (
      select 1
      from pg_constraint
      where conname = constraint_name
    ) then
      execute format(
        'alter table public.%I add constraint %I check (%I is null or %I::text = any(enum_range(null::ms_confidence_label)::text[]))',
        t, constraint_name, c, c
      );
    end if;
  end loop;
end $$;

-- trend allowed values
do $$
declare
  t text;
  c text := 'trend_24h_vs_7d';
  constraint_name text;
begin
  for t in
    select table_name
    from information_schema.columns
    where table_schema = 'public'
      and column_name = c
      and table_name in (
        'ms_decision_output',
        'ms_decision_event'
      )
  loop
    constraint_name := format('%s_%s_check_trend', t, c);

    if not exists (
      select 1
      from pg_constraint
      where conname = constraint_name
    ) then
      execute format(
        'alter table public.%I add constraint %I check (%I is null or %I::text = any(enum_range(null::ms_trend_label)::text[]))',
        t, constraint_name, c, c
      );
    end if;
  end loop;
end $$;

-- ----------------------------------------------------------------------------
-- 3) Deploy snapshot integrity: FK to ms_decision_logic_version.id (if possible)
-- ----------------------------------------------------------------------------
do $$
declare
  has_snapshot boolean;
  has_logic boolean;
  has_fk boolean;
begin
  select exists (
    select 1
    from information_schema.tables
    where table_schema = 'public' and table_name = 'ms_deploy_snapshot'
  ) into has_snapshot;

  select exists (
    select 1
    from information_schema.tables
    where table_schema = 'public' and table_name = 'ms_decision_logic_version'
  ) into has_logic;

  if has_snapshot and has_logic then
    -- Ensure columns exist
    if exists (
      select 1
      from information_schema.columns
      where table_schema = 'public' and table_name = 'ms_deploy_snapshot' and column_name = 'logic_version_id'
    )
    and exists (
      select 1
      from information_schema.columns
      where table_schema = 'public' and table_name = 'ms_decision_logic_version' and column_name = 'id'
    ) then
      select exists (
        select 1
        from pg_constraint
        where conname = 'ms_deploy_snapshot_logic_version_id_fkey'
      ) into has_fk;

      if not has_fk then
        -- NOT VALID first to reduce locking; validate after
        execute 'alter table public.ms_deploy_snapshot
                 add constraint ms_deploy_snapshot_logic_version_id_fkey
                 foreign key (logic_version_id)
                 references public.ms_decision_logic_version(id)
                 on update restrict
                 on delete restrict
                 not valid';

        execute 'alter table public.ms_deploy_snapshot
                 validate constraint ms_deploy_snapshot_logic_version_id_fkey';
      end if;
    end if;
  end if;
end $$;

commit;
