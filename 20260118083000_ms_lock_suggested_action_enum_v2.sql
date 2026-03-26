-- ============================================================================
-- File: supabase/migrations/20260118083000_ms_lock_suggested_action_enum_v2.sql
-- Version: 20260118-xx-lock-suggested-action-enum-v2 (fixed: no view type change)
-- Project: Mercy Signal
-- Purpose:
--   Make "noop" impossible at the decision output source WITHOUT changing
--   existing view column types (Postgres forbids type changes via OR REPLACE VIEW).
-- Notes:
--   - Does NOT create/require a new v2 domain for the view.
--   - Keeps v_production_decisions.suggested_action_code as
--     ms_suggested_action_code_domain (existing) but ensures it never emits noop.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1) Ensure the canonical enum exists (already created earlier in your project)
--    We do NOT attempt to drop or rewrite existing enums here.
-- ----------------------------------------------------------------------------
-- (no-op by design)

-- ----------------------------------------------------------------------------
-- 2) Update v_production_decisions to emit ONLY canonical codes
--    while preserving the EXISTING column type:
--      suggested_action_code :: ms_suggested_action_code_domain
-- ----------------------------------------------------------------------------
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
    count(*) filter (where p.is_production_issue and p.created_at >= (now() - '24:00:00'::interval))::integer as prod_issues_24h,
    count(*) filter (where p.is_production_issue and p.created_at >= (now() - '7 days'::interval))::integer as prod_issues_7d,
    max(p.created_at) filter (where p.is_production_issue) as last_prod_issue_at,
    coalesce(
      sum(p.production_issue_score::numeric * p.recency_weight)
        filter (where p.is_production_issue and p.created_at >= (now() - '7 days'::interval)),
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
),
final as (
  select
    s.*,
    (
      case s.production_status
        when 'incident' then 'page_oncall'
        when 'investigate' then 'investigate_now'
        when 'watch' then 'monitor'
        else 'no_action'
      end
    )::public.ms_suggested_action_code_domain as suggested_action_code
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
  public.ms_suggested_action_text(suggested_action_code::text) as suggested_action_text
from final;

commit;
