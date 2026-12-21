import { redirect } from "next/navigation";
import { isAdminAuthed } from "@/lib/admin-auth";
import { listFeedbackReports } from "@/lib/feedback-reports";
import { StatusBadge } from "../AdminShell";
import FeedbackBoard from "./FeedbackBoard";

export const dynamic = "force-dynamic";

export default async function AdminFeedbackPage() {
  if (!(await isAdminAuthed())) redirect("/admin");

  const { mode, error, items } = await listFeedbackReports({ limit: 150 });
  const modeLabel =
    mode === "redis"
      ? "Upstash Redis"
      : mode === "memory"
        ? "In-memory (local dev only)"
        : "Upstash not configured";

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold">Player Feedback &amp; Bugs</h1>
            <StatusBadge status={mode === "redis" ? "active" : "setup"} label={modeLabel} />
          </div>
          <p className="mt-1 text-sm text-neutral-400">
            Submitted directly from the in-game dialog (<code className="text-cyan-200">/api/feedback</code>)
            with optional screenshots, downloadable saves, errors, and breadcrumbs.
          </p>
        </div>
        <a
          href="/admin/api/feedback?status=open"
          target="_blank"
          rel="noreferrer"
          className="rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-2 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-500/20"
        >
          Open JSON API ↗
        </a>
      </header>

      {mode === "unavailable" ? (
        <div className="rounded-xl border border-amber-500/30 bg-amber-950/30 p-5 text-sm text-amber-100/90">
          Set <code className="text-amber-200">UPSTASH_REDIS_REST_URL</code> and{" "}
          <code className="text-amber-200">UPSTASH_REDIS_REST_TOKEN</code> in Vercel to start
          storing in-game feedback reports.
        </div>
      ) : null}
      {error ? (
        <div className="rounded-xl border border-red-500/30 bg-red-950/30 p-5 text-sm text-red-100/90">
          Could not read feedback reports: {error}
        </div>
      ) : null}

      <FeedbackBoard initialItems={items} />
    </div>
  );
}
