-- ============================================================================
-- File: supabase/migrations/20260117091100_ms_v_production_decisions_explain_tune_cooldown.sql
-- Status: DEPRECATED / NO-OP
-- Reason:
--   This migration attempted to change the column shape/order of
--   public.v_production_decisions_explain using CREATE OR REPLACE VIEW.
--
--   Postgres does not allow column renames/reorders via OR REPLACE
--   (it matches by column position), causing:
--     "cannot change name of view column ..."
--
--   The explain view is now defined by later migrations in the 20260118* series.
--   Keeping this as a no-op preserves migration history while preventing conflicts.
-- ============================================================================

begin;
-- intentionally empty
commit;
