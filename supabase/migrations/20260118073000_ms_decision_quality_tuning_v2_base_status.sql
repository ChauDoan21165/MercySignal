-- ============================================================================
-- File: supabase/migrations/20260118073000_ms_decision_quality_tuning_v2_base_status.sql
-- Version: 20260118-11-decision-quality-tuning-v2-base-status
-- Project: Mercy Signal
-- Purpose:
--   Decision-quality tuning (v2):
--     - Fix base production_status classification to be RECENCY-GATED.
--     - Prevent "incident/investigate" when there is no 24h activity and last
--       prod issue is stale (e.g., ~48h+ like your sample).
-- Notes:
--   - v_production_decisions computes minutes_since_last_prod_issue upstream
--     and passes it into ms_production_status(...). This function must be
--     deterministic and safe.
--   - We keep the same function signature used by v_production_decisions:
--       ms_production_status(prod_issues_24h int, prod_issues_7d int,
--                            minutes_since_last_prod_issue numeric,
--                            severity_score_7d numeric)
--   - We do NOT change view shape/columns; only the classification logic.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- Base classifier: RECENCY-GATED status
--
-- Core intent:
--   - "incident" requires recent evidence (activity within 6h OR meaningful 24h spike)
--   - "investigate" requires some recent evidence (within 24h) OR moderate 24h activity
--   - "watch" covers elevated 7d volume even if last event is stale, but
--     should NOT trigger page-oncall actions
--   - "ok" when no 7d issues, or last issue older than 7d, or unknown
--
-- Thresholds (tuned for your observed data):
--   - Stale cutoff: > 1440 minutes (24h)
--   - Expired cutoff: > 10080 minutes (7d) => ok
--   - Spike gates:
--       incident: prod_issues_24h >= 3 AND minutes <= 360 (6h)
--       investigate: prod_issues_24h >= 1 AND minutes <= 1440 (24h)
--   - Severity gates (7d weighted score):
--       incident: severity_score_7d >= 200 AND minutes <= 360
--       investigate: severity_score_7d >= 120 AND minutes <= 1440
--   - Watch gates:
--       prod_issues_7d >= 3 AND minutes <= 10080
-- ----------------------------------------------------------------------------
create or replace function public.ms_production_status(
  prod_issues_24h integer,
  prod_issues_7d integer,
  minutes_since_last_prod_issue numeric,
  severity_score_7d numeric
)
returns text
language sql
immutable
as $$
  select
    case
      -- No evidence in 7d => OK
      when coalesce(prod_issues_7d, 0) = 0 then 'ok'

      -- Unknown recency => be conservative: watch if there is volume, else ok
      when minutes_since_last_prod_issue is null then
        case
          when coalesce(prod_issues_7d, 0) >= 3 then 'watch'
          else 'ok'
        end

      -- If last issue is older than 7d => OK (expired)
      when minutes_since_last_prod_issue > 10080 then 'ok'

      -- INCIDENT: requires very recent evidence (<= 6h) + strong signal
      when minutes_since_last_prod_issue <= 360 and (
        coalesce(prod_issues_24h, 0) >= 3
        or coalesce(severity_score_7d, 0) >= 200
      ) then 'incident'

      -- INVESTIGATE: requires recent evidence (<= 24h) + moderate signal
      when minutes_since_last_prod_issue <= 1440 and (
        coalesce(prod_issues_24h, 0) >= 1
        or coalesce(severity_score_7d, 0) >= 120
      ) then 'investigate'

      -- WATCH: elevated 7d volume, regardless of 24h, but still within 7d window
      when coalesce(prod_issues_7d, 0) >= 3 then 'watch'

      else 'ok'
    end;
$$;

commit;
