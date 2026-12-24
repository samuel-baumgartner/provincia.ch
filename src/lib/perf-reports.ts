import { createHash } from "node:crypto";
import {
  gpuVendorBucket,
  osBucket,
  type PerfReport,
  type StoredPerfReport,
} from "@/lib/perf-report-schema";
import {
  looksAutomated,
  sessionOrigins,
  type InstallLabel,
  type SessionOrigin,
} from "@/lib/session-origin";

/**
 * Storage and aggregation for anonymous game session reports (schema v1 & v2).
 *
 * Production uses Upstash Redis over its REST API. Sessions are upserted by
 * `session_id` (`perf:sessions` hash + `perf:session_order` sorted set), so live
 * heartbeats capture single-session players and final quit/crash snapshots
 * cleanly replace them without double-counting all-time totals.
 */

export const PERF_RATE_LIMIT_PER_HOUR = 120;
const RATE_WINDOW_S = 60 * 60;
const MAX_STORED_REPORTS = 5000;
/** Reports read back for the admin page & agent digest (newest first). */
const ADMIN_SAMPLE_SIZE = 1000;
const CHUNK_SIZE = 200;

const KEY_LEGACY_REPORTS = "perf:reports";
const KEY_SESSIONS = "perf:sessions";
const KEY_SESSION_ORDER = "perf:session_order";
/** Sessions of people only, so that thousands of test runs cannot push them out of the sample. */
const KEY_PLAY_ORDER = "perf:play_order";
/** install_id → "team" | "player", set by hand in the admin. */
const KEY_INSTALL_LABELS = "perf:install_labels";
const KEY_INSTALLS = "perf:installs";
const KEY_TOTAL = "perf:total";
const KEY_BY_DAY = "perf:by_day";
const KEY_BY_OS = "perf:by_os";
const KEY_BY_GPU_VENDOR = "perf:by_gpu_vendor";
const rateKey = (hash: string) => `perf:rl:${hash}`;

export type PerfStorageMode = "redis" | "memory" | "unavailable";

export class PerfStorageError extends Error {}

function upstashUrl(): string {
  return (process.env.UPSTASH_REDIS_REST_URL?.trim() || process.env.KV_REST_API_URL?.trim() || "").replace(/\/+$/, "");
}

function upstashToken(): string {
  return process.env.UPSTASH_REDIS_REST_TOKEN?.trim() || process.env.KV_REST_API_TOKEN?.trim() || "";
}

function upstashConfigured(): boolean {
  return Boolean(upstashUrl() && upstashToken());
}

export function perfStorageMode(): PerfStorageMode {
  if (upstashConfigured()) return "redis";
  if (process.env.NODE_ENV !== "production") return "memory";
  return "unavailable";
}

// ---------------------------------------------------------------- Upstash REST

type UpstashReply = { result?: unknown; error?: string };

export async function upstashPipeline(commands: (string | number)[][]): Promise<unknown[]> {
  const base = upstashUrl();
  const token = upstashToken();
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
  sessions: Map<string, string>;
  order: string[];
  installs: Set<string>;
  labels: Record<string, InstallLabel>;
  total: number;
  byDay: Map<string, number>;
  byOs: Map<string, number>;
  byGpuVendor: Map<string, number>;
  rate: Map<string, { count: number; expiresAt: number }>;
};

const globalForPerf = globalThis as unknown as { __provinciaPerfMemoryV2?: MemoryStore };

function memory(): MemoryStore {
  if (!globalForPerf.__provinciaPerfMemoryV2) {
    globalForPerf.__provinciaPerfMemoryV2 = {
      sessions: new Map(),
      order: [],
      installs: new Set(),
      labels: {},
      total: 0,
      byDay: new Map(),
      byOs: new Map(),
      byGpuVendor: new Map(),
      rate: new Map(),
    };
  }
  return globalForPerf.__provinciaPerfMemoryV2;
}

function bump(map: Map<string, number>, key: string) {
  map.set(key, (map.get(key) ?? 0) + 1);
}

// ---------------------------------------------------------------- Rate limiting

function ipSalt(): string {
  const explicit = process.env.PERF_REPORT_IP_SALT?.trim();
  if (explicit) return explicit;
  const token = upstashToken();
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

// ---------------------------------------------------------------- Store (Upsert)

function isFinalEndReason(reason: string): boolean {
  return reason === "quit" || reason === "recovered_after_crash";
}

function shouldReplaceExisting(existing: StoredPerfReport, incoming: PerfReport): boolean {
  const existingFinal = isFinalEndReason(existing.session?.end_reason ?? "");
  const incomingFinal = isFinalEndReason(incoming.session?.end_reason ?? "");
  if (existingFinal && !incomingFinal) return false;
  if (!existingFinal && incomingFinal) return true;
  const pDur = existing.session?.duration_s ?? 0;
  const iDur = incoming.session?.duration_s ?? 0;
  const pFc = existing.frames?.count ?? 0;
  const iFc = incoming.frames?.count ?? 0;
  const pTail = existing.errors?.prev_crash_log_tail?.length ?? 0;
  const iTail = incoming.errors?.prev_crash_log_tail?.length ?? 0;
  if (iDur < pDur || iFc < pFc) return false;
  return iDur > pDur || iFc > pFc || iTail > pTail;
}

const RECEIVED_AT_SENTINEL = "__PROVINCIA_RECEIVED_AT__";
const RECEIVED_AT_PREFIX = `{"received_at":"${RECEIVED_AT_SENTINEL}",`;

/**
 * Atomic Redis Lua upsert.
 * Never calls `cjson.encode` on the report body so empty JSON arrays (`[]`) are
 * preserved verbatim (Lua's cjson re-encodes empty tables as `{}`).
 *
 * KEYS: [1]=perf:sessions [2]=perf:session_order [3]=perf:installs [4]=perf:total
 *       [5]=perf:by_day [6]=perf:by_os [7]=perf:by_gpu_vendor
 * ARGV: [1]=session_id [2]=template_json [3]=now_ms [4]=now_iso [5]=install_id
 *       [6]=day [7]=os [8]=vendor [9]=max_stored [10]=received_at_sentinel
 * Returns: 2 = created, 1 = updated, 0 = skipped (stale/duplicate)
 */
const UPSERT_SESSION_LUA = `
local sid = ARGV[1]
local tmpl_json = ARGV[2]
local now_ms = tonumber(ARGV[3])
local now_iso = ARGV[4]
local max_stored = tonumber(ARGV[9])
local sentinel = ARGV[10]

local function inject_received(json_str, iso)
  local prefix = '{"received_at":"' .. sentinel .. '",'
  if string.sub(json_str, 1, #prefix) ~= prefix then return json_str end
  return '{"received_at":"' .. iso .. '",' .. string.sub(json_str, #prefix + 1)
end

local prev_raw = redis.call('HGET', KEYS[1], sid)
if prev_raw then
  local ok_p, prev = pcall(cjson.decode, prev_raw)
  local ok_i, inc = pcall(cjson.decode, tmpl_json)
  if ok_p and ok_i and type(prev) == 'table' and type(inc) == 'table' then
    local p_reason = (prev.session and prev.session.end_reason) or ''
    local i_reason = (inc.session and inc.session.end_reason) or ''
    local p_final = (p_reason == 'quit' or p_reason == 'recovered_after_crash')
    local i_final = (i_reason == 'quit' or i_reason == 'recovered_after_crash')
    if p_final and not i_final then return 0 end
    local replace = false
    if (not p_final) and i_final then
      replace = true
    else
      local p_dur = (prev.session and tonumber(prev.session.duration_s)) or 0
      local i_dur = (inc.session and tonumber(inc.session.duration_s)) or 0
      local p_fc = (prev.frames and tonumber(prev.frames.count)) or 0
      local i_fc = (inc.frames and tonumber(inc.frames.count)) or 0
      local p_tail = (prev.errors and type(prev.errors.prev_crash_log_tail) == 'table' and #prev.errors.prev_crash_log_tail) or 0
      local i_tail = (inc.errors and type(inc.errors.prev_crash_log_tail) == 'table' and #inc.errors.prev_crash_log_tail) or 0
      if i_dur >= p_dur and i_fc >= p_fc and (i_dur > p_dur or i_fc > p_fc or i_tail > p_tail) then
        replace = true
      end
    end
    if not replace then return 0 end
    local orig_received = (type(prev.received_at) == 'string' and #prev.received_at > 0) and prev.received_at or now_iso
    redis.call('HSET', KEYS[1], sid, inject_received(tmpl_json, orig_received))
    redis.call('ZADD', KEYS[2], now_ms, sid)
    return 1
  end
end

redis.call('HSET', KEYS[1], sid, inject_received(tmpl_json, now_iso))
redis.call('ZADD', KEYS[2], now_ms, sid)
redis.call('SADD', KEYS[3], ARGV[5])
redis.call('INCR', KEYS[4])
redis.call('HINCRBY', KEYS[5], ARGV[6], 1)
redis.call('HINCRBY', KEYS[6], ARGV[7], 1)
redis.call('HINCRBY', KEYS[7], ARGV[8], 1)

local card = redis.call('ZCARD', KEYS[2])
if card > max_stored then
  local oldest = redis.call('ZRANGE', KEYS[2], 0, card - max_stored - 1)
  if #oldest > 0 then
    redis.call('ZREM', KEYS[2], unpack(oldest))
    redis.call('HDEL', KEYS[1], unpack(oldest))
  end
end
return 2
`;

/**
 * Upserts a session report by `session_id`.
 * First receipt increments all-time counters; later live heartbeats or the final
 * quit/crash snapshot update the stored session in place atomically.
 */
export async function storePerfReport(report: PerfReport): Promise<{ created: boolean; updated: boolean }> {
  const mode = perfStorageMode();
  if (mode === "unavailable") throw new PerfStorageError("storage unavailable");

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const day = nowIso.slice(0, 10);
  const os = osBucket(report.platform.os);
  const vendor = gpuVendorBucket(report.platform.gpu_vendor, report.platform.gpu);

  if (mode === "memory") {
    const m = memory();
    const prevRaw = m.sessions.get(report.session_id);
    if (prevRaw) {
      const prev = JSON.parse(prevRaw) as StoredPerfReport;
      if (!shouldReplaceExisting(prev, report)) return { created: false, updated: false };
      const merged: StoredPerfReport = { ...report, received_at: prev.received_at, updated_at: nowIso };
      m.sessions.set(report.session_id, JSON.stringify(merged));
      const idx = m.order.indexOf(report.session_id);
      if (idx >= 0) m.order.splice(idx, 1);
      m.order.unshift(report.session_id);
      return { created: false, updated: true };
    }
    const stored: StoredPerfReport = { ...report, received_at: nowIso, updated_at: nowIso };
    m.sessions.set(report.session_id, JSON.stringify(stored));
    m.order.unshift(report.session_id);
    while (m.order.length > MAX_STORED_REPORTS) {
      const evicted = m.order.pop();
      if (evicted) m.sessions.delete(evicted);
    }
    m.installs.add(report.install_id);
    m.total += 1;
    bump(m.byDay, day);
    bump(m.byOs, os);
    bump(m.byGpuVendor, vendor);
    return { created: true, updated: true };
  }

  const template: StoredPerfReport = {
    received_at: RECEIVED_AT_SENTINEL,
    ...report,
    updated_at: nowIso,
  };
  const templateJson = JSON.stringify(template);
  if (!templateJson.startsWith(RECEIVED_AT_PREFIX)) {
    throw new PerfStorageError("unexpected template prefix");
  }
  const commands: (string | number)[][] = [
    [
      "EVAL",
      UPSERT_SESSION_LUA,
      7,
      KEY_SESSIONS,
      KEY_SESSION_ORDER,
      KEY_INSTALLS,
      KEY_TOTAL,
      KEY_BY_DAY,
      KEY_BY_OS,
      KEY_BY_GPU_VENDOR,
      report.session_id,
      templateJson,
      nowMs,
      nowIso,
      report.install_id,
      day,
      os,
      vendor,
      MAX_STORED_REPORTS,
      RECEIVED_AT_SENTINEL,
    ],
  ];
  if (!looksAutomated(report)) {
    commands.push(
      ["ZADD", KEY_PLAY_ORDER, nowMs, report.session_id],
      ["ZREMRANGEBYRANK", KEY_PLAY_ORDER, 0, -(ADMIN_SAMPLE_SIZE + 1)],
    );
  }
  const [codeRaw] = await upstashPipeline(commands);
  const code = Number(codeRaw) || 0;
  return { created: code === 2, updated: code >= 1 };
}

// ---------------------------------------------------------------- Admin read side

type RawPerfData = { sample: StoredPerfReport[] };

function parseReports(lines: string[]): StoredPerfReport[] {
  const out: StoredPerfReport[] = [];
  for (const line of lines) {
    if (!line) continue;
    try {
      out.push(JSON.parse(line) as StoredPerfReport);
    } catch {
      // Skip corrupt entries.
    }
  }
  return out;
}

async function readRawPerfData(): Promise<RawPerfData> {
  const mode = perfStorageMode();
  if (mode === "memory") {
    const m = memory();
    const lines = m.order
      .slice(0, ADMIN_SAMPLE_SIZE)
      .map((id) => m.sessions.get(id) ?? "")
      .filter(Boolean);
    return { sample: parseReports(lines) };
  }
  if (mode === "unavailable") return { sample: [] };

  const [zcardRaw, legacyLenRaw] = await upstashPipeline([
    ["ZCARD", KEY_SESSION_ORDER],
    ["LLEN", KEY_LEGACY_REPORTS],
  ]);

  const v2Count = Number(zcardRaw) || 0;
  const legacyCount = Number(legacyLenRaw) || 0;
  const lines: string[] = [];
  const seenIds = new Set<string>();

  if (v2Count > 0) {
    const want = Math.min(v2Count, ADMIN_SAMPLE_SIZE);
    const idLists = await upstashPipeline([
      ["ZREVRANGE", KEY_SESSION_ORDER, 0, want - 1],
      ["ZREVRANGE", KEY_PLAY_ORDER, 0, ADMIN_SAMPLE_SIZE - 1],
    ]);
    const ids = [...new Set(idLists.flatMap((list) => (Array.isArray(list) ? list.map(String) : [])))];
    for (let start = 0; start < ids.length; start += CHUNK_SIZE) {
      const slice = ids.slice(start, start + CHUNK_SIZE);
      const [chunk] = await upstashPipeline([["HMGET", KEY_SESSIONS, ...slice]]);
      if (Array.isArray(chunk)) {
        chunk.forEach((entry, idx) => {
          if (typeof entry === "string" && entry.length > 0) {
            lines.push(entry);
            seenIds.add(slice[idx]);
          }
        });
      }
    }
  }

  // Backward compatibility: include legacy list reports if room remains.
  if (legacyCount > 0 && lines.length < ADMIN_SAMPLE_SIZE) {
    const remaining = Math.min(legacyCount, ADMIN_SAMPLE_SIZE - lines.length);
    for (let start = 0; start < remaining; start += CHUNK_SIZE) {
      const stop = Math.min(remaining, start + CHUNK_SIZE) - 1;
      const [chunk] = await upstashPipeline([["LRANGE", KEY_LEGACY_REPORTS, start, stop]]);
      if (Array.isArray(chunk)) {
        for (const raw of chunk) {
          const text = String(raw);
          try {
            const parsed = JSON.parse(text) as StoredPerfReport;
            if (!seenIds.has(parsed.session_id)) {
              seenIds.add(parsed.session_id);
              lines.push(text);
            }
          } catch {
            // ignore
          }
        }
      }
    }
  }

  return { sample: parseReports(lines) };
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
export type FunnelRow = {
  stepId: string;
  completedSessions: number;
  stoppedAtSessions: number;
  liveAtSessions: number;
  medianTimeS: number;
};
export type GoalRow = { goalId: string; sessions: number; medianTimeS: number };
export type GroupedErrorRow = {
  source: "GameDiag" | "Engine";
  kind: string;
  location: string;
  msg: string;
  sessions: number;
  occurrences: number;
  sampleTrace: string[];
  lastSeen: string;
};

export type OriginFilter = SessionOrigin | "played" | "all";
export type OriginCounts = Record<SessionOrigin, number>;

const matches = (origin: SessionOrigin, filter: OriginFilter) =>
  filter === "all" || (filter === "played" ? origin !== "test" : origin === filter);

export function parseOriginFilter(value: unknown): OriginFilter {
  return value === "player" || value === "team" || value === "test" || value === "all"
    ? value
    : "played";
}

export async function setInstallLabel(installId: string, label: InstallLabel): Promise<void> {
  if (perfStorageMode() === "memory") memory().labels[installId] = label;
  else await upstashPipeline([["HSET", KEY_INSTALL_LABELS, installId, label]]);
}

async function readInstallLabels(): Promise<Record<string, InstallLabel>> {
  const mode = perfStorageMode();
  if (mode === "memory") return memory().labels;
  if (mode === "unavailable") return {};
  const [reply] = await upstashPipeline([["HGETALL", KEY_INSTALL_LABELS]]);
  const flat = Array.isArray(reply) ? reply.map(String) : [];
  const labels: Record<string, InstallLabel> = {};
  for (let i = 0; i + 1 < flat.length; i += 2) labels[flat[i]] = flat[i + 1] === "team" ? "team" : "player";
  return labels;
}

export type PlaySession = StoredPerfReport & { origin: SessionOrigin };

/** The stored sessions with their origin, newest first. */
async function readSessions(): Promise<PlaySession[]> {
  const [raw, labels] = await Promise.all([readRawPerfData(), readInstallLabels()]);
  const origins = sessionOrigins(raw.sample, labels);
  const lastSeen = (r: StoredPerfReport) => r.updated_at || r.received_at;
  return raw.sample
    .map((r) => ({ ...r, origin: origins.get(r.session_id) ?? "player" }))
    .sort((a, b) => (lastSeen(a) < lastSeen(b) ? 1 : -1));
}

function countOrigins(sessions: PlaySession[]): OriginCounts {
  const counts: OriginCounts = { player: 0, team: 0, test: 0 };
  for (const s of sessions) counts[s.origin] += 1;
  return counts;
}

export async function getPlaySessions(
  filter: OriginFilter,
): Promise<{ sessions: PlaySession[]; origins: OriginCounts; error: string | null }> {
  try {
    const all = await readSessions();
    return { sessions: all.filter((s) => matches(s.origin, filter)), origins: countOrigins(all), error: null };
  } catch (err) {
    const error = err instanceof Error ? err.message : "read failed";
    console.error("getPlaySessions failed", error);
    return { sessions: [], origins: { player: 0, team: 0, test: 0 }, error };
  }
}

export type PerfStats = {
  origins: OriginCounts;
  mode: PerfStorageMode;
  error: string | null;
  total: number;
  storedCount: number;
  sampleSize: number;
  uniqueInstalls: number;
  returningInstalls: number;
  durationS: Quantiles;
  byEndReason: CountRow[];
  byMode: CountRow[];
  byLocale: CountRow[];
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
  tutorialFunnel: FunnelRow[];
  tutorialCompletionRate: number;
  tutorialSessions: number;
  goalCounts: GoalRow[];
  topPlaced: CountRow[];
  topRemoved: CountRow[];
  topAlerts: CountRow[];
  topErrors: GroupedErrorRow[];
  crashSessions: StoredPerfReport[];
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
const SPEED_BUCKETS = ["paused", "0.25×", "1×", "2×", "5×", "10×", "other"];

export function colonySizeBucket(colonists: number): string {
  return SIZE_BUCKETS.find((b) => colonists <= b.max)?.label ?? "400+";
}

export function simSpeedBucket(speed: number, paused: boolean): string {
  if (paused || speed === 0) return "paused";
  const label = `${speed}×`;
  return SPEED_BUCKETS.includes(label) ? label : "other";
}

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

/** Everything is counted from the stored sessions that pass the filter. */
export async function getPerfStats(filter: OriginFilter = "all"): Promise<PerfStats> {
  const mode = perfStorageMode();
  const { sessions, origins, error } = await getPlaySessions(filter);
  const byDay: Record<string, number> = {};
  const byOs: Record<string, number> = {};
  const byGpuVendor: Record<string, number> = {};
  const add = (counts: Record<string, number>, key: string) => {
    counts[key] = (counts[key] ?? 0) + 1;
  };
  for (const r of sessions) {
    add(byDay, r.received_at?.slice(0, 10) || "unknown");
    add(byOs, osBucket(r.platform?.os ?? ""));
    add(byGpuVendor, gpuVendorBucket(r.platform?.gpu_vendor ?? "", r.platform?.gpu ?? ""));
  }

  const gpu: Record<string, number> = {};
  const cores: Record<string, number> = {};
  const endReasons: Record<string, number> = {};
  const modes: Record<string, number> = {};
  const locales: Record<string, number> = {};
  const installCounts = new Map<string, number>();
  const durations: number[] = [];
  const p50s: number[] = [];
  const p99s: number[] = [];
  const o50: number[] = [];
  const channels = new Map<string, { spikes: number; excess: number }>();
  const bySize = new Map<string, BucketAcc>();
  const bySpeed = new Map<string, BucketAcc>();
  const matrix: Record<string, number> = {};
  const placed: Record<string, number> = {};
  const removed: Record<string, number> = {};
  const alerts: Record<string, number> = {};
  const tutSteps = new Map<
    string,
    { completed: number; stoppedAt: number; liveAt: number; times: number[] }
  >();
  const goalsMap = new Map<string, { count: number; times: number[] }>();
  const errorGroups = new Map<
    string,
    {
      source: "GameDiag" | "Engine";
      kind: string;
      location: string;
      msg: string;
      sessions: Set<string>;
      occurrences: number;
      sampleTrace: string[];
      lastSeen: string;
    }
  >();
  const crashSessions: StoredPerfReport[] = [];
  let tutorialSessions = 0;
  let tutorialCompletedSessions = 0;
  let totalSpikes = 0;

  for (const r of sessions) {
    const gpuName = r.platform?.gpu || "unknown";
    gpu[gpuName] = (gpu[gpuName] ?? 0) + 1;
    const coreKey = String(r.platform?.cpu_cores || "unknown");
    cores[coreKey] = (cores[coreKey] ?? 0) + 1;
    const er = r.session?.end_reason || "unknown";
    endReasons[er] = (endReasons[er] ?? 0) + 1;
    if (er === "recovered_after_crash" && crashSessions.length < 20) crashSessions.push(r);
    if (r.install_id) installCounts.set(r.install_id, (installCounts.get(r.install_id) ?? 0) + 1);
    if (typeof r.session?.duration_s === "number") durations.push(r.session.duration_s);

    if (r.frames) {
      p50s.push(r.frames.p50_ms);
      p99s.push(r.frames.p99_ms);
    }
    const perMin = over50PerMinute(r);
    if (perMin !== null) o50.push(perMin);

    if (r.gameplay) {
      const g = r.gameplay;
      const modeKey = g.mode || "title";
      modes[modeKey] = (modes[modeKey] ?? 0) + 1;
      const locKey = g.locale || "unknown";
      locales[locKey] = (locales[locKey] ?? 0) + 1;

      const tut = g.tutorial;
      if (tut && (tut.active || tut.completed || tut.steps_completed.length > 0 || tut.furthest_step_id)) {
        tutorialSessions += 1;
        if (tut.completed) tutorialCompletedSessions += 1;
        for (const step of tut.steps_completed ?? []) {
          const entry = tutSteps.get(step.id) ?? { completed: 0, stoppedAt: 0, liveAt: 0, times: [] };
          entry.completed += 1;
          entry.times.push(step.t_s);
          tutSteps.set(step.id, entry);
        }
        if (tut.active && !tut.completed && tut.step_id) {
          const entry = tutSteps.get(tut.step_id) ?? {
            completed: 0,
            stoppedAt: 0,
            liveAt: 0,
            times: [],
          };
          if (er === "live") {
            entry.liveAt += 1;
          } else if (isFinalEndReason(er)) {
            entry.stoppedAt += 1;
          }
          tutSteps.set(tut.step_id, entry);
        }
      }

      for (const goal of g.goals?.completed_in_session ?? []) {
        const entry = goalsMap.get(goal.id) ?? { count: 0, times: [] };
        entry.count += 1;
        entry.times.push(goal.t_s);
        goalsMap.set(goal.id, entry);
      }
      for (const [k, v] of Object.entries(g.actions?.placed ?? {})) placed[k] = (placed[k] ?? 0) + v;
      for (const [k, v] of Object.entries(g.actions?.removed ?? {})) removed[k] = (removed[k] ?? 0) + v;
      for (const alert of g.colony_end?.alerts ?? []) {
        alerts[alert.id] = (alerts[alert.id] ?? 0) + 1;
      }
    }

    const seenTime = r.updated_at || r.received_at || "";
    for (const de of r.errors?.diag_errors ?? []) {
      const k = `diag|${de.owner}|${de.msg.slice(0, 80)}`;
      const g = errorGroups.get(k) ?? {
        source: "GameDiag" as const,
        kind: "error",
        location: de.owner,
        msg: de.msg,
        sessions: new Set<string>(),
        occurrences: 0,
        sampleTrace: [],
        lastSeen: seenTime,
      };
      g.sessions.add(r.session_id);
      g.occurrences += de.count || 1;
      if (seenTime > g.lastSeen) g.lastSeen = seenTime;
      errorGroups.set(k, g);
    }
    for (const ee of r.errors?.engine_errors ?? []) {
      if (ee.type === "warning") continue;
      const loc = ee.file ? `${ee.file}:${ee.line}` : ee.func || "engine";
      const k = `eng|${ee.type}|${loc}|${ee.msg.slice(0, 80)}`;
      const g = errorGroups.get(k) ?? {
        source: "Engine" as const,
        kind: ee.type,
        location: loc,
        msg: ee.msg,
        sessions: new Set<string>(),
        occurrences: 0,
        sampleTrace: ee.trace ?? [],
        lastSeen: seenTime,
      };
      g.sessions.add(r.session_id);
      g.occurrences += ee.count || 1;
      if (g.sampleTrace.length === 0 && (ee.trace?.length ?? 0) > 0) g.sampleTrace = ee.trace;
      if (seenTime > g.lastSeen) g.lastSeen = seenTime;
      errorGroups.set(k, g);
    }

    for (const s of r.spikes ?? []) {
      totalSpikes += 1;
      const excess = Math.max(0, s.frame_ms - FRAME_BUDGET_MS);
      const topSum = (s.top ?? []).reduce((acc, [, v]) => acc + v, 0);
      for (const [name, v] of s.top ?? []) {
        const c = channels.get(name) ?? { spikes: 0, excess: 0 };
        c.spikes += 1;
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
  const speedsUsed = SPEED_BUCKETS.filter((s) => bySpeed.has(s));
  const returningInstalls = [...installCounts.values()].filter((c) => c >= 2).length;

  return {
    mode,
    error,
    origins,
    total: sessions.length,
    storedCount: origins.player + origins.team + origins.test,
    sampleSize: sessions.length,
    uniqueInstalls: installCounts.size,
    returningInstalls,
    durationS: quantiles(durations),
    byEndReason: toRows(endReasons),
    byMode: toRows(modes),
    byLocale: toRows(locales),
    byDay: toRows(byDay, true).slice(0, 30),
    byOs: toRows(byOs),
    byGpuVendor: toRows(byGpuVendor),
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
    tutorialFunnel: [...tutSteps.entries()]
      .map(([stepId, v]) => ({
        stepId,
        completedSessions: v.completed,
        stoppedAtSessions: v.stoppedAt,
        liveAtSessions: v.liveAt,
        medianTimeS: quantile([...v.times].sort((a, b) => a - b), 0.5),
      }))
      .sort(
        (a, b) =>
          b.completedSessions +
          b.stoppedAtSessions +
          b.liveAtSessions -
          (a.completedSessions + a.stoppedAtSessions + a.liveAtSessions),
      ),
    tutorialCompletionRate:
      tutorialSessions > 0 ? tutorialCompletedSessions / tutorialSessions : 0,
    tutorialSessions,
    goalCounts: [...goalsMap.entries()]
      .map(([goalId, v]) => ({
        goalId,
        sessions: v.count,
        medianTimeS: quantile([...v.times].sort((a, b) => a - b), 0.5),
      }))
      .sort((a, b) => b.sessions - a.sessions),
    topPlaced: toRows(placed).slice(0, 20),
    topRemoved: toRows(removed).slice(0, 20),
    topAlerts: toRows(alerts).slice(0, 16),
    topErrors: [...errorGroups.values()]
      .map((g) => ({
        source: g.source,
        kind: g.kind,
        location: g.location,
        msg: g.msg,
        sessions: g.sessions.size,
        occurrences: g.occurrences,
        sampleTrace: g.sampleTrace,
        lastSeen: g.lastSeen,
      }))
      .sort((a, b) => b.sessions - a.sessions || b.occurrences - a.occurrences)
      .slice(0, 30),
    crashSessions,
    recent: sessions.slice(0, 50),
  };
}
