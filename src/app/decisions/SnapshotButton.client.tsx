// ============================================================================
// File: src/app/decisions/SnapshotButton.client.tsx
// Version: 20260119-02-snapshot-button-server-action-prop-stable
// Project: Mercy Signal
// Purpose:
//   Client island for "Take snapshot now" action.
// Notes:
//   - Calls a Server Action passed as a prop (onTakeSnapshot).
//   - Shows success/error banners deterministically.
//   - Adds: reset banner on new click, and auto-clear success after a short time.
// ============================================================================

"use client";

import { useState, useRef, useEffect } from "react";

type SnapshotResult = { ok: boolean; message: string };

type Props = {
  enabled: boolean;
  onTakeSnapshot?: () => Promise<SnapshotResult>;
};

type Status = { kind: "idle" | "working" | "ok" | "error"; message?: string };

export default function SnapshotButtonClient({ enabled, onTakeSnapshot }: Props) {
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const clearTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (clearTimerRef.current) window.clearTimeout(clearTimerRef.current);
    };
  }, []);

  async function handleClick() {
    if (!enabled) return;

    // Clear prior timers/messages
    if (clearTimerRef.current) {
      window.clearTimeout(clearTimerRef.current);
      clearTimerRef.current = null;
    }
    setStatus({ kind: "idle" });

    if (!onTakeSnapshot) {
      setStatus({
        kind: "error",
        message: "Snapshot action is not wired. Pass onTakeSnapshot from the server page.",
      });
      return;
    }

    try {
      setStatus({ kind: "working", message: "Taking snapshot…" });
      const res = await onTakeSnapshot();

      if (res.ok) {
        setStatus({ kind: "ok", message: res.message || "ok" });

        // Auto-clear success after 4s so the UI doesn't stay "green" forever.
        clearTimerRef.current = window.setTimeout(() => {
          setStatus({ kind: "idle" });
          clearTimerRef.current = null;
        }, 4000);
      } else {
        setStatus({ kind: "error", message: res.message || "snapshot_failed" });
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : "snapshot_failed";
      setStatus({ kind: "error", message: msg });
    }
  }

  const disabled = !enabled || status.kind === "working";

  return (
    <div className="flex w-full flex-col items-stretch gap-2 sm:w-[260px]">
      <button
        type="button"
        onClick={handleClick}
        disabled={disabled}
        className={[
          "rounded-2xl px-4 py-2 text-sm font-semibold ring-1 ring-inset transition",
          disabled
            ? "cursor-not-allowed bg-neutral-900 text-neutral-400 ring-neutral-800"
            : "bg-neutral-100 text-neutral-900 ring-neutral-200 hover:opacity-95 active:opacity-90",
        ].join(" ")}
        title={enabled ? "Take a deploy snapshot" : "Disabled in demo mode or when active logic is unavailable"}
      >
        {status.kind === "working" ? "Taking snapshot…" : "Take snapshot now"}
      </button>

      {status.kind === "ok" ? (
        <div className="rounded-xl border border-emerald-300/30 bg-emerald-200/10 px-3 py-2 text-xs text-emerald-100">
          <div className="font-semibold">Snapshot created</div>
          <div className="mt-0.5 text-emerald-100/90">{status.message}</div>
        </div>
      ) : null}

      {status.kind === "error" ? (
        <div className="rounded-xl border border-amber-300/30 bg-amber-200/10 px-3 py-2 text-xs text-amber-100">
          <div className="font-semibold">Snapshot failed</div>
          <div className="mt-0.5 text-amber-100/90">{status.message}</div>
        </div>
      ) : null}
    </div>
  );
}
