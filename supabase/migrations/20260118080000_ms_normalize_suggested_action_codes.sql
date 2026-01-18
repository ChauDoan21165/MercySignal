-- ============================================================================
-- File: supabase/migrations/20260118080000_ms_normalize_suggested_action_codes.sql
-- Version: 20260118-13-normalize-suggested-action-codes-fixed
-- Project: Mercy Signal
-- Purpose:
--   Normalize suggested_action_code values emitted by public.v_production_decisions.
--   Canonical codes:
--     - page_oncall
--     - investigate_now
--     - monitor
--     - no_action
-- Notes:
--   - Keeps the view’s scoring + status logic identical.
--   - Only replaces the production_status -> action code mapping.
--   - Ensures ms_suggested_action_text() is called with canonical codes.
--   - IMPORTANT: This assumes ms_suggested_action_code_domain accepts the
--     canonical values. If it still includes legacy values (noop/investigate),
--     we will lock it later with a v2 enum/domain migration.
-- ============================================================================

begin;

create or replace view public.v_production_decisions as
with prod as (
  select
    e.signal_id,
    e.created_at,
    e.is_production_issue,
    e.production_issue_score,
    case
      when e.created_at >= (now() - '24:00:00'::interval) then 1.0
      when e.created_at >= (now() - '3 days'::interval) then 0.7
      when e.created_at >= (now() - '7 days'::interval) then 0.4
      else 0.1
    end as recency_weight
  from public.v_signal_entries_enriched e
),
agg as (
  select
    p.signal_id,
    count(*) filter (
      where p.is_production_issue
        and p.created_at >= (now() - '24:00:00'::interval)
    )::integer as prod_issues_24h,
    count(*) filter (
      where p.is_production_issue
        and p.created_at >= (now() - '7 days'::interval)
    )::integer as prod_issues_7d,
    max(p.created_at) filter (where p.is_production_issue) as last_prod_issue_at,
    coalesce(
      sum(p.production_issue_score::numeric * p.recency_weight)
        filter (
          where p.is_production_issue
            and p.created_at >= (now() - '7 days'::interval)
        ),
      0::numeric
    )::integer as severity_score_7d
  from prod p
  group by p.signal_id
),
base as (
  select
    a.signal_id,
    a.prod_issues_24h,
    a.prod_issues_7d,
    a.last_prod_issue_at,
    case
      when a.last_prod_issue_at is null then null::numeric
      else extract(epoch from now() - a.last_prod_issue_at) / 60.0
    end as minutes_since_last_prod_issue,
    a.severity_score_7d
  from agg a
),
scored as (
  select
    b.signal_id,
    b.prod_issues_24h,
    b.prod_issues_7d,
    b.last_prod_issue_at,
    b.minutes_since_last_prod_issue,
    b.severity_score_7d,
    public.ms_production_status(
      b.prod_issues_24h,
      b.prod_issues_7d,
      b.minutes_since_last_prod_issue,
      b.severity_score_7d
    )::public.ms_production_status_domain as production_status
  from base b
)
select
  s.signal_id,
  s.prod_issues_24h,
  s.prod_issues_7d,
  s.last_prod_issue_at,
  s.minutes_since_last_prod_issue,
  s.severity_score_7d,
  s.production_status,

  -- ✅ Normalized action codes (NO investigate/noop)
  (
    case s.production_status
      when 'incident' then 'page_oncall'
      when 'investigate' then 'investigate_now'
      when 'watch' then 'monitor'
      else 'no_action'
    end
  )::public.ms_suggested_action_code_domain as suggested_action_code,

  public.ms_suggested_action_text(
    case s.production_status
      when 'incident' then 'page_oncall'
      when 'investigate' then 'investigate_now'
      when 'watch' then 'monitor'
      else 'no_action'
    end
  ) as suggested_action_text
from scored s;

commit;
