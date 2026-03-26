-- ============================================================================
-- Migration: 20260119_04_ms_decision_state_snapshot_dedup
-- Project: Mercy Signal
-- Purpose:
--   Prevent duplicate captures for the same deploy_snapshot_id + signal_id.
-- Notes:
--   - deploy_snapshot_id can be null for ad-hoc captures; we do NOT dedup those.
--   - This ensures ms_take_deploy_snapshot can't double-insert captures accidentally.
-- ============================================================================

begin;

-- Unique constraint only when deploy_snapshot_id is NOT NULL
create unique index if not exists ms_dss_unique_per_snapshot_signal
  on public.ms_decision_state_snapshot (deploy_snapshot_id, signal_id)
  where deploy_snapshot_id is not null;

commit;
