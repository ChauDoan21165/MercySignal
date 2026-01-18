-- ============================================================================
-- File: supabase/migrations/20260118083000_ms_lock_suggested_action_enum_v2.sql
-- Status: DEPRECATED / NO-OP
-- Reason:
--   This migration attempted to change v_production_decisions column type via
--   OR REPLACE VIEW (not allowed). Replaced by a later migration that keeps the
--   existing type and only normalizes emitted values.
-- ============================================================================

begin;
-- intentionally empty
commit;
