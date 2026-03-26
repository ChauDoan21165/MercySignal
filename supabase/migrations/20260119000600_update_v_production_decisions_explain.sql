-- ============================================================================
-- Migration: 20260119000600_update_v_production_decisions_explain
-- Project: Mercy Signal
-- Purpose:
--   Update v_production_decisions_explain while preserving existing column
--   order/types and appending new explain/monitoring columns at the end.
--
-- IMPORTANT:
--   - Do NOT change types of existing view columns (e.g., severity_label is text).
--   - Do NOT reorder existing columns.
--   - Append new columns ONLY at the end.
-- ============================================================================

begin;

create or replace view public.v_production_decisions_explain as
with base as (
  select
    d.signal_id,
    d.prod_issues_24h,
    d.prod_issues_7d,
    d.last_prod_issue_at,
    d.minutes_since_last_prod_issue,
    d.severity_score_7d,
    d.suggested_action_code,
    d.suggested_action_text
  from public.v_production_decisions d
),
scored as (
  select
    b.signal_id,
    b.prod_issues_24h,
    b.prod_issues_7d,
    b.last_prod_issue_at,
    b.minutes_since_last_prod_issue,
    b.severity_score_7d,
    b.suggested_action_code,
    b.suggested_action_text,

    -- EXISTING COLUMN (must remain text)
    case
      when b.severity_score_7d >= 160 then 'High'::text
      when b.severity_score_7d >= 56  then 'Medium'::text
      when b.severity_score_7d > 0    then 'Low'::text
      else 'None'::text
    end as severity_label,

    -- existing helper
    (b.prod_issues_7d <= 1) as low_evidence_volume,

    -- ----------------------------------------------------------------------
    -- NEW helpers (safe; used to compute appended columns)
    -- ----------------------------------------------------------------------
    (b.prod_issues_7d::numeric / 7.0) as baseline_daily,

    case
      when (b.prod_issues_7d::numeric / 7.0) > 0
        then (b.prod_issues_24h::numeric / (b.prod_issues_7d::numeric / 7.0))
      when b.prod_issues_24h > 0
        then 999::numeric
      else null::numeric
    end as trend_ratio,

    case
      when b.prod_issues_7d = 0 and b.prod_issues_24h = 0 then 'stable'::text
      when (b.prod_issues_7d::numeric / 7.0) = 0 and b.prod_issues_24h > 0 then 'worsening'::text
      when (b.prod_issues_7d::numeric / 7.0) > 0
        and (b.prod_issues_24h::numeric / (b.prod_issues_7d::numeric / 7.0)) >= 1.5 then 'worsening'::text
      when (b.prod_issues_7d::numeric / 7.0) > 0
        and (b.prod_issues_24h::numeric / (b.prod_issues_7d::numeric / 7.0)) <= 0.5 then 'improving'::text
      else 'stable'::text
    end as trend_24h_vs_7d,

    least(
      100,
      (b.prod_issues_7d * 12)
      + (b.prod_issues_24h * 20)
      + case
          when b.severity_score_7d >= 160 then 20
          when b.severity_score_7d >= 56  then 10
          else 0
        end
    )::int as confidence_score

  from base b
),

-- Step 1: compute existing columns + base_status_text (but don't reference it yet)
final0 as (
  select
    s.signal_id,
    s.prod_issues_24h,
    s.prod_issues_7d,
    s.last_prod_issue_at,
    s.minutes_since_last_prod_issue,
    s.severity_score_7d,
    s.suggested_action_code,
    s.suggested_action_text,
    s.severity_label,

    -- Base status as TEXT (reused later in the next CTE)
    case
      when s.severity_label = 'High'::text and s.prod_issues_24h >= 1 then 'investigate'::text
      when s.severity_label = 'Medium'::text and s.prod_issues_24h >= 1 then 'investigate'::text
      when s.prod_issues_7d >= 1 then 'watch'::text
      else 'ok'::text
    end as base_status_text,

    -- EXISTING COLUMN (domain) - unchanged output column name/type
    (
      case
        when s.severity_label = 'High'::text and s.prod_issues_24h >= 1 then 'investigate'::text
        when s.severity_label = 'Medium'::text and s.prod_issues_24h >= 1 then 'investigate'::text
        when s.prod_issues_7d >= 1 then 'watch'::text
        else 'ok'::text
      end
    )::ms_production_status_domain as production_status,

    -- EXISTING COLUMN - unchanged
    case
      when s.severity_label = 'High'::text and s.prod_issues_24h = 0 and s.prod_issues_7d > 0
        then 'High severity, but no 24h spike — staying at watch.'::text
      when s.low_evidence_volume
        then 'Low evidence volume: forced downgrade to watch.'::text
      else null::text
    end as decision_quality_note,

    -- EXISTING COLUMN - unchanged
    case
      when s.severity_label = 'High'::text and s.prod_issues_24h >= 1
        then 'Investigate now: high severity with fresh production impact.'::text
      when s.severity_label = 'High'::text
        then 'Monitor closely: high severity without recent spike.'::text
      when s.severity_label = 'Medium'::text
        then 'Review signal and monitor.'::text
      when s.severity_label = 'Low'::text
        then 'Monitor.'::text
      else
        'No recent production issues.'::text
    end as action_hint,

    -- carry new helper fields through for appended columns
    s.baseline_daily,
    s.trend_ratio,
    s.trend_24h_vs_7d,
    s.confidence_score,
    s.low_evidence_volume

  from scored s
),

-- Step 2: compute appended columns using base_status_text (now it's a real column)
final as (
  select
    f0.*,

    case
      when f0.confidence_score >= 70 then 'high'::text
      when f0.confidence_score >= 35 then 'medium'::text
      else 'low'::text
    end as confidence,

    case
      when f0.base_status_text = 'investigate'::text
        and f0.trend_ratio is not null
        and f0.trend_ratio >= 1.5
        and f0.prod_issues_24h >= 1
        then 'INVESTIGATE_WORSENING_VS_BASELINE'::text
      when f0.base_status_text = 'investigate'::text
        and f0.prod_issues_24h >= 2
        then 'INVESTIGATE_CLUSTER_24H'::text
      when f0.base_status_text = 'watch'::text
        then 'WATCH_RECENT_NOT_SPIKING'::text
      else 'OK_NO_RECENT_PROD_ISSUES'::text
    end as status_reason_code,

    -- extra quality flags (appended)
    f0.base_status_text as base_production_status,
    false as cooldown_applied,
    f0.low_evidence_volume as noise_filtered,
    (f0.confidence_score < 35) as low_confidence,

    case
      when f0.low_evidence_volume then 'LOW_EVIDENCE_VOLUME'::text
      when f0.confidence_score < 35 then 'LOW_CONFIDENCE'::text
      else null::text
    end as quality_reason_code,

    case
      when f0.low_evidence_volume then 'Low evidence volume (few events in 7d).'::text
      when f0.confidence_score < 35 then 'Low confidence score (insufficient supporting volume).'::text
      else null::text
    end as quality_reason_text

  from final0 f0
)

select
  -- --------------------------------------------------------------------------
  -- KEEP EXISTING COLUMN ORDER STABLE (do not reorder)
  -- --------------------------------------------------------------------------
  signal_id,
  prod_issues_24h,
  prod_issues_7d,
  last_prod_issue_at,
  minutes_since_last_prod_issue,
  severity_score_7d,
  production_status,
  suggested_action_code,
  suggested_action_text,
  severity_label,
  decision_quality_note,
  action_hint,

  -- NEW columns appended only
  baseline_daily,
  trend_ratio,
  trend_24h_vs_7d,
  confidence_score,
  confidence,
  status_reason_code,
  base_production_status,
  cooldown_applied,
  noise_filtered,
  low_confidence,
  quality_reason_code,
  quality_reason_text
from final;

commit;
