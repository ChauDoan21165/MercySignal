-- ============================================================================
-- File: supabase/migrations/20260118070000_ms_decision_quality_tuning_v1.sql
-- Version: 20260118-10-decision-quality-tuning-v1 (fixed: view column types)
-- Project: Mercy Signal
-- Purpose:
--   Decision-quality tuning (v1):
--     - Trend: rate-based with minimum-evidence gates (prevents low/noise)
--     - Confidence: volume + recency gates (honest when last issue is stale)
--     - Reason codes: deterministic recency/volume explanation scaffold
-- Notes:
--   - Does NOT change v_production_decisions base status in this migration.
--   - Rebuilds v_production_decisions_explain to consume v_production_decisions.
--   - IMPORTANT: preserve existing view column TYPES (domain enums) to avoid
--     "cannot change data type of view column" errors.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- Trend: compare 24h rate vs 7d baseline rate, with minimum-evidence gating
-- ----------------------------------------------------------------------------
create or replace function public.ms_calc_trend_24h_vs_7d(
  prod_issues_24h integer,
  prod_issues_7d integer
)
returns text
language sql
immutable
as $$
  select
    case
      when coalesce(prod_issues_7d, 0) < 3 then 'stable'
      when coalesce(prod_issues_24h, 0) = 0 then 'improving'
      else
        case
          when (prod_issues_24h::numeric) >= (prod_issues_7d::numeric / 7.0) * 1.5
               and prod_issues_24h >= 2
          then 'worsening'
          when (prod_issues_24h::numeric) <= (prod_issues_7d::numeric / 7.0) * 0.5
               and prod_issues_7d >= 5
          then 'improving'
          else 'stable'
        end
    end;
$$;

-- ----------------------------------------------------------------------------
-- Confidence: volume + recency. If last issue is stale, confidence drops.
-- ----------------------------------------------------------------------------
create or replace function public.ms_calc_confidence(
  prod_issues_24h integer,
  prod_issues_7d integer,
  minutes_since_last_prod_issue numeric
)
returns text
language sql
immutable
as $$
  select
    case
      when minutes_since_last_prod_issue is null then
        case
          when coalesce(prod_issues_7d, 0) >= 10 then 'medium'
          when coalesce(prod_issues_7d, 0) >= 3 then 'low'
          else 'low'
        end

      when minutes_since_last_prod_issue <= 120 then
        case
          when coalesce(prod_issues_24h, 0) >= 3 then 'high'
          when coalesce(prod_issues_7d, 0) >= 10 then 'high'
          when coalesce(prod_issues_7d, 0) >= 3 then 'medium'
          else 'low'
        end

      when minutes_since_last_prod_issue <= 1440 then
        case
          when coalesce(prod_issues_7d, 0) >= 10 then 'high'
          when coalesce(prod_issues_7d, 0) >= 3 then 'medium'
          when coalesce(prod_issues_24h, 0) >= 1 then 'medium'
          else 'low'
        end

      else
        case
          when coalesce(prod_issues_7d, 0) >= 10 then 'medium'
          when coalesce(prod_issues_7d, 0) >= 3 then 'low'
          else 'low'
        end
    end;
$$;

-- ----------------------------------------------------------------------------
-- Reason code scaffold (deterministic)
-- ----------------------------------------------------------------------------
create or replace function public.ms_calc_status_reason_code(
  production_status text,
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
      when coalesce(prod_issues_7d,0) = 0 then 'OK_NO_ISSUES_7D'
      when coalesce(prod_issues_24h,0) = 0
        and minutes_since_last_prod_issue is not null
        and minutes_since_last_prod_issue > 1440
        then 'STALE_NO_24H_ACTIVITY'

      when production_status = 'incident' then
        case
          when coalesce(prod_issues_24h,0) >= 3 then 'INCIDENT_SPIKE_24H'
          when coalesce(severity_score_7d,0) >= 200 then 'INCIDENT_HIGH_SEVERITY_7D'
          else 'INCIDENT_RULE'
        end

      when production_status = 'investigate' then
        case
          when coalesce(prod_issues_24h,0) >= 1 then 'INVESTIGATE_ACTIVITY_24H'
          when coalesce(severity_score_7d,0) >= 120 then 'INVESTIGATE_ELEVATED_7D'
          else 'INVESTIGATE_RULE'
        end

      when production_status = 'watch' then
        'WATCH_ELEVATED_7D'

      else
        'OK_RULE'
    end;
$$;

-- ----------------------------------------------------------------------------
-- Rebuild explain view (preserve domain column types!)
-- ----------------------------------------------------------------------------
create or replace view public.v_production_decisions_explain as
select
  b.signal_id,
  b.prod_issues_24h,
  b.prod_issues_7d,
  b.last_prod_issue_at,
  b.minutes_since_last_prod_issue,
  b.severity_score_7d,
  b.production_status,
  b.suggested_action_code,
  b.suggested_action_text,

  -- ✅ cast to existing domain types to avoid view type changes
  public.ms_calc_trend_24h_vs_7d(b.prod_issues_24h, b.prod_issues_7d)::public.ms_trend_label_domain as trend_24h_vs_7d,
  public.ms_calc_confidence(b.prod_issues_24h, b.prod_issues_7d, b.minutes_since_last_prod_issue)::public.ms_confidence_label_domain as confidence,

  case
    when b.severity_score_7d >= 200 then 'High'
    when b.severity_score_7d >= 80 then 'Medium'
    when b.severity_score_7d > 0 then 'Low'
    else 'None'
  end::public.ms_severity_label_domain as severity_label,

  public.ms_calc_status_reason_code(
    b.production_status::text,
    b.prod_issues_24h,
    b.prod_issues_7d,
    b.minutes_since_last_prod_issue,
    b.severity_score_7d
  )::public.ms_status_reason_code_domain as status_reason_code

from public.v_production_decisions b;

commit;
