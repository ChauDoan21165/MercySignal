begin;

-- fast "latest snapshot decisions" fetch
create index if not exists ms_dspd_deploy_snapshot_id_idx
on public.ms_deploy_snapshot_production_decisions (deploy_snapshot_id);

-- if you sort/filter by status/severity a lot:
create index if not exists ms_dspd_snapshot_status_severity_idx
on public.ms_deploy_snapshot_production_decisions (deploy_snapshot_id, production_status, severity_score_7d desc);

commit;
