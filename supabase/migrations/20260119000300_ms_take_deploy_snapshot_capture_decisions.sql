-- ============================================================================
-- Migration: 20260119_03_ms_take_deploy_snapshot_capture_decisions
-- Project: Mercy Signal
-- Purpose:
--   Extend ms_take_deploy_snapshot(...) so it:
--     1) Inserts a deploy snapshot (time-series; many per logic_version_id)
--     2) Captures decision outputs at that moment into ms_decision_state_snapshot
--        (so churn + monitoring can be computed deterministically)
-- Notes:
--   - Prefer v_production_decisions_explain if available/accessible.
--   - Fallback to v_production_decisions if explain view is missing/blocked.
--   - If cooldown returns an existing snapshot, we DO NOT capture again
--     (prevents repeated duplicate captures).
-- ============================================================================

begin;

create or replace function public.ms_take_deploy_snapshot(
  p_logic_version_id text default null,
  p_git_sha text default null,
  p_reason text default 'ui',
  p_notes text default null,
  p_cooldown_minutes integer default 10
)
returns public.ms_deploy_snapshot
language plpgsql
security definer
set search_path = public
as $$
declare
  v_logic_version_id text;
  v_latest public.ms_deploy_snapshot;
  v_now timestamptz := now();
  v_cutoff timestamptz := v_now - make_interval(mins => greatest(coalesce(p_cooldown_minutes, 0), 0));
  v_row public.ms_deploy_snapshot;
begin
  -- Resolve logic_version_id: caller can pass it, otherwise use active one.
  if p_logic_version_id is not null and length(trim(p_logic_version_id)) > 0 then
    v_logic_version_id := trim(p_logic_version_id);
  else
    select id into v_logic_version_id
    from public.ms_decision_logic_version
    where is_active = true
    order by created_at desc
    limit 1;

    if v_logic_version_id is null then
      raise exception 'No active logic version found and p_logic_version_id was not provided.';
    end if;
  end if;

  -- Cooldown: if a snapshot exists within the cutoff window for this logic version, return it.
  select *
  into v_latest
  from public.ms_deploy_snapshot
  where logic_version_id = v_logic_version_id
    and coalesce(created_at, inserted_at) >= v_cutoff
  order by coalesce(created_at, inserted_at) desc
  limit 1;

  if v_latest.id is not null then
    return v_latest;
  end if;

  -- Insert a new snapshot
  insert into public.ms_deploy_snapshot (
    created_at,
    reason,
    git_sha,
    notes,
    logic_version_id
  )
  values (
    v_now,
    nullif(trim(coalesce(p_reason, 'ui')), ''),
    nullif(trim(coalesce(p_git_sha, '')), ''),
    nullif(trim(coalesce(p_notes, '')), ''),
    v_logic_version_id
  )
  returning * into v_row;

  -- --------------------------------------------------------------------------
  -- Capture decision outputs -> ms_decision_state_snapshot
  -- Prefer explain view; fallback to base view.
  -- --------------------------------------------------------------------------
  begin
    -- Attempt explain capture
    insert into public.ms_decision_state_snapshot (
      deploy_snapshot_id,
      captured_at,
      signal_id,
      production_status,
      severity_score_7d,
      prod_issues_24h,
      prod_issues_7d,
      minutes_since_last_prod_issue,
      suggested_action_code,
      trend_24h_vs_7d,
      confidence,
      severity_label,
      status_reason_code
    )
    select
      v_row.id as deploy_snapshot_id,
      v_now as captured_at,
      (d.signal_id)::uuid as signal_id,
      d.production_status::text as production_status,
      coalesce(d.severity_score_7d, 0)::numeric as severity_score_7d,
      coalesce(d.prod_issues_24h, 0)::int as prod_issues_24h,
      coalesce(d.prod_issues_7d, 0)::int as prod_issues_7d,
      d.minutes_since_last_prod_issue::int as minutes_since_last_prod_issue,
      d.suggested_action_code::text as suggested_action_code,
      d.trend_24h_vs_7d::text as trend_24h_vs_7d,
      d.confidence::text as confidence,
      d.severity_label::text as severity_label,
      d.status_reason_code::text as status_reason_code
    from public.v_production_decisions_explain d;

  exception
    when undefined_table or insufficient_privilege then
      -- Explain view missing or blocked -> base capture
      insert into public.ms_decision_state_snapshot (
        deploy_snapshot_id,
        captured_at,
        signal_id,
        production_status,
        severity_score_7d,
        prod_issues_24h,
        prod_issues_7d,
        minutes_since_last_prod_issue,
        suggested_action_code,
        trend_24h_vs_7d,
        confidence,
        severity_label,
        status_reason_code
      )
      select
        v_row.id as deploy_snapshot_id,
        v_now as captured_at,
        (b.signal_id)::uuid as signal_id,
        b.production_status::text as production_status,
        coalesce(b.severity_score_7d, 0)::numeric as severity_score_7d,
        coalesce(b.prod_issues_24h, 0)::int as prod_issues_24h,
        coalesce(b.prod_issues_7d, 0)::int as prod_issues_7d,
        b.minutes_since_last_prod_issue::int as minutes_since_last_prod_issue,
        b.suggested_action_code::text as suggested_action_code,
        null::text as trend_24h_vs_7d,
        null::text as confidence,
        null::text as severity_label,
        null::text as status_reason_code
      from public.v_production_decisions b;
  end;

  return v_row;
end;
$$;

-- Keep the same security posture you already had
revoke all on function public.ms_take_deploy_snapshot(text, text, text, text, integer) from public;
grant execute on function public.ms_take_deploy_snapshot(text, text, text, text, integer) to authenticated;

commit;
