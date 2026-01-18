begin;

create unique index if not exists ms_dspd_unique_snapshot_signal
on public.ms_deploy_snapshot_production_decisions (deploy_snapshot_id, signal_id);

commit;
