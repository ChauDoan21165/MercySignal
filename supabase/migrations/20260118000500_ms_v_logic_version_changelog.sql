-- ============================================================================
-- View: v_ms_logic_version_changelog
-- Purpose:
--   - Provide an operator-facing changelog of decision logic versions
--   - Show activation state and deployment (snapshot) history
-- Notes:
--   - Read-only
--   - Safe under migration freeze (no writes, no deps changed)
-- ============================================================================

create or replace view public.v_ms_logic_version_changelog as
with snapshots as (
  select
    logic_version_id,
    min(created_at) as first_deployed_at,
    max(created_at) as last_deployed_at,
    count(*) as deploy_count
  from public.ms_deploy_snapshot
  group by logic_version_id
)
select
  v.id as logic_version_id,
  v.description,
  v.created_at,
  v.is_active,

  s.first_deployed_at,
  s.last_deployed_at,
  coalesce(s.deploy_count, 0) as deploy_count,

  case
    when v.is_active then 'active'
    when s.deploy_count > 0 then 'deployed'
    else 'defined_only'
  end as status

from public.ms_decision_logic_version v
left join snapshots s
  on s.logic_version_id = v.id
order by
  v.created_at desc;