import { redirect } from "next/navigation";
import { isAdminAuthed } from "@/lib/admin-auth";
import {
  FRAME_BUDGET_MS,
  getPerfStats,
  over50PerMinute,
  type CountRow,
  type SpikeBucketRow,
} from "@/lib/perf-reports";
import { StatusBadge } from "../AdminShell";

export const dynamic = "force-dynamic";

const fmt = (n: number, digits = 1) =>
  Number.isFinite(n) ? n.toLocaleString("en-US", { maximumFractionDigits: digits }) : "—";

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-neutral-800 bg-neutral-900/50 p-5">
      <h2 className="font-semibold">{title}</h2>
      {note ? <p className="mt-1 text-xs text-neutral-500">{note}</p> : null}
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Empty() {
  return <p className="text-sm text-neutral-500">No reports yet.</p>;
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
const TD = "py-2 pr-4";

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

export default async function AdminPerformancePage() {
  if (!(await isAdminAuthed())) redirect("/admin");

  const stats = await getPerfStats();
  const modeLabel =
    stats.mode === "redis"
      ? "Upstash Redis"
      : stats.mode === "memory"
        ? "In-memory (local dev only)"
        : "Upstash not configured";

  return (
    <div className="space-y-6">
      <header>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold">Performance</h1>
          <StatusBadge status={stats.mode === "redis" ? "active" : "setup"} label={modeLabel} />
        </div>
        <p className="mt-1 text-sm text-neutral-400">
          Anonymous per-session reports the game posts to{" "}
          <code className="text-cyan-200">/api/perf-report</code> (schema v1). Totals, days, OS and
          GPU vendor are all-time counters; everything else is computed from the newest{" "}
          {stats.sampleSize} stored reports.
        </p>
      </header>

      {stats.mode === "unavailable" ? (
        <div className="rounded-xl border border-amber-500/30 bg-amber-950/30 p-5 text-sm text-amber-100/90">
          Set <code className="text-amber-200">UPSTASH_REDIS_REST_URL</code> and{" "}
          <code className="text-amber-200">UPSTASH_REDIS_REST_TOKEN</code>. Until then the endpoint
          answers 503 and the game drops its reports.
        </div>
      ) : null}
      {stats.error ? (
        <div className="rounded-xl border border-red-500/30 bg-red-950/30 p-5 text-sm text-red-100/90">
          Could not read reports: {stats.error}
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-neutral-800 bg-neutral-900/50 p-4">
          <p className="text-xs uppercase tracking-wide text-neutral-500">Reports (all time)</p>
          <p className="mt-1 text-3xl font-bold">{stats.total}</p>
          <p className="mt-1 text-xs text-neutral-500">{stats.storedCount} stored</p>
        </div>
        <div className="rounded-xl border border-neutral-800 bg-neutral-900/50 p-4">
          <p className="text-xs uppercase tracking-wide text-neutral-500">Median p50</p>
          <p className="mt-1 text-3xl font-bold">{fmt(stats.acrossReports.p50.p50)} ms</p>
          <p className="mt-1 text-xs text-neutral-500">p90 of reports {fmt(stats.acrossReports.p50.p90)} ms</p>
        </div>
        <div className="rounded-xl border border-neutral-800 bg-neutral-900/50 p-4">
          <p className="text-xs uppercase tracking-wide text-neutral-500">Median p99</p>
          <p className="mt-1 text-3xl font-bold">{fmt(stats.acrossReports.p99.p50)} ms</p>
          <p className="mt-1 text-xs text-neutral-500">p90 of reports {fmt(stats.acrossReports.p99.p90)} ms</p>
        </div>
        <div className="rounded-xl border border-neutral-800 bg-neutral-900/50 p-4">
          <p className="text-xs uppercase tracking-wide text-neutral-500">&gt;50 ms / min</p>
          <p className="mt-1 text-3xl font-bold">{fmt(stats.acrossReports.over50PerMin.p50, 2)}</p>
          <p className="mt-1 text-xs text-neutral-500">
            p90 of reports {fmt(stats.acrossReports.over50PerMin.p90, 2)}
          </p>
        </div>
      </div>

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

      {stats.sizeSpeedMatrix.sizes.length > 0 ? (
        <Section title="Spike count: colony size × sim speed">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[28rem] text-left text-sm">
              <thead className="text-xs uppercase text-neutral-500">
                <tr>
                  <th className={TH}>Colonists</th>
                  {stats.sizeSpeedMatrix.speeds.map((s) => (
                    <th key={s} className={TH}>
                      {s}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {stats.sizeSpeedMatrix.sizes.map((size) => (
                  <tr key={size} className="border-t border-neutral-800">
                    <td className={`${TD} text-neutral-300`}>{size}</td>
                    {stats.sizeSpeedMatrix.speeds.map((speed) => (
                      <td key={speed} className={`${TD} font-mono`}>
                        {stats.sizeSpeedMatrix.counts[`${size}|${speed}`] ?? 0}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      ) : null}

      <Section title="Recent reports" note="Newest 50. Times are frame times in ms.">
        {stats.recent.length === 0 ? (
          <Empty />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[60rem] text-left text-sm">
              <thead className="text-xs uppercase text-neutral-500">
                <tr>
                  <th className={TH}>Received (UTC)</th>
                  <th className={TH}>Version</th>
                  <th className={TH}>OS</th>
                  <th className={TH}>GPU</th>
                  <th className={TH}>Cores</th>
                  <th className={TH}>Minutes</th>
                  <th className={TH}>p50</th>
                  <th className={TH}>p99</th>
                  <th className={TH}>Max</th>
                  <th className={TH}>&gt;50 ms/min</th>
                  <th className={TH}>Spikes</th>
                  <th className={TH}>Peak colonists</th>
                </tr>
              </thead>
              <tbody>
                {stats.recent.map((r) => {
                  const perMin = over50PerMinute(r);
                  return (
                    <tr key={`${r.session_id}-${r.received_at}`} className="border-t border-neutral-800">
                      <td className={`${TD} font-mono text-neutral-300`}>
                        {r.received_at?.slice(0, 16).replace("T", " ")}
                      </td>
                      <td className={`${TD} font-mono`}>
                        {r.game_version || "—"}
                        {r.build && r.build !== "release" ? (
                          <span className="text-neutral-500"> ({r.build})</span>
                        ) : null}
                      </td>
                      <td className={TD}>{r.platform?.os || "—"}</td>
                      <td className={`${TD} max-w-[14rem] truncate`} title={r.platform?.gpu}>
                        {r.platform?.gpu || "—"}
                      </td>
                      <td className={`${TD} font-mono`}>{r.platform?.cpu_cores || "—"}</td>
                      <td className={`${TD} font-mono`}>{fmt((r.session?.duration_s ?? 0) / 60, 0)}</td>
                      <td className={`${TD} font-mono`}>{fmt(r.frames?.p50_ms ?? 0)}</td>
                      <td className={`${TD} font-mono`}>{fmt(r.frames?.p99_ms ?? 0)}</td>
                      <td className={`${TD} font-mono`}>{fmt(r.frames?.max_ms ?? 0, 0)}</td>
                      <td className={`${TD} font-mono`}>{perMin === null ? "—" : fmt(perMin, 2)}</td>
                      <td className={`${TD} font-mono`}>{r.spikes?.length ?? 0}</td>
                      <td className={`${TD} font-mono`}>{r.peak?.colonists ?? 0}</td>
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
