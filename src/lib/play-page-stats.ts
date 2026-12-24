import { perfStorageMode, upstashPipeline } from "@/lib/perf-reports";

/** Anonymous daily counts of what happens on /play, before the game itself can report. */
export const PLAY_EVENTS = ["visit", "start", "colony"] as const;
export type PlayEvent = (typeof PLAY_EVENTS)[number];
export type PlayDevice = "phone" | "computer";
export type PlayDay = { day: string; counts: Record<string, number> };

const KEEP_S = 400 * 24 * 60 * 60;
const dayKey = (day: string) => `play:events:${day}`;
const globalForPlay = globalThis as unknown as { __provinciaPlay?: Map<string, Record<string, number>> };
/** `next dev` only. */
const memory = () => (globalForPlay.__provinciaPlay ??= new Map());

export const isPlayEvent = (value: string): value is PlayEvent =>
  (PLAY_EVENTS as readonly string[]).includes(value);

export async function countPlayEvent(event: PlayEvent, device: PlayDevice): Promise<void> {
  const day = new Date().toISOString().slice(0, 10);
  const field = `${event}:${device}`;
  const mode = perfStorageMode();
  if (mode === "memory") {
    const counts = memory().get(day) ?? {};
    counts[field] = (counts[field] ?? 0) + 1;
    memory().set(day, counts);
  } else if (mode === "redis") {
    await upstashPipeline([
      ["HINCRBY", dayKey(day), field, 1],
      ["EXPIRE", dayKey(day), KEEP_S],
    ]);
  }
}

/** Newest first; days without a visit are left out. */
export async function getPlayDays(dayCount = 30): Promise<PlayDay[]> {
  const days = Array.from({ length: dayCount }, (_, i) =>
    new Date(Date.now() - i * 86_400_000).toISOString().slice(0, 10),
  );
  const mode = perfStorageMode();
  if (mode === "unavailable") return [];
  const replies =
    mode === "memory"
      ? days.map((day) => Object.entries(memory().get(day) ?? {}).flat())
      : await upstashPipeline(days.map((day) => ["HGETALL", dayKey(day)]));
  return days
    .map((day, i) => {
      const flat = Array.isArray(replies[i]) ? (replies[i] as unknown[]) : [];
      const counts: Record<string, number> = {};
      for (let at = 0; at + 1 < flat.length; at += 2) counts[String(flat[at])] = Number(flat[at + 1]) || 0;
      return { day, counts };
    })
    .filter(({ counts }) => Object.keys(counts).length > 0);
}
