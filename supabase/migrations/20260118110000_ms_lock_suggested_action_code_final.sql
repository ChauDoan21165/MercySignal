-- ============================================================================
-- File: supabase/migrations/20260118110000_ms_lock_suggested_action_code_final.sql
-- Purpose:
--   Make "noop" impossible forever by locking the domain to canonical codes.
-- ============================================================================

begin;

alter domain public.ms_suggested_action_code_domain
  drop constraint if exists ms_suggested_action_code_domain_check;

alter domain public.ms_suggested_action_code_domain
  add constraint ms_suggested_action_code_domain_check
  check (
    value in (
      'page_oncall',
      'investigate_now',
      'monitor',
      'no_action'
    )
  );

commit;
