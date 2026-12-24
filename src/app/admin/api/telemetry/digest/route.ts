import { isAdminOrAgentRequest } from "@/lib/admin-auth";
import { listFeedbackReports } from "@/lib/feedback-reports";
import { getPerfStats, parseOriginFilter } from "@/lib/perf-reports";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Agent-first telemetry & bug digest.
 * Auth: admin session cookie OR `Authorization: Bearer <AGENT_API_TOKEN || ADMIN_PASSWORD>`.
 * `?show=played` leaves out our automated test runs (also: player, team, test, all = default).
 */
export async function GET(request: Request) {
  if (!(await isAdminOrAgentRequest(request))) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  const show = new URL(request.url).searchParams.get("show");
  const [stats, openFeedback] = await Promise.all([
    getPerfStats(show ? parseOriginFilter(show) : "all"),
    listFeedbackReports({ status: "open", limit: 50 }),
  ]);

  const digest = {
    generated_at: new Date().toISOString(),
    storage_mode: stats.mode,
    summary: {
      sessions_by_origin: stats.origins,
      total_sessions: stats.total,
      stored_sessions: stats.storedCount,
      sample_size: stats.sampleSize,
      unique_installs: stats.uniqueInstalls,
      returning_installs: stats.returningInstalls,
      duration_s_p50: stats.durationS.p50,
      duration_s_p90: stats.durationS.p90,
      frame_p50_ms: stats.acrossReports.p50.p50,
      frame_p99_ms: stats.acrossReports.p99.p50,
      by_end_reason: stats.byEndReason,
      by_mode: stats.byMode,
      by_locale: stats.byLocale,
      by_os: stats.byOs,
    },
    tutorial: {
      sessions: stats.tutorialSessions,
      completion_rate: stats.tutorialCompletionRate,
      funnel: stats.tutorialFunnel,
    },
    goals: stats.goalCounts,
    actions: {
      top_placed: stats.topPlaced,
      top_removed: stats.topRemoved,
      top_end_alerts: stats.topAlerts,
    },
    top_errors: stats.topErrors,
    top_spike_channels: stats.channels.slice(0, 10),
    recent_crashes: stats.crashSessions.map((r) => ({
      session_id: r.session_id,
      received_at: r.updated_at || r.received_at,
      game_version: r.game_version,
      os: r.platform?.os,
      gpu: r.platform?.gpu,
      duration_s: r.session?.duration_s ?? 0,
      mode: r.gameplay?.mode ?? "unknown",
      day_end: r.gameplay?.day_end ?? 0,
      tutorial_step: r.gameplay?.tutorial?.step_id ?? "",
      breadcrumbs: r.gameplay?.breadcrumbs ?? [],
      diag_errors: r.errors?.diag_errors ?? [],
      engine_errors: r.errors?.engine_errors ?? [],
      prev_crash_log_tail: r.errors?.prev_crash_log_tail ?? [],
    })),
    open_feedback: openFeedback.items.map((f) => ({
      id: f.id,
      received_at: f.received_at,
      category: f.category,
      message: f.message,
      contact: f.contact,
      trigger: f.trigger,
      has_screenshot: f.has_screenshot,
      has_save: f.has_save,
      save_slot: f.save_slot,
      screenshot_url: f.has_screenshot ? `/admin/api/feedback/${f.id}/screenshot` : null,
      save_url: f.has_save ? `/admin/api/feedback/${f.id}/save` : null,
      game_version: f.context.game_version,
      locale: f.context.locale,
      mode: f.context.mode,
      os: f.context.platform?.os ?? "",
      colony: f.context.colony,
      errors: f.context.errors,
      breadcrumbs: f.context.breadcrumbs,
    })),
  };

  return Response.json(digest, { headers: { "Cache-Control": "no-store" } });
}
