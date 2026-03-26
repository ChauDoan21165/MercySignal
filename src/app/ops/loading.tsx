// ============================================================================
// File: src/app/ops/loading.tsx
// Version: 20260118-01-ops-loading
// Project: Mercy Signal
// Purpose:
//   Loading skeleton for /ops page.
// Notes:
//   - Server Component-compatible
//   - Visual-only (no data fetching)
//   - Matches Ops page layout for stable UX
// ============================================================================

export default function OpsLoading() {
  return (
    <div
      className="mx-auto w-full max-w-4xl px-4 py-8 text-neutral-100 animate-pulse"
      aria-busy="true"
      aria-live="polite"
    >
      <p className="sr-only" role="status">
        Loading ops health checks…
      </p>

      {/* Header */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3" aria-hidden="true">
        <div>
          <div className="h-7 w-24 rounded bg-neutral-800" />
          <div className="mt-2 h-4 w-48 rounded bg-neutral-800" />
        </div>

        <div className="flex items-center gap-2">
          <div className="h-9 w-24 rounded-xl bg-neutral-800" />
          <div className="h-9 w-20 rounded-xl bg-neutral-800" />
        </div>
      </div>

      {/* Summary cards */}
      <div className="mb-4 grid grid-cols-3 gap-3" aria-hidden="true">
        <div className="rounded-2xl border border-neutral-800 bg-neutral-900 p-4">
          <div className="h-4 w-10 rounded bg-neutral-800" />
          <div className="mt-2 h-8 w-12 rounded bg-neutral-800" />
        </div>
        <div className="rounded-2xl border border-neutral-800 bg-neutral-900 p-4">
          <div className="h-4 w-12 rounded bg-neutral-800" />
          <div className="mt-2 h-8 w-12 rounded bg-neutral-800" />
        </div>
        <div className="rounded-2xl border border-neutral-800 bg-neutral-900 p-4">
          <div className="h-4 w-12 rounded bg-neutral-800" />
          <div className="mt-2 h-8 w-12 rounded bg-neutral-800" />
        </div>
      </div>

      {/* Table skeleton */}
      <div className="overflow-hidden rounded-2xl border border-neutral-800 bg-neutral-900" aria-hidden="true">
        <div className="border-b border-neutral-800 px-4 py-3">
          <div className="h-4 w-48 rounded bg-neutral-800" />
        </div>

        <div className="divide-y divide-neutral-800">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="px-4 py-3">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="h-4 w-56 rounded bg-neutral-800" />
                  <div className="mt-2 h-3 w-40 rounded bg-neutral-800" />
                </div>
                <div className="h-6 w-16 rounded-full bg-neutral-800" />
              </div>

              <div className="mt-3 rounded-xl border border-neutral-800 bg-neutral-950/30 p-3">
                <div className="h-3 w-20 rounded bg-neutral-800" />
                <div className="mt-2 h-3 w-full rounded bg-neutral-800" />
                <div className="mt-1 h-3 w-5/6 rounded bg-neutral-800" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
