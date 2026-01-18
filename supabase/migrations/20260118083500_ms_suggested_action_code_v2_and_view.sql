-- ============================================================================
-- File: supabase/migrations/20260118083500_ms_suggested_action_code_v2_and_view.sql
-- Version: 20260118-15-suggested-action-v2-and-view
-- Project: Mercy Signal
-- Purpose:
--   Lock suggested_action codes so legacy values like "noop" are impossible forever.
--   - Create V2 enum WITHOUT noop
--   - Create V2 domain
--   - Rebuild v_production_decisions to emit ONLY canonical values
-- Notes:
--   - Postgres enums cannot remove values, so we introduce a new type.
--   - BUT: Postgres cannot change an existing view column's type via
--     CREATE OR REPLACE VIEW. So we MUST keep the existing column type
--     (ms_suggested_action_code_domain) while ensuring the *values* are canonical.
--   - Result: v_production_decisions can never output "noop" (or "investigate").
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1) Create V2 enum + domain (no noop, no investigate)
--    (We keep these for future table columns / future v3 work, but we do NOT
--     use the v2 domain in v_production_decisions to avoid view type-change errors.)
-- ----------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_type where typname = 'ms_suggested_action_code_v2') then
    create type public.ms_suggested_action_code_v2 as enum (
      'page_oncall',
      'investigate_now',
      'monitor',
      'no_action'
    );
  end if;

  if not exists (select 1 from pg_type where typname = 'ms_suggested_action_code_domain_v2') then
    create domain public.ms_suggested_action_code_domain_v2
      as public.ms_suggested_action_code_v2;
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 2) Rebuild v_production_decisions
--    IMPORTANT: keep suggested_action_code column type stable:
--      ms_suggested_action_code_domain (existing)
--    but emit ONLY canonical values so "noop" becomes impossible at the source.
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
    -- ✅ canonical-only values (noop/investigate never emitted)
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
