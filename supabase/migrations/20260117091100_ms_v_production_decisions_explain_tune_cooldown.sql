-- ============================================================================
-- Migration: ms_v_production_decisions_explain_tune_cooldown
-- Purpose:
--   - Tune decision quality by applying a cooldown rule:
--       investigate → watch
--     when there are no recent issues and the trend is improving.
--   - Preserve existing severity, confidence, and explainability logic.
-- ============================================================================

create or replace view public.v_production_decisions_explain as
with d as (
  select
    v.signal_id,
    v.prod_issues_24h,
    v.prod_issues_7d,
    v.last_prod_issue_at,
    v.minutes_since_last_prod_issue,
    v.severity_score_7d,
    v.production_status,
    v.suggested_action_code
  from public.v_production_decisions v
),
calc as (
  select
    d.signal_id,
    d.prod_issues_24h,
    d.prod_issues_7d,
    d.last_prod_issue_at,
    d.minutes_since_last_prod_issue,
    d.severity_score_7d,

    -- base (pre-tuning) outputs
    d.production_status::text as base_production_status,
    d.suggested_action_code::text as base_suggested_action_code,

    greatest(d.prod_issues_7d::numeric / 7.0, 0.25) as baseline_daily,

    case
      when d.prod_issues_7d = 0 then null::numeric
      else d.prod_issues_24h::numeric
           / greatest(d.prod_issues_7d::numeric / 7.0, 0.25)
    end as trend_ratio,

    case
      when d.prod_issues_7d = 0 and d.prod_issues_24h = 0 then 'stable'
      when d.prod_issues_7d > 0
       and (d.prod_issues_24h::numeric
            / greatest(d.prod_issues_7d::numeric / 7.0, 0.25)) >= 1.5
        then 'worsening'
      when d.prod_issues_7d > 0
       and (d.prod_issues_24h::numeric
            / greatest(d.prod_issues_7d::numeric / 7.0, 0.25)) <= 0.67
        then 'improving'
      else 'stable'
    end::ms_trend_label_domain as trend_24h_vs_7d,

    least(
      100,
      d.prod_issues_7d * 6
      + case d.production_status::text
          when 'incident' then 25
          when 'investigate' then 15
          when 'watch' then 5
          else 0
        end
    ) as confidence_score
  from d
),
tuned as (
  select
    c.*,

    -- cooldown rule:
    -- downgrade investigate → watch when quiet + improving
    case
      when c.base_production_status = 'investigate'
       and coalesce(c.prod_issues_24h, 0) = 0
       and coalesce(c.minutes_since_last_prod_issue, 1e18::numeric) > 1440
       and c.trend_24h_vs_7d = 'improving'
      then 'watch'
      else c.base_production_status
    end as production_status,

    case
      when c.base_production_status = 'investigate'
       and coalesce(c.prod_issues_24h, 0) = 0
       and coalesce(c.minutes_since_last_prod_issue, 1e18::numeric) > 1440
       and c.trend_24h_vs_7d = 'improving'
      then 'monitor'
      else c.base_suggested_action_code
    end as suggested_action_code
  from calc c
)
select
  signal_id,
  prod_issues_24h,
  prod_issues_7d,
  last_prod_issue_at,
  minutes_since_last_prod_issue,
  severity_score_7d,

  -- expose base_* for inspection/debug
  base_production_status,
  base_suggested_action_code,

  -- final tuned outputs
  production_status::ms_production_status_domain as production_status,
  suggested_action_code,
  public.ms_suggested_action_text(suggested_action_code) as suggested_action_text,

  trend_24h_vs_7d,

  case
    when confidence_score >= 70 then 'high'
    when confidence_score >= 35 then 'medium'
    else 'low'
  end::ms_confidence_label_domain as confidence,

  case
    when severity_score_7d >= 200 then 'High'
    when severity_score_7d >= 80 then 'Medium'
    when severity_score_7d > 0 then 'Low'
    else 'None'
  end::ms_severity_label_domain as severity_label,

  case
    when production_status = 'incident'
      then 'INCIDENT_RECENT_HIGH_SEVERITY'

    when base_production_status = 'investigate'
     and production_status = 'watch'
      then 'WATCH_RECENT_NOT_SPIKING'

    when production_status = 'investigate'
     and trend_ratio is not null
     and trend_ratio >= 1.5
     and prod_issues_24h >= 1
      then 'INVESTIGATE_WORSENING_VS_BASELINE'

    when production_status = 'investigate'
     and prod_issues_24h >= 2
      then 'INVESTIGATE_CLUSTER_24H'

    when production_status = 'investigate'
     and severity_score_7d >= 120
      then 'INVESTIGATE_SUSTAINED_SEVERITY_7D'

    when production_status = 'watch'
      then 'WATCH_RECENT_NOT_SPIKING'

    else 'OK_NO_RECENT_PROD_ISSUES'
  end::ms_status_reason_code_domain as status_reason_code
from tuned;
