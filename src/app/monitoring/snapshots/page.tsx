// ============================================================================
// File: src/app/monitoring/snapshots/page.tsx
// Version: 20260119-02-monitoring-snapshots-list-hardened
// Project: Mercy Signal
// Purpose:
//   List recent deploy snapshots with quick links to detail pages.
// Notes:
//   - Server Component
//   - Uses v_ms_deploy_snapshot_normalized for unified timestamp.
//   - Deterministic sort: snapshot_at desc, then id desc.
// ============================================================================

import Link from "next/link";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type SnapshotRow = {
  id: number;
  logic_version_id: string | null;
  reason: string | null;
  git_sha: string | null;
  notes: string | null;
  snapshot_at: string | null;
};

function pillClass(base: string) {
  return `inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${base}`;
}

function formatTs(ts: string | null): string {
  if (!ts) return "—";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return ts;
  return d.toLocaleString();
}

function truncate(s: string, max = 56): string {
  if (s.length <= max) return s;
  return `${s.slice(0, max - 1)}…`;
}

export default async function MonitoringSnapshotsPage() {
  const supabase = await createSupabaseServerClient();

  const res = await supabase
    .from("v_ms_deploy_snapshot_normalized")
    .select("id, logic_version_id, reason, git_sha, notes, snapshot_at")
    .order("snapshot_at", { ascending: false, nullsFirst: false })
    .order("id", { ascending: false })
    .limit(50);

  const blocked = !!res.error;
  const rows: SnapshotRow[] = !blocked && res.data ? (res.data as SnapshotRow[]) : [];

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 text-neutral-100">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-neutral-100">Deploy snapshots</h1>
          <div className="mt-2 text-sm text-neutral-400">Click a snapshot to inspect regression + changes.</div>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/monitoring"
            className="rounded-full bg-neutral-900 px-3 py-1 text-xs font-medium text-neutral-200 ring-1 ring-neutral-700 hover:bg-neutral-800 hover:text-neutral-100"
          >
            Monitoring
          </Link>
          <Link
            href="/decisions"
            className="rounded-full bg-neutral-900 px-3 py-1 text-xs font-medium text-neutral-200 ring-1 ring-neutral-700 hover:bg-neutral-800 hover:text-neutral-100"
          >
            Decisions
          </Link>
        </div>
      </div>

      {blocked ? (
        <div className="mt-4 rounded-2xl border border-amber-300/30 bg-amber-200/10 p-4 text-sm text-amber-100">
          <div className="font-semibold">Snapshots are not accessible</div>
          <div className="mt-1 text-amber-100/90">
            Apply migrations and verify read access to snapshot views (RLS/auth).
          </div>
          <div className="mt-2 text-xs text-amber-100/80">
            <span className="font-mono">{res.error?.message ?? "unknown_error"}</span>
          </div>
        </div>
      ) : null}

      <div className="mt-6 overflow-x-auto rounded-2xl border border-neutral-800 bg-neutral-900">
        <table className="w-full text-sm">
          <thead className="text-xs text-neutral-400">
            <tr className="border-b border-neutral-800">
              <th scope="col" className="px-3 py-3 text-left">snapshot</th>
              <th scope="col" className="px-3 py-3 text-left">logic</th>
              <th scope="col" className="px-3 py-3 text-left">reason</th>
              <th scope="col" className="px-3 py-3 text-left">git</th>
              <th scope="col" className="px-3 py-3 text-left">notes</th>
              <th scope="col" className="px-3 py-3 text-left">time</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-neutral-800">
            {rows.map((r) => {
              const notes = r.notes ? truncate(r.notes, 60) : null;

              return (
                <tr key={r.id} className="hover:bg-neutral-800/40">
                  <td className="px-3 py-3">
                    <Link
                      href={`/monitoring/snapshots/${r.id}`}
                      aria-label={`View snapshot ${r.id}`}
                      className="font-mono text-neutral-200 hover:underline"
                    >
                      {r.id}
                    </Link>
                  </td>

                  <td className="px-3 py-3">
                    {r.logic_version_id ? (
                      <Link
                        href={`/logic/${r.logic_version_id}`}
                        className="font-mono text-xs text-neutral-200 hover:underline"
                      >
                        {r.logic_version_id}
                      </Link>
                    ) : (
                      <span className="text-neutral-500">—</span>
                    )}
                  </td>

                  <td className="px-3 py-3">
                    {r.reason ? (
                      <span className={pillClass("bg-neutral-800 text-neutral-200 ring-neutral-700")}>{r.reason}</span>
                    ) : (
                      <span className="text-neutral-500">—</span>
                    )}
                  </td>

                  <td className="px-3 py-3 font-mono text-xs text-neutral-200">{r.git_sha ?? "—"}</td>

                  <td className="px-3 py-3 text-xs text-neutral-300" title={r.notes ?? undefined}>
                    {notes ?? <span className="text-neutral-500">—</span>}
                  </td>

                  <td className="px-3 py-3 font-mono text-xs text-neutral-300" title={r.snapshot_at ?? undefined}>
                    {formatTs(r.snapshot_at)}
                  </td>
                </tr>
              );
            })}

            {rows.length === 0 && !blocked ? (
              <tr>
                <td className="px-3 py-4 text-xs text-neutral-400" colSpan={6}>
                  No snapshots yet. Take snapshots from <span className="font-mono">/decisions</span> to populate
                  history.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
