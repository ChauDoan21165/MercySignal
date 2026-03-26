-- Purpose:
--   Allow multiple deploy snapshots over time (time-series), even for the same logic_version_id.
--   This enables monitoring/audit (freshness, drift windows, cadence).

begin;

-- 1) Drop the "one snapshot per logic_version_id" uniqueness if it exists.
do $$
declare
  c_name text;
begin
  select c.conname into c_name
  from pg_constraint c
  join pg_class t on t.oid = c.conrelid
  join pg_namespace n on n.oid = t.relnamespace
  where n.nspname = 'public'
    and t.relname = 'ms_deploy_snapshot'
    and c.contype = 'u'
    and pg_get_constraintdef(c.oid) like '%(logic_version_id)%'
  limit 1;

  if c_name is not null then
    execute format('alter table public.ms_deploy_snapshot drop constraint %I', c_name);
  end if;
end $$;

-- 2) Add an index for "latest snapshot by logic_version_id"
create index if not exists ms_deploy_snapshot_logic_version_created_at_idx
  on public.ms_deploy_snapshot (logic_version_id, created_at desc);

-- 3) (Optional but recommended) index for overall latest snapshots
create index if not exists ms_deploy_snapshot_created_at_desc_idx
  on public.ms_deploy_snapshot (created_at desc);

commit;
