"use client";

import React, { useMemo, useState } from "react";
import type {
  FeedbackCategory,
  FeedbackStatus,
  StoredFeedbackReport,
} from "@/lib/feedback-schema";

const CAT_BADGE: Record<FeedbackCategory, string> = {
  bug: "border-red-400/40 bg-red-500/15 text-red-200",
  balance: "border-amber-400/40 bg-amber-500/15 text-amber-200",
  idea: "border-cyan-400/40 bg-cyan-500/15 text-cyan-200",
  praise: "border-emerald-400/40 bg-emerald-500/15 text-emerald-200",
};

const STATUS_BADGE: Record<FeedbackStatus, string> = {
  open: "border-amber-400/40 bg-amber-500/10 text-amber-200",
  fixed: "border-emerald-400/40 bg-emerald-500/10 text-emerald-200",
  ignored: "border-neutral-600 bg-neutral-800 text-neutral-400",
};

export default function FeedbackBoard({
  initialItems,
}: {
  initialItems: StoredFeedbackReport[];
}) {
  const [items, setItems] = useState<StoredFeedbackReport[]>(initialItems);
  const [statusFilter, setStatusFilter] = useState<FeedbackStatus | "all">("open");
  const [catFilter, setCatFilter] = useState<FeedbackCategory | "all">("all");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const visible = useMemo(
    () =>
      items.filter((item) => {
        if (statusFilter !== "all" && item.status !== statusFilter) return false;
        if (catFilter !== "all" && item.category !== catFilter) return false;
        return true;
      }),
    [items, statusFilter, catFilter],
  );

  async function setStatus(id: string, status: FeedbackStatus) {
    setBusyId(id);
    try {
      const res = await fetch(`/admin/api/feedback/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) return;
      const updated = (await res.json()) as StoredFeedbackReport;
      setItems((prev) => prev.map((it) => (it.id === id ? updated : it)));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-neutral-800 bg-neutral-900/50 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Status</span>
          {(["open", "fixed", "ignored", "all"] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(s)}
              className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                statusFilter === s
                  ? "bg-cyan-500/25 text-cyan-100"
                  : "bg-neutral-800/70 text-neutral-400 hover:text-neutral-200"
              }`}
            >
              {s}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Category</span>
          {(["all", "bug", "balance", "idea", "praise"] as const).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCatFilter(c)}
              className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                catFilter === c
                  ? "bg-cyan-500/25 text-cyan-100"
                  : "bg-neutral-800/70 text-neutral-400 hover:text-neutral-200"
              }`}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      {visible.length === 0 ? (
        <div className="rounded-xl border border-neutral-800 bg-neutral-900/50 p-8 text-center text-sm text-neutral-500">
          No feedback reports match this filter yet.
        </div>
      ) : (
        <div className="space-y-4">
          {visible.map((item) => {
            const errCount =
              (item.context.errors?.diag_errors?.length ?? 0) +
              (item.context.errors?.engine_errors?.length ?? 0);
            const shotUrl = `/admin/api/feedback/${item.id}/screenshot`;
            const saveUrl = `/admin/api/feedback/${item.id}/save`;
            return (
              <article
                id={item.id}
                key={item.id}
                className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold uppercase ${CAT_BADGE[item.category]}`}
                    >
                      {item.category}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-xs font-medium ${STATUS_BADGE[item.status]}`}
                    >
                      {item.status}
                    </span>
                    <code className="text-xs text-neutral-400">{item.id}</code>
                    <span className="text-xs text-neutral-500">
                      {item.received_at.slice(0, 16).replace("T", " ")} UTC
                    </span>
                    <span className="text-xs text-neutral-500">via {item.trigger}</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {item.has_save ? (
                      <a
                        href={saveUrl}
                        className="rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/20"
                      >
                        Download .save ({Math.max(1, Math.round(item.save_bytes / 1024))} KB gz)
                      </a>
                    ) : null}
                    {item.status !== "fixed" ? (
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => setStatus(item.id, "fixed")}
                        className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/20 disabled:opacity-50"
                      >
                        Mark fixed
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => setStatus(item.id, "open")}
                        className="rounded-lg border border-neutral-700 px-2.5 py-1 text-xs text-neutral-300 hover:bg-neutral-800"
                      >
                        Reopen
                      </button>
                    )}
                    {item.status !== "ignored" ? (
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => setStatus(item.id, "ignored")}
                        className="rounded-lg border border-neutral-700 px-2.5 py-1 text-xs text-neutral-400 hover:bg-neutral-800"
                      >
                        Ignore
                      </button>
                    ) : null}
                  </div>
                </div>

                <div className="mt-4 flex flex-col gap-4 md:flex-row">
                  <div className="min-w-0 flex-1 space-y-3">
                    <p className="whitespace-pre-wrap text-sm leading-relaxed text-neutral-100">
                      {item.message}
                    </p>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-neutral-400">
                      <span>Version: {item.context.game_version || "?"}</span>
                      <span>OS: {String(item.context.platform?.os ?? "?")}</span>
                      <span>GPU: {String(item.context.platform?.gpu ?? "?")}</span>
                      <span>Locale: {item.context.locale || "?"}</span>
                      <span>Mode: {item.context.mode || "?"}</span>
                      {item.contact ? (
                        <span className="text-cyan-200">Contact: {item.contact}</span>
                      ) : null}
                    </div>

                    {errCount > 0 || (item.context.breadcrumbs?.length ?? 0) > 0 ? (
                      <details className="rounded-lg border border-neutral-800 bg-neutral-950/60 p-3 text-xs">
                        <summary className="cursor-pointer font-semibold text-neutral-300">
                          Agent diagnostics ({errCount} errors ·{" "}
                          {item.context.breadcrumbs?.length ?? 0} breadcrumbs)
                        </summary>
                        <div className="mt-2 space-y-2">
                          {(item.context.errors?.diag_errors?.length ?? 0) > 0 ? (
                            <div>
                              <p className="font-semibold text-amber-300">GameDiag errors:</p>
                              <ul className="mt-1 space-y-1 font-mono text-neutral-300">
                                {item.context.errors.diag_errors.map((e, i) => (
                                  <li key={i}>
                                    [{e.count}×] {e.owner}: {e.msg}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          ) : null}
                          {(item.context.errors?.engine_errors?.length ?? 0) > 0 ? (
                            <div>
                              <p className="font-semibold text-red-300">Engine errors:</p>
                              <ul className="mt-1 space-y-1 font-mono text-neutral-300">
                                {item.context.errors.engine_errors.map((e, i) => (
                                  <li key={i}>
                                    [{e.count}×] {e.file}:{e.line} {e.msg}
                                    {e.trace?.length ? ` | ${e.trace.join(" ← ")}` : ""}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          ) : null}
                          {(item.context.breadcrumbs?.length ?? 0) > 0 ? (
                            <div>
                              <p className="font-semibold text-neutral-400">Breadcrumbs:</p>
                              <p className="mt-1 break-words font-mono text-neutral-400">
                                {item.context.breadcrumbs
                                  .map((b) => `${b.t_s}s:${b.ev}`)
                                  .join(" → ")}
                              </p>
                            </div>
                          ) : null}
                        </div>
                      </details>
                    ) : null}
                  </div>

                  {item.has_screenshot ? (
                    <button
                      type="button"
                      onClick={() => setLightboxUrl(shotUrl)}
                      className="group relative h-28 w-48 shrink-0 overflow-hidden rounded-lg border border-neutral-700 bg-neutral-950"
                      title="Click to enlarge screenshot"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={shotUrl}
                        alt={`Screenshot for ${item.id}`}
                        className="h-full w-full object-cover transition group-hover:scale-105"
                      />
                    </button>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {lightboxUrl ? (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxUrl(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-6"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={lightboxUrl}
            alt="Bug report screenshot"
            className="max-h-[90vh] max-w-[92vw] rounded-lg border border-neutral-700 shadow-2xl"
          />
        </div>
      ) : null}
    </div>
  );
}
