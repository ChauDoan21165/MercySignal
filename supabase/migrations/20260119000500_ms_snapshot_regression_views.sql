-- ============================================================================
-- Migration: 20260119_05_ms_snapshot_regression_views
-- Project: Mercy Signal
-- Purpose:
--   Provide DB-driven regression detection by comparing decision metrics
--   between the latest deploy snapshot and the prior one.
--
-- Outputs:
--   - v_ms_snapshot_metrics: per-snapshot aggregate metrics
--   - v_ms_snapshot_regression_latest: diff (latest vs previous) with flags
--
-- Notes:
--   - Requires ms_decision_state_snapshot.deploy_snapshot_id populated by RPC capture.
--   - If only 0 or 1 snapshot exists, regression_latest returns 0 rows.
--   - IMPORTANT: ms_deploy_snapshot uses created_at as the canonical timestamp.
--               We do NOT reference inserted_at (it does not exist in this schema).
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- Normalize snapshot time (canonical: created_at)
-- ----------------------------------------------------------------------------
create or replace view public.v_ms_deploy_snapshot_normalized as
select
  s.*,
  s.created_at as snapshot_at
from public.ms_deploy_snapshot s;

-- ----------------------------------------------------------------------------
-- Per-snapshot metrics
-- ----------------------------------------------------------------------------
create or replace view public.v_ms_snapshot_metrics as
with snap as (
  select
    n.id as deploy_snapshot_id,
    n.logic_version_id,
    n.snapshot_at,
    n.reason,
    n.git_sha
  from public.v_ms_deploy_snapshot_normalized n
  where n.snapshot_at is not null
)
select
  s.deploy_snapshot_id,
  s.logic_version_id,
  s.snapshot_at,
  s.reason,
  s.git_sha,

  count(*)::int as signals_total,

  count(*) filter (where d.production_status = 'incident')::int as incident_count,
  count(*) filter (where d.production_status = 'investigate')::int as investigate_count,
  count(*) filter (where d.production_status = 'watch')::int as watch_count,
  count(*) filter (where d.production_status = 'ok')::int as ok_count,

  -- Rates (0..1)
  case
    when count(*) = 0 then 0::numeric
    else (count(*) filter (where d.production_status = 'incident')::numeric / count(*)::numeric)
  end as incident_rate,

  case
    when count(*) = 0 then 0::numeric
    else (count(*) filter (where d.production_status in ('incident','investigate'))::numeric / count(*)::numeric)
  end as active_attention_rate,

  -- Severity summaries
  coalesce(avg(d.severity_score_7d), 0)::numeric(12,2) as avg_severity_score_7d,
  coalesce(percentile_cont(0.50) within group (order by d.severity_score_7d), 0)::numeric(12,2) as p50_severity_score_7d,
  coalesce(percentile_cont(0.90) within group (order by d.severity_score_7d), 0)::numeric(12,2) as p90_severity_score_7d,

  -- Confidence summaries (nullable if base view capture)
  count(*) filter (where d.confidence is not null)::int as confidence_present_count,
  case
    when count(*) filter (where d.confidence is not null) = 0 then null
    else (
      count(*) filter (where d.confidence = 'low')::numeric
      / nullif(count(*) filter (where d.confidence is not null)::numeric, 0)
    )
  end as confidence_low_rate,

  case
    when count(*) filter (where d.confidence is not null) = 0 then null
    else (
      count(*) filter (where d.confidence = 'high')::numeric
      / nullif(count(*) filter (where d.confidence is not null)::numeric, 0)
    )
  end as confidence_high_rate

from snap s
join public.ms_decision_state_snapshot d
  on d.deploy_snapshot_id = s.deploy_snapshot_id
group by
  s.deploy_snapshot_id,
  s.logic_version_id,
  s.snapshot_at,
  s.reason,
  s.git_sha;

-- ----------------------------------------------------------------------------
-- Latest regression: compare latest snapshot to previous snapshot (overall)
-- ----------------------------------------------------------------------------
create or replace view public.v_ms_snapshot_regression_latest as
with ordered as (
  select
    m.*,
    row_number() over (order by m.snapshot_at desc, m.deploy_snapshot_id desc) as rn
  from public.v_ms_snapshot_metrics m
),
latest as (
  select * from ordered where rn = 1
),
prev as (
  select * from ordered where rn = 2
)
select
  l.deploy_snapshot_id as latest_deploy_snapshot_id,
  l.logic_version_id as latest_logic_version_id,
  l.snapshot_at as latest_snapshot_at,
  l.reason as latest_reason,
  l.git_sha as latest_git_sha,

  p.deploy_snapshot_id as prev_deploy_snapshot_id,
  p.logic_version_id as prev_logic_version_id,
  p.snapshot_at as prev_snapshot_at,
  p.reason as prev_reason,
  p.git_sha as prev_git_sha,

  -- Core diffs
  (l.incident_count - p.incident_count)::int as delta_incident_count,
  (l.investigate_count - p.investigate_count)::int as delta_investigate_count,
  (l.watch_count - p.watch_count)::int as delta_watch_count,
  (l.ok_count - p.ok_count)::int as delta_ok_count,

  (l.incident_rate - p.incident_rate)::numeric(12,4) as delta_incident_rate,
  (l.active_attention_rate - p.active_attention_rate)::numeric(12,4) as delta_active_attention_rate,

  (l.avg_severity_score_7d - p.avg_severity_score_7d)::numeric(12,2) as delta_avg_severity_score_7d,
  (l.p90_severity_score_7d - p.p90_severity_score_7d)::numeric(12,2) as delta_p90_severity_score_7d,

  -- Confidence diffs (nullable if confidence missing)
  case
    when l.confidence_low_rate is null or p.confidence_low_rate is null then null
    else (l.confidence_low_rate - p.confidence_low_rate)
  end as delta_confidence_low_rate,

  case
    when l.confidence_high_rate is null or p.confidence_high_rate is null then null
    else (l.confidence_high_rate - p.confidence_high_rate)
  end as delta_confidence_high_rate,

  -- Deterministic flags (tune thresholds later)
  (
    (l.incident_count - p.incident_count) >= 2
    or (l.active_attention_rate - p.active_attention_rate) >= 0.05
    or (l.p90_severity_score_7d - p.p90_severity_score_7d) >= 50
  ) as regression_flag,

  -- "Improvement" heuristic
  (
    (l.incident_count - p.incident_count) <= -2
    or (l.active_attention_rate - p.active_attention_rate) <= -0.05
  ) as improvement_flag

from latest l
join prev p on true;

commit;
