import { createHash } from "node:crypto";
import {
  gpuVendorBucket,
  osBucket,
  type PerfReport,
  type StoredPerfReport,
} from "@/lib/perf-report-schema";

/**
 * Storage for anonymous game performance reports.
 *
 * Production uses Upstash Redis over its REST API. When the Upstash env vars are
 * missing outside production, an in-memory store is used so local tests never touch
 * the production database; in production without them the store is "unavailable".
 */

export const PERF_RATE_LIMIT_PER_HOUR = 30;
const RATE_WINDOW_S = 60 * 60;
const MAX_STORED_REPORTS = 5000;
/** Reports read back for the admin page aggregates (newest first). */
const ADMIN_SAMPLE_SIZE = 1000;
const LRANGE_CHUNK = 250;

const KEY_REPORTS = "perf:reports";
const KEY_TOTAL = "perf:total";
const KEY_BY_DAY = "perf:by_day";
const KEY_BY_OS = "perf:by_os";
const KEY_BY_GPU_VENDOR = "perf:by_gpu_vendor";
const rateKey = (hash: string) => `perf:rl:${hash}`;
const sessionKey = (sessionId: string) => `perf:sess:${sessionId}`;
/** A retried upload of the same session within this window is accepted but not stored again. */
const SESSION_DEDUPE_S = 60 * 60 * 48;

export type PerfStorageMode = "redis" | "memory" | "unavailable";

export class PerfStorageError extends Error {}

function upstashConfigured(): boolean {
  return Boolean(
    process.env.UPSTASH_REDIS_REST_URL?.trim() && process.env.UPSTASH_REDIS_REST_TOKEN?.trim(),
  );
}

export function perfStorageMode(): PerfStorageMode {
  if (upstashConfigured()) return "redis";
  if (process.env.NODE_ENV !== "production") return "memory";
  return "unavailable";
}

// ---------------------------------------------------------------- Upstash REST

type UpstashReply = { result?: unknown; error?: string };

async function upstashPipeline(commands: (string | number)[][]): Promise<unknown[]> {
  const base = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!base || !token) throw new PerfStorageError("Upstash not configured");

  const res = await fetch(`${base}/pipeline`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(commands.map((c) => c.map(String))),
    cache: "no-store",
  });
  if (!res.ok) throw new PerfStorageError(`Upstash pipeline HTTP ${res.status}`);

  const json = (await res.json()) as UpstashReply[];
  if (!Array.isArray(json)) throw new PerfStorageError("Upstash pipeline: bad reply");
  return json.map((r) => {
    if (r.error) throw new PerfStorageError(`Upstash: ${r.error.slice(0, 120)}`);
    return r.result ?? null;
  });
}

// ---------------------------------------------------------------- In-memory (dev only)

type MemoryStore = {
  reports: string[];
  total: number;
  byDay: Map<string, number>;
  byOs: Map<string, number>;
  byGpuVendor: Map<string, number>;
  rate: Map<string, { count: number; expiresAt: number }>;
  sessions: Map<string, number>;
};

const globalForPerf = globalThis as unknown as { __provinciaPerfMemory?: MemoryStore };

function memory(): MemoryStore {
  if (!globalForPerf.__provinciaPerfMemory) {
    globalForPerf.__provinciaPerfMemory = {
      reports: [],
      total: 0,
      byDay: new Map(),
      byOs: new Map(),
      byGpuVendor: new Map(),
      rate: new Map(),
      sessions: new Map(),
    };
  }
  return globalForPerf.__provinciaPerfMemory;
}

function bump(map: Map<string, number>, key: string) {
  map.set(key, (map.get(key) ?? 0) + 1);
}

// ---------------------------------------------------------------- Rate limiting

function ipSalt(): string {
  const explicit = process.env.PERF_REPORT_IP_SALT?.trim();
  if (explicit) return explicit;
  // Fallback: derive a stable secret from the Redis token so hashes are not guessable
  // even when the dedicated salt is unset. Never stored or logged.
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim() ?? "";
  return createHash("sha256").update(`provincia-perf-ip-salt:${token}`).digest("hex");
}

/** Salted SHA-256 of the client IP; the raw IP is never stored. */
export function hashClientIp(ip: string): string {
  return createHash("sha256").update(`${ipSalt()}:${ip}`).digest("hex").slice(0, 32);
}

export type RateLimitResult = { allowed: boolean; count: number; retryAfterS: number };

/** Fixed one-hour window counter keyed by the salted IP hash (TTL ≤ 1 hour). */
export async function hitPerfRateLimit(ipHash: string): Promise<RateLimitResult> {
  const mode = perfStorageMode();
  if (mode === "unavailable") throw new PerfStorageError("storage unavailable");

  if (mode === "memory") {
    const now = Date.now();
    const store = memory().rate;
    for (const [k, v] of store) if (v.expiresAt <= now) store.delete(k);
    const entry = store.get(ipHash) ?? { count: 0, expiresAt: now + RATE_WINDOW_S * 1000 };
    entry.count += 1;
    store.set(ipHash, entry);
    return {
      allowed: entry.count <= PERF_RATE_LIMIT_PER_HOUR,
      count: entry.count,
      retryAfterS: Math.max(1, Math.ceil((entry.expiresAt - now) / 1000)),
    };
  }

  const key = rateKey(ipHash);
  const [countRaw, ttlRaw] = await upstashPipeline([
    ["INCR", key],
    ["TTL", key],
  ]);
  const count = Number(countRaw) || 0;
  let ttl = Number(ttlRaw);
  if (!(ttl > 0)) {
    await upstashPipeline([["EXPIRE", key, RATE_WINDOW_S]]);
    ttl = RATE_WINDOW_S;
  }
  return { allowed: count <= PERF_RATE_LIMIT_PER_HOUR, count, retryAfterS: ttl };
}

// ---------------------------------------------------------------- Store

/** Stores the report; returns false when this session was already stored (client retry). */
export async function storePerfReport(report: PerfReport): Promise<boolean> {
  const mode = perfStorageMode();
  if (mode === "unavailable") throw new PerfStorageError("storage unavailable");

  const receivedAt = new Date().toISOString();
  const stored: StoredPerfReport = { ...report, received_at: receivedAt };
  const json = JSON.stringify(stored);
  const day = receivedAt.slice(0, 10);
  const os = osBucket(report.platform.os);
  const vendor = gpuVendorBucket(report.platform.gpu_vendor, report.platform.gpu);

  if (mode === "memory") {
    const m = memory();
    const now = Date.now();
    for (const [k, exp] of m.sessions) if (exp <= now) m.sessions.delete(k);
    if (m.sessions.has(report.session_id)) return false;
    m.sessions.set(report.session_id, now + SESSION_DEDUPE_S * 1000);
    m.reports.unshift(json);
    if (m.reports.length > MAX_STORED_REPORTS) m.reports.length = MAX_STORED_REPORTS;
    m.total += 1;
    bump(m.byDay, day);
    bump(m.byOs, os);
    bump(m.byGpuVendor, vendor);
    return true;
  }

  const [fresh] = await upstashPipeline([
    ["SET", sessionKey(report.session_id), "1", "NX", "EX", SESSION_DEDUPE_S],
  ]);
  if (fresh === null) return false;

  await upstashPipeline([
    ["LPUSH", KEY_REPORTS, json],
    ["LTRIM", KEY_REPORTS, 0, MAX_STORED_REPORTS - 1],
    ["INCR", KEY_TOTAL],
    ["HINCRBY", KEY_BY_DAY, day, 1],
    ["HINCRBY", KEY_BY_OS, os, 1],
    ["HINCRBY", KEY_BY_GPU_VENDOR, vendor, 1],
  ]);
  return true;
}

// ---------------------------------------------------------------- Admin read side

function hashReplyToRecord(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (Array.isArray(raw)) {
    for (let i = 0; i + 1 < raw.length; i += 2) out[String(raw[i])] = Number(raw[i + 1]) || 0;
  } else if (raw && typeof raw === "object") {
    for (const [k, v] of Object.entries(raw)) out[k] = Number(v) || 0;
  }
  return out;
}

type RawPerfData = {
  total: number;
  storedCount: number;
  byDay: Record<string, number>;
  byOs: Record<string, number>;
  byGpuVendor: Record<string, number>;
  sample: StoredPerfReport[];
};

function parseReports(lines: string[]): StoredPerfReport[] {
  const out: StoredPerfReport[] = [];
  for (const line of lines) {
    try {
      out.push(JSON.parse(line) as StoredPerfReport);
    } catch {
      // Skip corrupt entries; the list is append-only from our own endpoint.
    }
  }
  return out;
}

async function readRawPerfData(): Promise<RawPerfData> {
  const mode = perfStorageMode();
  if (mode === "memory") {
    const m = memory();
    return {
      total: m.total,
      storedCount: m.reports.length,
      byDay: Object.fromEntries(m.byDay),
      byOs: Object.fromEntries(m.byOs),
      byGpuVendor: Object.fromEntries(m.byGpuVendor),
      sample: parseReports(m.reports.slice(0, ADMIN_SAMPLE_SIZE)),
    };
  }
  if (mode === "unavailable") {
    return { total: 0, storedCount: 0, byDay: {}, byOs: {}, byGpuVendor: {}, sample: [] };
  }

  const [totalRaw, lenRaw, dayRaw, osRaw, vendorRaw] = await upstashPipeline([
    ["GET", KEY_TOTAL],
    ["LLEN", KEY_REPORTS],
    ["HGETALL", KEY_BY_DAY],
    ["HGETALL", KEY_BY_OS],
    ["HGETALL", KEY_BY_GPU_VENDOR],
  ]);
  const storedCount = Number(lenRaw) || 0;
  const lines: string[] = [];
  const want = Math.min(storedCount, ADMIN_SAMPLE_SIZE);
  // Separate requests keep each REST reply well under Upstash's response size limit.
  for (let start = 0; start < want; start += LRANGE_CHUNK) {
    const stop = Math.min(want, start + LRANGE_CHUNK) - 1;
    const [chunk] = await upstashPipeline([["LRANGE", KEY_REPORTS, start, stop]]);
    if (Array.isArray(chunk)) lines.push(...chunk.map(String));
  }
  return {
    total: Number(totalRaw) || 0,
    storedCount,
    byDay: hashReplyToRecord(dayRaw),
    byOs: hashReplyToRecord(osRaw),
    byGpuVendor: hashReplyToRecord(vendorRaw),
    sample: parseReports(lines),
  };
}

// ---------------------------------------------------------------- Aggregation

/** Frame budget at 60 FPS; spike excess is frame time above this. */
export const FRAME_BUDGET_MS = 16.7;

export type CountRow = { key: string; count: number };
export type ChannelRow = { channel: string; spikes: number; excessMs: number; share: number };
export type SpikeBucketRow = {
  bucket: string;
  spikes: number;
  reports: number;
  medianFrameMs: number;
  worstFrameMs: number;
  excessMs: number;
};
export type Quantiles = { p50: number; p90: number };

export type PerfStats = {
  mode: PerfStorageMode;
  error: string | null;
  total: number;
  storedCount: number;
  sampleSize: number;
  byDay: CountRow[];
  byOs: CountRow[];
  byGpuVendor: CountRow[];
  byGpu: CountRow[];
  byCores: CountRow[];
  acrossReports: { p50: Quantiles; p99: Quantiles; over50PerMin: Quantiles };
  channels: ChannelRow[];
  totalSpikes: number;
  bySize: SpikeBucketRow[];
  bySpeed: SpikeBucketRow[];
  sizeSpeedMatrix: { sizes: string[]; speeds: string[]; counts: Record<string, number> };
  recent: StoredPerfReport[];
};

const SIZE_BUCKETS: { label: string; max: number }[] = [
  { label: "0–24", max: 24 },
  { label: "25–49", max: 49 },
  { label: "50–99", max: 99 },
  { label: "100–199", max: 199 },
  { label: "200–399", max: 399 },
  { label: "400+", max: Number.POSITIVE_INFINITY },
];
const SPEED_BUCKETS = ["paused", "1×", "2×", "5×", "10×", "other"];

export function colonySizeBucket(colonists: number): string {
  return SIZE_BUCKETS.find((b) => colonists <= b.max)?.label ?? "400+";
}

export function simSpeedBucket(speed: number, paused: boolean): string {
  if (paused || speed === 0) return "paused";
  const label = `${speed}×`;
  return SPEED_BUCKETS.includes(label) ? label : "other";
}

/** over_50ms frames per minute of session time, or null without a duration. */
export function over50PerMinute(r: StoredPerfReport): number | null {
  const minutes = (r.session?.duration_s ?? 0) / 60;
  if (!(minutes > 0)) return null;
  return (r.frames?.over_50ms ?? 0) / minutes;
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.round(q * (sorted.length - 1))));
  return sorted[idx];
}

function quantiles(values: number[]): Quantiles {
  const sorted = [...values].sort((a, b) => a - b);
  return { p50: quantile(sorted, 0.5), p90: quantile(sorted, 0.9) };
}

function toRows(record: Record<string, number>, sortByKey = false): CountRow[] {
  const rows = Object.entries(record).map(([key, count]) => ({ key, count }));
  return sortByKey
    ? rows.sort((a, b) => (a.key < b.key ? 1 : -1))
    : rows.sort((a, b) => b.count - a.count);
}

type BucketAcc = { frames: number[]; reports: Set<string>; excess: number };

function bucketRows(order: string[], acc: Map<string, BucketAcc>): SpikeBucketRow[] {
  return order
    .filter((b) => acc.has(b))
    .map((bucket) => {
      const a = acc.get(bucket)!;
      const sorted = [...a.frames].sort((x, y) => x - y);
      return {
        bucket,
        spikes: a.frames.length,
        reports: a.reports.size,
        medianFrameMs: quantile(sorted, 0.5),
        worstFrameMs: sorted[sorted.length - 1] ?? 0,
        excessMs: a.excess,
      };
    });
}

export async function getPerfStats(): Promise<PerfStats> {
  const mode = perfStorageMode();
  let raw: RawPerfData = {
    total: 0,
    storedCount: 0,
    byDay: {},
    byOs: {},
    byGpuVendor: {},
    sample: [],
  };
  let error: string | null = null;
  try {
    raw = await readRawPerfData();
  } catch (err) {
    error = err instanceof Error ? err.message : "read failed";
    console.error("getPerfStats failed", error);
  }

  const gpu: Record<string, number> = {};
  const cores: Record<string, number> = {};
  const p50s: number[] = [];
  const p99s: number[] = [];
  const o50: number[] = [];
  const channels = new Map<string, { spikes: number; excess: number }>();
  const bySize = new Map<string, BucketAcc>();
  const bySpeed = new Map<string, BucketAcc>();
  const matrix: Record<string, number> = {};
  let totalSpikes = 0;

  for (const r of raw.sample) {
    const gpuName = r.platform?.gpu || "unknown";
    gpu[gpuName] = (gpu[gpuName] ?? 0) + 1;
    const coreKey = String(r.platform?.cpu_cores || "unknown");
    cores[coreKey] = (cores[coreKey] ?? 0) + 1;
    if (r.frames) {
      p50s.push(r.frames.p50_ms);
      p99s.push(r.frames.p99_ms);
    }
    const perMin = over50PerMinute(r);
    if (perMin !== null) o50.push(perMin);

    for (const s of r.spikes ?? []) {
      totalSpikes += 1;
      const excess = Math.max(0, s.frame_ms - FRAME_BUDGET_MS);
      const topSum = (s.top ?? []).reduce((acc, [, v]) => acc + v, 0);
      for (const [name, v] of s.top ?? []) {
        const c = channels.get(name) ?? { spikes: 0, excess: 0 };
        c.spikes += 1;
        // Split the spike's excess across its top channels by their share of tracked time.
        c.excess += topSum > 0 ? excess * (v / topSum) : 0;
        channels.set(name, c);
      }
      const size = colonySizeBucket(s.ctx?.colonists ?? 0);
      const speed = simSpeedBucket(s.ctx?.sim_speed ?? 0, s.ctx?.paused ?? false);
      for (const [map, key] of [
        [bySize, size],
        [bySpeed, speed],
      ] as const) {
        const a = map.get(key) ?? { frames: [], reports: new Set<string>(), excess: 0 };
        a.frames.push(s.frame_ms);
        a.reports.add(r.session_id);
        a.excess += excess;
        map.set(key, a);
      }
      matrix[`${size}|${speed}`] = (matrix[`${size}|${speed}`] ?? 0) + 1;
    }
  }

  const totalExcess = [...channels.values()].reduce((acc, c) => acc + c.excess, 0);
  const sizesUsed = SIZE_BUCKETS.map((b) => b.label).filter((l) => bySize.has(l));
  const speedsUsed = SPEED_BUCKETS.filter((l) => bySpeed.has(l));

  return {
    mode,
    error,
    total: raw.total,
    storedCount: raw.storedCount,
    sampleSize: raw.sample.length,
    byDay: toRows(raw.byDay, true).slice(0, 30),
    byOs: toRows(raw.byOs),
    byGpuVendor: toRows(raw.byGpuVendor),
    byGpu: toRows(gpu).slice(0, 20),
    byCores: toRows(cores).sort((a, b) => (Number(a.key) || 0) - (Number(b.key) || 0)),
    acrossReports: { p50: quantiles(p50s), p99: quantiles(p99s), over50PerMin: quantiles(o50) },
    channels: [...channels.entries()]
      .map(([channel, c]) => ({
        channel,
        spikes: c.spikes,
        excessMs: c.excess,
        share: totalExcess > 0 ? c.excess / totalExcess : 0,
      }))
      .sort((a, b) => b.excessMs - a.excessMs)
      .slice(0, 20),
    totalSpikes,
    bySize: bucketRows(
      SIZE_BUCKETS.map((b) => b.label),
      bySize,
    ),
    bySpeed: bucketRows(SPEED_BUCKETS, bySpeed),
    sizeSpeedMatrix: { sizes: sizesUsed, speeds: speedsUsed, counts: matrix },
    recent: raw.sample.slice(0, 50),
  };
}
