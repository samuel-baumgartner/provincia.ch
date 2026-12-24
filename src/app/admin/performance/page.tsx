import { redirect } from "next/navigation";
import { isAdminAuthed } from "@/lib/admin-auth";
import {
  FRAME_BUDGET_MS,
  getPerfStats,
  over50PerMinute,
  parseOriginFilter,
  type CountRow,
  type SpikeBucketRow,
} from "@/lib/perf-reports";
import { StatusBadge } from "../AdminShell";
import OriginTabs from "../OriginTabs";

export const dynamic = "force-dynamic";

const fmt = (n: number, digits = 1) =>
  Number.isFinite(n) ? n.toLocaleString("en-US", { maximumFractionDigits: digits }) : "—";

const fmtDuration = (seconds: number) => {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0m";
  if (seconds < 60) return `${Math.round(seconds)}s`;
  const mins = Math.floor(seconds / 60);
  const secs = Math.round(seconds % 60);
  return mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${mins}m ${secs}s`;
};

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-neutral-800 bg-neutral-900/50 p-5">
      <h2 className="font-semibold">{title}</h2>
      {note ? <p className="mt-1 text-xs text-neutral-500">{note}</p> : null}
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Empty({ label = "No reports yet." }: { label?: string }) {
  return <p className="text-sm text-neutral-500">{label}</p>;
}

function CountList({ rows }: { rows: CountRow[] }) {
  if (rows.length === 0) return <Empty />;
  const total = rows.reduce((acc, r) => acc + r.count, 0);
  return (
    <ul className="space-y-2">
      {rows.map((r) => (
        <li key={r.key} className="flex justify-between gap-3 text-sm">
          <span className="truncate text-neutral-300" title={r.key}>
            {r.key}
          </span>
          <span className="shrink-0 font-mono text-neutral-100">
            {r.count}{" "}
            <span className="text-neutral-500">({fmt((100 * r.count) / Math.max(1, total), 0)}%)</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

const TH = "py-2 pr-4 font-medium";
const TD = "py-2 pr-4 align-top";

function BucketTable({ label, rows }: { label: string; rows: SpikeBucketRow[] }) {
  if (rows.length === 0) return <Empty />;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[30rem] text-left text-sm">
        <thead className="text-xs uppercase text-neutral-500">
          <tr>
            <th className={TH}>{label}</th>
            <th className={TH}>Spikes</th>
            <th className={TH}>Reports</th>
            <th className={TH}>Median ms</th>
            <th className={TH}>Worst ms</th>
            <th className={TH}>Excess ms</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.bucket} className="border-t border-neutral-800">
              <td className={`${TD} text-neutral-300`}>{r.bucket}</td>
              <td className={`${TD} font-mono`}>{r.spikes}</td>
              <td className={`${TD} font-mono`}>{r.reports}</td>
              <td className={`${TD} font-mono`}>{fmt(r.medianFrameMs)}</td>
              <td className={`${TD} font-mono`}>{fmt(r.worstFrameMs)}</td>
              <td className={`${TD} font-mono`}>{fmt(r.excessMs, 0)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function AdminPerformancePage({ searchParams }: PageProps<"/admin/performance">) {
  if (!(await isAdminAuthed())) redirect("/admin");

  const filter = parseOriginFilter((await searchParams).show);
  const stats = await getPerfStats(filter);
  const modeLabel =
    stats.mode === "redis"
      ? "Upstash Redis"
      : stats.mode === "memory"
        ? "In-memory (local dev only)"
        : "Upstash not configured";

  const crashCount = stats.byEndReason.find((r) => r.key === "recovered_after_crash")?.count ?? 0;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold">Telemetry &amp; Performance</h1>
            <StatusBadge status={stats.mode === "redis" ? "active" : "setup"} label={modeLabel} />
          </div>
          <p className="mt-1 text-sm text-neutral-400">
            Session reports posted to <code className="text-cyan-200">/api/perf-report</code> (schema
            v1 &amp; v2, live upsert by <code className="text-neutral-300">session_id</code>). Aggregates
            cover {stats.sampleSize} of {stats.storedCount} stored sessions.
          </p>
        </div>
        <a
          href="/admin/api/telemetry/digest"
          target="_blank"
          rel="noreferrer"
          className="rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-2 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-500/20"
        >
          Agent JSON Digest ↗
        </a>
      </header>

      <OriginTabs path="/admin/performance" active={filter} origins={stats.origins} />

      {stats.mode === "unavailable" ? (
        <div className="rounded-xl border border-amber-500/30 bg-amber-950/30 p-5 text-sm text-amber-100/90">
          Set <code className="text-amber-200">UPSTASH_REDIS_REST_URL</code> and{" "}
          <code className="text-amber-200">UPSTASH_REDIS_REST_TOKEN</code> in Vercel and redeploy.
          Until then the endpoint answers 503 and clients hold up to 5 reports in their local outbox.
        </div>
      ) : null}
      {stats.error ? (
        <div className="rounded-xl border border-red-500/30 bg-red-950/30 p-5 text-sm text-red-100/90">
          Could not read reports: {stats.error}
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <div className="rounded-xl border border-neutral-800 bg-neutral-900/50 p-4">
          <p className="text-xs uppercase tracking-wide text-neutral-500">Sessions</p>
          <p className="mt-1 text-2xl font-bold">{stats.total}</p>
          <p className="mt-1 text-xs text-neutral-500">{stats.storedCount} stored</p>
        </div>
        <div className="rounded-xl border border-neutral-800 bg-neutral-900/50 p-4">
          <p className="text-xs uppercase tracking-wide text-neutral-500">Installs</p>
          <p className="mt-1 text-2xl font-bold">{stats.uniqueInstalls}</p>
          <p className="mt-1 text-xs text-neutral-500">{stats.returningInstalls} returning</p>
        </div>
        <div className="rounded-xl border border-neutral-800 bg-neutral-900/50 p-4">
          <p className="text-xs uppercase tracking-wide text-neutral-500">Playtime p50</p>
          <p className="mt-1 text-2xl font-bold">{fmtDuration(stats.durationS.p50)}</p>
          <p className="mt-1 text-xs text-neutral-500">p90 {fmtDuration(stats.durationS.p90)}</p>
        </div>
        <div className="rounded-xl border border-neutral-800 bg-neutral-900/50 p-4">
          <p className="text-xs uppercase tracking-wide text-neutral-500">Errors / crashes</p>
          <p className="mt-1 text-2xl font-bold">{stats.topErrors.length}</p>
          <p className="mt-1 text-xs text-neutral-500">{crashCount} crashes</p>
        </div>
        <div className="rounded-xl border border-neutral-800 bg-neutral-900/50 p-4">
          <p className="text-xs uppercase tracking-wide text-neutral-500">p50 / p99 ms</p>
          <p className="mt-1 whitespace-nowrap text-xl font-bold">
            {fmt(stats.acrossReports.p50.p50)} / {fmt(stats.acrossReports.p99.p50)}
          </p>
          <p className="mt-1 text-xs text-neutral-500">
            &gt;50ms/m: {fmt(stats.acrossReports.over50PerMin.p50, 2)}
          </p>
        </div>
      </div>

      <Section
        title="Top runtime & GameDiag errors"
        note="Grouped across sampled sessions. Includes script file:line and backtraces for agents."
      >
        {stats.topErrors.length === 0 ? (
          <Empty label="No errors recorded in sampled sessions." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[44rem] text-left text-sm">
              <thead className="text-xs uppercase text-neutral-500">
                <tr>
                  <th className={TH}>Source</th>
                  <th className={TH}>Location</th>
                  <th className={TH}>Message &amp; trace</th>
                  <th className={TH}>Sessions</th>
                  <th className={TH}>Count</th>
                </tr>
              </thead>
              <tbody>
                {stats.topErrors.map((e, idx) => (
                  <tr key={`${e.source}-${e.location}-${idx}`} className="border-t border-neutral-800">
                    <td className={TD}>
                      <span
                        className={`rounded px-1.5 py-0.5 text-xs font-semibold ${
                          e.source === "Engine"
                            ? "bg-red-500/20 text-red-200"
                            : "bg-amber-500/20 text-amber-200"
                        }`}
                      >
                        {e.source}:{e.kind}
                      </span>
                    </td>
                    <td className={`${TD} font-mono text-xs text-cyan-200`}>{e.location}</td>
                    <td className={TD}>
                      <p className="text-neutral-200">{e.msg}</p>
                      {e.sampleTrace.length > 0 ? (
                        <details className="mt-1">
                          <summary className="cursor-pointer text-xs text-neutral-500 hover:text-neutral-300">
                            Stack trace ({e.sampleTrace.length} frames)
                          </summary>
                          <pre className="mt-1 overflow-x-auto rounded bg-neutral-950 p-2 text-xs text-neutral-400">
                            {e.sampleTrace.join("\n")}
                          </pre>
                        </details>
                      ) : null}
                    </td>
                    <td className={`${TD} font-mono`}>{e.sessions}</td>
                    <td className={`${TD} font-mono`}>{e.occurrences}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <div className="grid gap-4 xl:grid-cols-2">
        <Section
          title="Tutorial funnel"
          note={
            stats.tutorialSessions > 0
              ? `${stats.tutorialSessions} tutorial sessions · ${fmt(stats.tutorialCompletionRate * 100, 0)}% completion rate.`
              : "Tracks step completion and drop-off points in schema v2 sessions."
          }
        >
          {stats.tutorialFunnel.length === 0 ? (
            <Empty label="No tutorial steps recorded yet." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs uppercase text-neutral-500">
                  <tr>
                    <th className={TH}>Step ID</th>
                    <th className={`${TH} whitespace-nowrap`}>Done</th>
                    <th className={`${TH} whitespace-nowrap`}>Drop-off</th>
                    <th className={`${TH} whitespace-nowrap`}>Live</th>
                    <th className={`${TH} whitespace-nowrap`}>Median</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.tutorialFunnel.map((row) => (
                    <tr key={row.stepId} className="border-t border-neutral-800">
                      <td className={`${TD} font-mono text-neutral-200`}>{row.stepId}</td>
                      <td className={`${TD} font-mono text-emerald-300`}>{row.completedSessions}</td>
                      <td className={`${TD} font-mono text-amber-300`}>{row.stoppedAtSessions}</td>
                      <td className={`${TD} font-mono text-cyan-300`}>{row.liveAtSessions}</td>
                      <td className={`${TD} font-mono text-neutral-400`}>
                        {row.completedSessions > 0 ? fmtDuration(row.medianTimeS) : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Section>

        <Section title="Goals reached in session" note="Colony milestones celebrated during play.">
          {stats.goalCounts.length === 0 ? (
            <Empty label="No goal milestones recorded yet." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[22rem] text-left text-sm">
                <thead className="text-xs uppercase text-neutral-500">
                  <tr>
                    <th className={TH}>Goal ID</th>
                    <th className={TH}>Sessions</th>
                    <th className={TH}>Median time</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.goalCounts.map((row) => (
                    <tr key={row.goalId} className="border-t border-neutral-800">
                      <td className={`${TD} font-mono text-neutral-200`}>{row.goalId}</td>
                      <td className={`${TD} font-mono`}>{row.sessions}</td>
                      <td className={`${TD} font-mono text-neutral-400`}>
                        {fmtDuration(row.medianTimeS)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Section>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Section title="Session end reasons" note="live = single-session heartbeat upsert.">
          <CountList rows={stats.byEndReason} />
        </Section>
        <Section title="Playthrough mode">
          <CountList rows={stats.byMode} />
        </Section>
        <Section title="Player locales">
          <CountList rows={stats.byLocale} />
        </Section>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Section title="Top placed buildings">
          <CountList rows={stats.topPlaced} />
        </Section>
        <Section title="Top demolished / removed">
          <CountList rows={stats.topRemoved} />
        </Section>
        <Section title="Active problem alerts at session end">
          <CountList rows={stats.topAlerts} />
        </Section>
      </div>

      {stats.crashSessions.length > 0 ? (
        <Section
          title="Recent crash sessions"
          note="Sessions recovered after an unclean exit, with final breadcrumbs and scrubbed log tail."
        >
          <div className="space-y-3">
            {stats.crashSessions.slice(0, 10).map((r) => (
              <details
                key={`crash-${r.session_id}`}
                className="rounded-lg border border-red-500/30 bg-red-950/20 p-3 text-sm"
              >
                <summary className="cursor-pointer font-mono text-xs text-red-200">
                  {(r.updated_at || r.received_at)?.slice(0, 16).replace("T", " ")} ·{" "}
                  {r.game_version} · {r.platform?.os} · {r.platform?.gpu} ·{" "}
                  {fmtDuration(r.session?.duration_s ?? 0)} · mode={r.gameplay?.mode ?? "?"}
                </summary>
                <div className="mt-2 space-y-2 text-xs text-neutral-300">
                  {(r.gameplay?.breadcrumbs?.length ?? 0) > 0 ? (
                    <div>
                      <p className="font-semibold text-neutral-400">Last breadcrumbs:</p>
                      <p className="font-mono text-neutral-300">
                        {r.gameplay!.breadcrumbs
                          .slice(-15)
                          .map((b) => `${b.t_s}s:${b.ev}`)
                          .join(" → ")}
                      </p>
                    </div>
                  ) : null}
                  {(r.errors?.prev_crash_log_tail?.length ?? 0) > 0 ? (
                    <div>
                      <p className="font-semibold text-neutral-400">Previous godot.log tail:</p>
                      <pre className="mt-1 overflow-x-auto rounded bg-neutral-950 p-2 text-neutral-400">
                        {r.errors!.prev_crash_log_tail.join("\n")}
                      </pre>
                    </div>
                  ) : null}
                </div>
              </details>
            ))}
          </div>
        </Section>
      ) : null}

      <div className="grid gap-4 md:grid-cols-2">
        <Section title="Reports per day" note="UTC receive date, newest first (last 30 days).">
          <CountList rows={stats.byDay} />
        </Section>
        <Section title="Operating system">
          <CountList rows={stats.byOs} />
        </Section>
        <Section title="GPU vendor">
          <CountList rows={stats.byGpuVendor} />
        </Section>
        <Section title="CPU cores" note="Logical cores reported by the game.">
          <CountList rows={stats.byCores} />
        </Section>
      </div>

      <Section title="GPU adapters" note="Top 20 adapter names in the sample.">
        <CountList rows={stats.byGpu} />
      </Section>

      <Section
        title="Spike channels"
        note={`${stats.totalSpikes} spikes in the sample. Each spike's time above the ${FRAME_BUDGET_MS} ms frame budget is split across its top channels by their share of tracked time.`}
      >
        {stats.channels.length === 0 ? (
          <Empty />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[28rem] text-left text-sm">
              <thead className="text-xs uppercase text-neutral-500">
                <tr>
                  <th className={TH}>Channel</th>
                  <th className={TH}>Weighted excess ms</th>
                  <th className={TH}>Share</th>
                  <th className={TH}>In spikes</th>
                </tr>
              </thead>
              <tbody>
                {stats.channels.map((c) => (
                  <tr key={c.channel} className="border-t border-neutral-800">
                    <td className={`${TD} font-mono text-neutral-300`}>{c.channel}</td>
                    <td className={`${TD} font-mono`}>{fmt(c.excessMs, 0)}</td>
                    <td className={`${TD} font-mono`}>{fmt(100 * c.share, 1)}%</td>
                    <td className={`${TD} font-mono`}>{c.spikes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <div className="grid gap-4 xl:grid-cols-2">
        <Section title="Spikes by colony size" note="Colonists at the moment of the spike.">
          <BucketTable label="Colonists" rows={stats.bySize} />
        </Section>
        <Section title="Spikes by sim speed">
          <BucketTable label="Speed" rows={stats.bySpeed} />
        </Section>
      </div>

      <Section title="Recent sessions" note="Newest 50. Expand a row for breadcrumbs and errors.">
        {stats.recent.length === 0 ? (
          <Empty />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[52rem] text-left text-sm">
              <thead className="text-xs uppercase text-neutral-500">
                <tr>
                  <th className={`${TH} whitespace-nowrap`}>Updated (UTC)</th>
                  <th className={`${TH} whitespace-nowrap`}>End</th>
                  <th className={TH}>Mode / Day</th>
                  <th className={TH}>OS / Ver</th>
                  <th className={`${TH} whitespace-nowrap`}>Time</th>
                  <th className={`${TH} whitespace-nowrap`}>p50 / p99</th>
                  <th className={`${TH} whitespace-nowrap`}>Err</th>
                  <th className={`${TH} whitespace-nowrap`}>Col</th>
                  <th className={TH}>Breadcrumbs</th>
                </tr>
              </thead>
              <tbody>
                {stats.recent.map((r) => {
                  const errCount =
                    (r.errors?.diag_errors?.length ?? 0) +
                    (r.errors?.engine_errors?.filter((e) => e.type !== "warning").length ?? 0);
                  const crumbs = r.gameplay?.breadcrumbs ?? [];
                  return (
                    <tr key={`${r.session_id}-${r.received_at}`} className="border-t border-neutral-800">
                      <td className={`${TD} font-mono text-xs text-neutral-300`}>
                        {(r.updated_at || r.received_at)?.slice(0, 16).replace("T", " ")}
                      </td>
                      <td className={TD}>
                        <span
                          className={`rounded px-1.5 py-0.5 text-xs font-medium ${
                            r.session?.end_reason === "recovered_after_crash"
                              ? "bg-red-500/20 text-red-200"
                              : r.session?.end_reason === "live"
                                ? "bg-cyan-500/20 text-cyan-200"
                                : "bg-neutral-800 text-neutral-300"
                          }`}
                        >
                          {r.session?.end_reason || "quit"}
                        </span>
                      </td>
                      <td className={`${TD} text-xs`}>
                        {r.gameplay?.mode ?? "v1"}
                        {r.gameplay?.day_end ? ` · d${r.gameplay.day_end}` : ""}
                        {r.gameplay?.tutorial?.step_id ? ` (${r.gameplay.tutorial.step_id})` : ""}
                      </td>
                      <td className={`${TD} text-xs`}>
                        {[r.platform?.os, r.platform?.os_version].filter(Boolean).join(" ") || "—"} ·{" "}
                        {r.game_version || "—"}
                      </td>
                      <td className={`${TD} font-mono text-xs`}>
                        {fmtDuration(r.session?.duration_s ?? 0)}
                      </td>
                      <td className={`${TD} font-mono text-xs`}>
                        {fmt(r.frames?.p50_ms ?? 0)} / {fmt(r.frames?.p99_ms ?? 0)} ms
                      </td>
                      <td className={`${TD} font-mono text-xs ${errCount > 0 ? "text-red-300" : "text-neutral-500"}`}>
                        {errCount}
                      </td>
                      <td className={`${TD} font-mono text-xs`}>{r.peak?.colonists ?? 0}</td>
                      <td className={`${TD} max-w-[16rem] text-xs text-neutral-400`}>
                        {crumbs.length > 0 ? (
                          <details>
                            <summary className="cursor-pointer truncate">
                              {crumbs.slice(-2).map((b) => b.ev).join(" → ")}
                            </summary>
                            <p className="mt-1 break-words font-mono text-[11px] text-neutral-300">
                              {crumbs.map((b) => `${b.t_s}s:${b.ev}`).join(" → ")}
                            </p>
                          </details>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Section>
    </div>
  );
}
