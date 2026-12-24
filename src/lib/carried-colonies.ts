import { hashClientIp, PerfStorageError, perfStorageMode, upstashPipeline } from "@/lib/perf-reports";

/**
 * Colonies on their way from one device to another ("Continue on another device" in the game).
 *
 * The game encrypts a colony before it sends it. The key comes from the code the player carries over,
 * and that code never reaches this server: it only sees `id`, a hash of it. Redis forgets a colony
 * after a day. The limits keep the shared database small.
 */

export const CARRY_MAX_BYTES = 700 * 1024;
const KEEP_S = 24 * 60 * 60;
const MAX_PER_DAY = 400;
const RATE_WINDOW_S = 60 * 60;
const RATE_LIMITS = { put: 20, get: 60 } as const;

const colonyKey = (id: string) => `carry:colony:${id}`;

export const isCarryId = (id: string) => /^[0-9a-f]{64}$/.test(id);

type Kept = { value: string; expiresAt: number };
const globalForCarry = globalThis as unknown as { __provinciaCarry?: Map<string, Kept> };
/** `next dev` only. */
const memory = () => (globalForCarry.__provinciaCarry ??= new Map());

function requireStorage() {
  const mode = perfStorageMode();
  if (mode === "unavailable") throw new PerfStorageError("storage unavailable");
  return mode;
}

export async function withinRateLimit(kind: keyof typeof RATE_LIMITS, ip: string): Promise<boolean> {
  if (requireStorage() === "memory") return true;
  const key = `carry:rl:${kind}:${hashClientIp(ip)}`;
  const [count] = await upstashPipeline([
    ["INCR", key],
    ["EXPIRE", key, RATE_WINDOW_S, "NX"],
  ]);
  return Number(count) <= RATE_LIMITS[kind];
}

export type StoreResult = "stored" | "taken" | "full";

export async function storeColony(id: string, bytes: Uint8Array): Promise<StoreResult> {
  const value = Buffer.from(bytes).toString("base64");
  if (requireStorage() === "memory") {
    if (memory().has(id)) return "taken";
    memory().set(id, { value, expiresAt: Date.now() + KEEP_S * 1000 });
    return "stored";
  }
  const day = `carry:count:${new Date().toISOString().slice(0, 10)}`;
  const [count] = await upstashPipeline([
    ["INCR", day],
    ["EXPIRE", day, KEEP_S * 2, "NX"],
  ]);
  if (Number(count) > MAX_PER_DAY) return "full";
  const [reply] = await upstashPipeline([["SET", colonyKey(id), value, "EX", KEEP_S, "NX"]]);
  return reply === "OK" ? "stored" : "taken";
}

export async function readColony(id: string): Promise<Buffer | null> {
  let value: string | null;
  if (requireStorage() === "memory") {
    const kept = memory().get(id);
    value = kept && kept.expiresAt > Date.now() ? kept.value : null;
  } else {
    value = (await upstashPipeline([["GET", colonyKey(id)]]))[0] as string | null;
  }
  return value ? Buffer.from(value, "base64") : null;
}
