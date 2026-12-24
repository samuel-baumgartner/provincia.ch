import { redirect } from "next/navigation";
import { isAdminAuthed } from "@/lib/admin-auth";
import { getPlaySessions, parseOriginFilter, type PlaySession } from "@/lib/perf-reports";
import { getPlayDays, type PlayDay } from "@/lib/play-page-stats";
import OriginTabs from "../OriginTabs";
import { markInstall } from "./actions";

export const dynamic = "force-dynamic";

const LIVE_MS = 4 * 60 * 1000; // the game reports every 3 minutes at the latest
const BOX = "rounded-xl border border-neutral-800 bg-neutral-900/50";

const time = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Zurich",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});
const at = (iso: string | undefined) => (iso && !Number.isNaN(Date.parse(iso)) ? time.format(new Date(iso)) : "?");

function span(seconds: number): string {
  const s = Math.round(seconds);
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m ${s % 60}s`;
  return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
}

const words = (id: string) => id.replaceAll("_", " ").replaceAll(":", ": ");
const list = (counts: Record<string, number> | undefined) =>
  Object.entries(counts ?? {})
    .sort((a, b) => b[1] - a[1])
    .map(([id, n]) => `${n} ${words(id)}`)
    .join(", ");
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const lastSeen = (s: PlaySession) => s.updated_at || s.received_at;

/** Seconds in a colony, and those of them with the game not paused. */
function colonyTime(s: PlaySession) {
  const bySpeed = s.session?.sim_s_by_speed ?? {};
  const total = sum(Object.values(bySpeed));
  return { total, running: total - (bySpeed["0"] ?? 0) };
}

function device(s: PlaySession): string {
  const p = s.platform;
  if (p?.os === "Web") return p.os_version || "Browser (device not recorded)";
  return [p?.os, p?.os_version].filter(Boolean).join(" ") || "Unknown device";
}

function ending(s: PlaySession, now: number): string {
  if (s.session?.end_reason === "quit") return "Quit normally";
  if (s.session?.end_reason === "recovered_after_crash") return "Crashed, or was closed without quitting";
  return now - Date.parse(lastSeen(s)) < LIVE_MS ? "Playing now" : "No goodbye: closed the page or the game";
}

function tutorial(s: PlaySession): string {
  const t = s.gameplay?.tutorial;
  if (!t || !s.gameplay?.ever_in_colony) return "Not reached";
  const steps = t.steps_completed ?? [];
  const last = steps.at(-1);
  if (t.completed) {
    return steps.length > 0 ? `Finished after ${span(last!.t_s)}, ${steps.length} steps` : "Already finished or skipped";
  }
  if (!t.active) return "Not active";
  return `Stopped at "${words(t.step_id)}", ${steps.length} steps done`;
}

function Fact({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-neutral-500">{name}</dt>
      <dd className="mt-0.5 break-words text-sm text-neutral-200">{children || "Nothing"}</dd>
    </div>
  );
}

function Session({ s, now }: { s: PlaySession; now: number }) {
  const g = s.gameplay;
  const colony = colonyTime(s);
  const battles = g?.actions?.battles;
  const errors = [
    ...(s.errors?.diag_errors ?? []),
    ...(s.errors?.engine_errors ?? []).filter((e) => e.type !== "warning"),
  ];
  const speeds = Object.entries(s.session?.sim_s_by_speed ?? {})
    .sort((a, b) => Number(a[0]) - Number(b[0]))
    .map(([speed, seconds]) => `${speed === "0" ? "paused" : `${speed}×`} ${span(seconds)}`)
    .join(", ");
  return (
    <details className="border-t border-neutral-800 first:border-t-0" open>
      <summary className="flex cursor-pointer flex-wrap items-baseline gap-x-4 gap-y-1 py-3 text-sm">
        <span className="font-semibold text-neutral-100">{at(s.session?.started_utc || s.received_at)}</span>
        <span className="font-mono text-cyan-200">{span(s.session?.duration_s ?? 0)}</span>
        <span className="text-neutral-400">
          {g?.ever_in_colony ? `day ${g.day_start} to ${g.day_end}` : "title screen only"}
        </span>
        <span className="text-neutral-400">{ending(s, now)}</span>
      </summary>
      <dl className="grid gap-x-6 gap-y-3 pb-4 sm:grid-cols-2 xl:grid-cols-3">
        <Fact name="Game open">
          {span(s.session?.duration_s ?? 0)}, last sign of life {at(lastSeen(s))}
        </Fact>
        <Fact name="In a colony">
          {colony.total > 0 ? `${span(colony.total)}, ${span(colony.running)} of it not paused` : "Never"}
        </Fact>
        <Fact name="Speeds used">{speeds}</Fact>
        <Fact name="Started with">
          {g?.started_new_game ? "A new game" : g?.resumed_save ? "A saved colony" : "Did not start a game"}
        </Fact>
        <Fact name="Tutorial">{tutorial(s)}</Fact>
        <Fact name="Goals reached">
          {(g?.goals?.completed_in_session ?? []).map((x) => `${words(x.id)} (${span(x.t_s)})`).join(", ")}
        </Fact>
        <Fact name="Built">{list(g?.actions?.placed)}</Fact>
        <Fact name="Removed">{list(g?.actions?.removed)}</Fact>
        <Fact name="Battles">
          {battles?.started ? `${battles.started} fought, ${battles.won} won, ${battles.lost} lost` : "None"}
        </Fact>
        <Fact name="Colony at the end">
          {g?.ever_in_colony
            ? `${g.colony_end?.colonists ?? 0} colonists, most soldiers ${s.peak?.soldiers ?? 0}, ${g.season_end}`
            : "None"}
        </Fact>
        <Fact name="Goods at the end">{list(g?.colony_end?.resources)}</Fact>
        <Fact name="Problems at the end">
          {(g?.colony_end?.alerts ?? []).map((a) => `${a.count} ${words(a.id)}`).join(", ")}
        </Fact>
        <Fact name="Smoothness">
          {s.frames?.p50_ms > 0
            ? `${Math.round(1000 / s.frames.p50_ms)} fps typical, ${s.frames.over_100ms} hitches over 0.1 s`
            : "Unknown"}
        </Fact>
        <Fact name="Screen">
          {s.display?.resolution?.join(" × ") ?? "Unknown"}, {s.display?.preset} graphics
        </Fact>
        <Fact name="Loading a colony">{s.boot_ms > 0 ? span(s.boot_ms / 1000) : "Did not load one"}</Fact>
      </dl>
      {errors.length > 0 ? (
        <details className="mb-3 text-xs text-neutral-400">
          <summary className="cursor-pointer text-amber-200">{errors.length} kinds of errors</summary>
          <ul className="mt-2 space-y-1">
            {errors.map((e, i) => (
              <li key={i} className="break-words font-mono">
                {e.count}× {e.msg}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {(g?.breadcrumbs?.length ?? 0) > 0 ? (
        <details className="mb-4 text-xs text-neutral-400">
          <summary className="cursor-pointer hover:text-neutral-200">
            Timeline (last {g!.breadcrumbs.length} events)
          </summary>
          <ol className="mt-2 columns-1 gap-6 font-mono sm:columns-2">
            {g!.breadcrumbs.map((b, i) => (
              <li key={i}>
                <span className="text-neutral-500">{span(b.t_s)}</span> {words(b.ev)}
              </li>
            ))}
          </ol>
        </details>
      ) : null}
    </details>
  );
}

function Player({ sessions, now }: { sessions: PlaySession[]; now: number }) {
  const s = sessions[0];
  const p = s.platform;
  const hardware = [p?.cpu, p?.cpu_cores && `${p.cpu_cores} cores`, p?.ram_mb && `${Math.round(p.ram_mb / 1024)} GB`, p?.gpu]
    .filter(Boolean)
    .join(", ");
  const ours = s.origin !== "player";
  return (
    <section className={`${BOX} px-5 pt-5`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-semibold">
            {device(s)}{" "}
            <span className={`ml-1 text-xs font-medium ${ours ? "text-amber-200" : "text-emerald-200"}`}>
              {s.origin === "test" ? "Automated test" : ours ? "Us" : "Player"}
            </span>
          </h2>
          <p className="mt-1 break-words text-xs text-neutral-500">
            {hardware} · language {s.gameplay?.locale || "?"} · install{" "}
            <span className="font-mono">{s.install_id.slice(0, 8)}</span>
          </p>
          <p className="mt-1 text-sm text-neutral-300">
            {sessions.length} {sessions.length === 1 ? "session" : "sessions"},{" "}
            {span(sum(sessions.map((x) => x.session?.duration_s ?? 0)))} open,{" "}
            {span(sum(sessions.map((x) => colonyTime(x).running)))} actively played
          </p>
        </div>
        <form action={markInstall}>
          <input type="hidden" name="install" value={s.install_id} />
          <input type="hidden" name="label" value={ours ? "player" : "team"} />
          <button className="rounded-lg border border-neutral-700 px-3 py-1.5 text-xs text-neutral-300 transition hover:border-neutral-500 hover:text-white">
            {ours ? "This is a player" : "This is us"}
          </button>
        </form>
      </div>
      <div className="mt-3 border-t border-neutral-800">
        {sessions.map((x) => (
          <Session key={x.session_id} s={x} now={now} />
        ))}
      </div>
    </section>
  );
}

function PlayPage({ days }: { days: PlayDay[] }) {
  const cell = (d: PlayDay, event: string) => {
    const phone = d.counts[`${event}:phone`] ?? 0;
    const computer = d.counts[`${event}:computer`] ?? 0;
    return (
      <td className="py-2 pr-4">
        {phone + computer} <span className="text-xs text-neutral-500">({phone} phone)</span>
      </td>
    );
  };
  return (
    <section className={`${BOX} p-5`}>
      <h2 className="font-semibold">provincia.ch/play</h2>
      <p className="mt-1 text-xs text-neutral-500">
        Page opened, Play tapped (phones only, computers start by themselves), and colony reached. Includes our own
        visits. Last 30 days, UTC.
      </p>
      {days.length === 0 ? (
        <p className="mt-3 text-sm text-neutral-500">No visits counted yet.</p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[28rem] text-left text-sm">
            <thead className="text-xs text-neutral-500">
              <tr>
                {["Day", "Opened", "Play tapped", "Colony reached"].map((h) => (
                  <th key={h} className="py-2 pr-4 font-medium">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {days.map((d) => (
                <tr key={d.day} className="border-t border-neutral-800">
                  <td className="py-2 pr-4 font-mono text-neutral-300">{d.day}</td>
                  {cell(d, "visit")}
                  {cell(d, "start")}
                  {cell(d, "colony")}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

const requestTime = () => Date.now();

export default async function AdminPlayersPage({ searchParams }: PageProps<"/admin/players">) {
  if (!(await isAdminAuthed())) redirect("/admin");
  const filter = parseOriginFilter((await searchParams).show);
  const [{ sessions, origins, error }, days] = await Promise.all([
    getPlaySessions(filter),
    getPlayDays().catch((): PlayDay[] => []),
  ]);
  const now = requestTime();
  const installs = new Map<string, PlaySession[]>();
  for (const s of sessions) installs.set(s.install_id, [...(installs.get(s.install_id) ?? []), s]);
  const cards: [string, string | number, string][] = [
    ["Devices", installs.size, `${[...installs.values()].filter((x) => x.length > 1).length} came back`],
    ["Sessions", sessions.length, `${sessions.filter((s) => s.gameplay?.ever_in_colony).length} reached a colony`],
    ["Game open", span(sum(sessions.map((s) => s.session?.duration_s ?? 0))), "all sessions together"],
    ["Actively played", span(sum(sessions.map((s) => colonyTime(s).running))), "in a colony, not paused"],
  ];

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold">Players</h1>
        <p className="mt-1 text-sm text-neutral-400">
          Every play session from the browser, computers and phones. Times are Swiss time. Reports are on by default;
          players who switch them off do not appear, and sessions under about 45 seconds are often missing.
        </p>
      </header>
      <OriginTabs path="/admin/players" active={filter} origins={origins} />
      {error ? <p className="text-sm text-red-200">Could not read the sessions: {error}</p> : null}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map(([name, value, note]) => (
          <div key={name} className={`${BOX} p-4`}>
            <p className="text-xs text-neutral-500">{name}</p>
            <p className="mt-1 text-2xl font-bold">{value}</p>
            <p className="mt-1 text-xs text-neutral-500">{note}</p>
          </div>
        ))}
      </div>
      <PlayPage days={days} />
      {[...installs.values()].slice(0, 100).map((group) => (
        <Player key={group[0].install_id} sessions={group} now={now} />
      ))}
      {sessions.length === 0 && !error ? <p className="text-sm text-neutral-500">No sessions here yet.</p> : null}
    </div>
  );
}
