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
  from v_production_decisions d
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
    case
      when b.severity_score_7d >= 160 then 'High'::text
      when b.severity_score_7d >= 56 then 'Medium'::text
      when b.severity_score_7d > 0 then 'Low'::text
      else 'None'::text
    end as severity_label,
    (b.prod_issues_7d <= 1) as low_evidence_volume
  from base b
),
final as (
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
    case
      when s.severity_label = 'High'::text and s.prod_issues_24h >= 1 then 'investigate'::text
      when s.severity_label = 'Medium'::text and s.prod_issues_24h >= 1 then 'investigate'::text
      when s.prod_issues_7d >= 1 then 'watch'::text
      else 'ok'::text
    end::ms_production_status_domain as production_status,
    case
      when s.severity_label = 'High'::text and s.prod_issues_24h = 0 and s.prod_issues_7d > 0
        then 'High severity, but no 24h spike — staying at watch.'::text
      when s.low_evidence_volume
        then 'Low evidence volume: forced downgrade to watch.'::text
      else null::text
    end as decision_quality_note,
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
    end as action_hint
  from scored s
)
select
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
  action_hint
from final;
