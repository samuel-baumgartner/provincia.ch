/**
 * Validation and sanitising for anonymous game performance reports (schema v1).
 *
 * Rules: `schema == 1`, UUID-shaped ids, strings capped at 200 chars, arrays capped
 * (spikes ≤ 50, top ≤ 5, histogram ≤ 16 bounds), numbers finite and clamped to sane
 * ranges, unknown keys dropped. Missing optional fields get neutral defaults; a known
 * field with the wrong JSON type rejects the whole report (400).
 */

export const PERF_REPORT_MAX_BYTES = 64 * 1024;

const MAX_STRING = 200;
const MAX_SPIKES = 50;
const MAX_TOP = 5;
const MAX_HIST_BOUNDS = 16;
const MAX_CHANNELS = 64;
const MAX_SPEED_KEYS = 16;
const MAX_MS = 600_000;
const MAX_COUNT = 1_000_000_000;
const MAX_DURATION_S = 60 * 60 * 24 * 30;
const MAX_ENTITIES = 10_000_000;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CHANNEL_RE = /^[A-Za-z0-9_.:\-/]{1,48}$/;
const SPEED_KEY_RE = /^\d{1,3}$/;
const CONTROL_RE = /[\u0000-\u001f\u007f]/g;

export type PerfSpike = {
  t_s: number;
  frame_ms: number;
  cpu_ms: number;
  gpu_ms: number;
  top: [string, number][];
  ctx: {
    scene: string;
    colonists: number;
    buildings: number;
    soldiers: number;
    sim_speed: number;
    paused: boolean;
    restoring: boolean;
    in_battle: boolean;
  };
};

export type PerfReport = {
  schema: 1;
  install_id: string;
  session_id: string;
  game_version: string;
  build: string;
  engine: string;
  platform: {
    os: string;
    os_version: string;
    cpu: string;
    cpu_cores: number;
    ram_mb: number;
    gpu: string;
    gpu_vendor: string;
    renderer: string;
    driver: string;
  };
  display: {
    resolution: [number, number] | null;
    render_scale: number;
    window_mode: number;
    vsync: number;
    fps_cap: number;
    preset: string;
  };
  session: {
    started_utc: string;
    duration_s: number;
    end_reason: string;
    sim_s_by_speed: Record<string, number>;
  };
  frames: {
    count: number;
    hist_bounds_ms: number[];
    hist_counts: number[];
    p50_ms: number;
    p95_ms: number;
    p99_ms: number;
    max_ms: number;
    over_33ms: number;
    over_50ms: number;
    over_100ms: number;
  };
  spikes: PerfSpike[];
  channels_avg_ms: Record<string, number>;
  peak: { colonists: number; buildings: number; soldiers: number };
  boot_ms: number;
};

/** Report as stored: the sanitised payload plus the server receive time. */
export type StoredPerfReport = PerfReport & { received_at: string };

export class PerfSchemaError extends Error {}

function fail(path: string, message: string): never {
  throw new PerfSchemaError(`${path}: ${message}`);
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function obj(v: unknown, path: string, required = false): Record<string, unknown> {
  if (v === undefined || v === null) {
    if (required) fail(path, "required object missing");
    return {};
  }
  if (!isPlainObject(v)) fail(path, "expected object");
  return v;
}

function str(v: unknown, path: string, max = MAX_STRING): string {
  if (v === undefined || v === null) return "";
  if (typeof v !== "string") fail(path, "expected string");
  return v.replace(CONTROL_RE, "").trim().slice(0, max);
}

type NumOpts = { min?: number; max?: number; int?: boolean };

function num(v: unknown, path: string, opts: NumOpts = {}): number {
  if (v === undefined || v === null) return 0;
  if (typeof v !== "number" || !Number.isFinite(v)) fail(path, "expected finite number");
  const min = opts.min ?? 0;
  const max = opts.max ?? MAX_COUNT;
  let n = Math.min(max, Math.max(min, v));
  if (opts.int) n = Math.round(n);
  return n;
}

function bool(v: unknown, path: string): boolean {
  if (v === undefined || v === null) return false;
  if (typeof v !== "boolean") fail(path, "expected boolean");
  return v;
}

function arr(v: unknown, path: string): unknown[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) fail(path, "expected array");
  return v;
}

function uuid(v: unknown, path: string): string {
  if (typeof v !== "string" || !UUID_RE.test(v)) fail(path, "expected UUID");
  return v.toLowerCase();
}

function isoTime(v: unknown, path: string): string {
  const s = str(v, path, 40);
  if (!s) return "";
  return Number.isNaN(Date.parse(s)) ? "" : s;
}

const ms = (v: unknown, path: string) => num(v, path, { max: MAX_MS });
const count = (v: unknown, path: string) => num(v, path, { int: true });
const entities = (v: unknown, path: string) => num(v, path, { max: MAX_ENTITIES, int: true });

function sanitizeSpike(raw: unknown, path: string): PerfSpike {
  const s = obj(raw, path, true);
  const top: [string, number][] = [];
  arr(s.top, `${path}.top`)
    .slice(0, MAX_TOP)
    .forEach((entry, i) => {
      const p = `${path}.top[${i}]`;
      if (!Array.isArray(entry) || entry.length < 2) fail(p, "expected [channel, ms]");
      const name = str(entry[0], `${p}[0]`, 48);
      const value = ms(entry[1], `${p}[1]`);
      if (CHANNEL_RE.test(name)) top.push([name, value]);
    });
  const ctx = obj(s.ctx, `${path}.ctx`);
  return {
    t_s: num(s.t_s, `${path}.t_s`, { max: MAX_DURATION_S }),
    frame_ms: ms(s.frame_ms, `${path}.frame_ms`),
    cpu_ms: ms(s.cpu_ms, `${path}.cpu_ms`),
    gpu_ms: ms(s.gpu_ms, `${path}.gpu_ms`),
    top,
    ctx: {
      scene: str(ctx.scene, `${path}.ctx.scene`, 32),
      colonists: entities(ctx.colonists, `${path}.ctx.colonists`),
      buildings: entities(ctx.buildings, `${path}.ctx.buildings`),
      soldiers: entities(ctx.soldiers, `${path}.ctx.soldiers`),
      sim_speed: num(ctx.sim_speed, `${path}.ctx.sim_speed`, { max: 1000 }),
      paused: bool(ctx.paused, `${path}.ctx.paused`),
      restoring: bool(ctx.restoring, `${path}.ctx.restoring`),
      in_battle: bool(ctx.in_battle, `${path}.ctx.in_battle`),
    },
  };
}

function sanitizeChannels(raw: unknown, path: string): Record<string, number> {
  const src = obj(raw, path);
  const out: Record<string, number> = {};
  let n = 0;
  for (const [key, value] of Object.entries(src)) {
    if (n >= MAX_CHANNELS) break;
    if (!CHANNEL_RE.test(key)) continue;
    out[key] = ms(value, `${path}.${key}`);
    n += 1;
  }
  return out;
}

function sanitizeSpeedMap(raw: unknown, path: string): Record<string, number> {
  const src = obj(raw, path);
  const out: Record<string, number> = {};
  let n = 0;
  for (const [key, value] of Object.entries(src)) {
    if (n >= MAX_SPEED_KEYS) break;
    if (!SPEED_KEY_RE.test(key)) continue;
    out[key] = num(value, `${path}.${key}`, { max: MAX_DURATION_S * 1000 });
    n += 1;
  }
  return out;
}

/** Throws `PerfSchemaError` on schema failure; returns a fresh object with only known keys. */
export function sanitizePerfReport(raw: unknown): PerfReport {
  const r = obj(raw, "$", true);
  if (r.schema !== 1) fail("schema", "expected 1");

  const platform = obj(r.platform, "platform", true);
  const display = obj(r.display, "display");
  const session = obj(r.session, "session");
  const frames = obj(r.frames, "frames", true);
  const peak = obj(r.peak, "peak");

  const resolutionRaw = arr(display.resolution, "display.resolution");
  let resolution: [number, number] | null = null;
  if (resolutionRaw.length > 0) {
    if (resolutionRaw.length !== 2) fail("display.resolution", "expected [width, height]");
    resolution = [
      num(resolutionRaw[0], "display.resolution[0]", { max: 32768, int: true }),
      num(resolutionRaw[1], "display.resolution[1]", { max: 32768, int: true }),
    ];
  }

  return {
    schema: 1,
    install_id: uuid(r.install_id, "install_id"),
    session_id: uuid(r.session_id, "session_id"),
    game_version: str(r.game_version, "game_version", 64),
    build: str(r.build, "build", 32),
    engine: str(r.engine, "engine", 64),
    platform: {
      os: str(platform.os, "platform.os", 64),
      os_version: str(platform.os_version, "platform.os_version"),
      cpu: str(platform.cpu, "platform.cpu"),
      cpu_cores: num(platform.cpu_cores, "platform.cpu_cores", { max: 4096, int: true }),
      ram_mb: num(platform.ram_mb, "platform.ram_mb", { max: 100_000_000, int: true }),
      gpu: str(platform.gpu, "platform.gpu"),
      gpu_vendor: str(platform.gpu_vendor, "platform.gpu_vendor", 64),
      renderer: str(platform.renderer, "platform.renderer", 32),
      driver: str(platform.driver, "platform.driver", 32),
    },
    display: {
      resolution,
      render_scale: num(display.render_scale, "display.render_scale", { max: 16 }),
      window_mode: num(display.window_mode, "display.window_mode", { max: 16, int: true }),
      vsync: num(display.vsync, "display.vsync", { max: 16, int: true }),
      fps_cap: num(display.fps_cap, "display.fps_cap", { max: 10_000, int: true }),
      preset: str(display.preset, "display.preset", 32),
    },
    session: {
      started_utc: isoTime(session.started_utc, "session.started_utc"),
      duration_s: num(session.duration_s, "session.duration_s", { max: MAX_DURATION_S }),
      end_reason: str(session.end_reason, "session.end_reason", 32),
      sim_s_by_speed: sanitizeSpeedMap(session.sim_s_by_speed, "session.sim_s_by_speed"),
    },
    frames: {
      count: count(frames.count, "frames.count"),
      hist_bounds_ms: arr(frames.hist_bounds_ms, "frames.hist_bounds_ms")
        .slice(0, MAX_HIST_BOUNDS)
        .map((v, i) => ms(v, `frames.hist_bounds_ms[${i}]`)),
      hist_counts: arr(frames.hist_counts, "frames.hist_counts")
        .slice(0, MAX_HIST_BOUNDS + 1)
        .map((v, i) => count(v, `frames.hist_counts[${i}]`)),
      p50_ms: ms(frames.p50_ms, "frames.p50_ms"),
      p95_ms: ms(frames.p95_ms, "frames.p95_ms"),
      p99_ms: ms(frames.p99_ms, "frames.p99_ms"),
      max_ms: ms(frames.max_ms, "frames.max_ms"),
      over_33ms: count(frames.over_33ms, "frames.over_33ms"),
      over_50ms: count(frames.over_50ms, "frames.over_50ms"),
      over_100ms: count(frames.over_100ms, "frames.over_100ms"),
    },
    spikes: arr(r.spikes, "spikes")
      .slice(0, MAX_SPIKES)
      .map((s, i) => sanitizeSpike(s, `spikes[${i}]`)),
    channels_avg_ms: sanitizeChannels(r.channels_avg_ms, "channels_avg_ms"),
    peak: {
      colonists: entities(peak.colonists, "peak.colonists"),
      buildings: entities(peak.buildings, "peak.buildings"),
      soldiers: entities(peak.soldiers, "peak.soldiers"),
    },
    boot_ms: ms(r.boot_ms, "boot_ms"),
  };
}

/** Coarse OS bucket for the per-OS counter (keeps the Redis hash small). */
export function osBucket(os: string): string {
  const s = os.toLowerCase();
  if (s.includes("windows")) return "Windows";
  if (s.includes("mac") || s.includes("os x") || s.includes("darwin")) return "macOS";
  if (s.includes("linux")) return "Linux";
  if (!s) return "unknown";
  return "other";
}

/** Coarse GPU vendor bucket from the reported vendor and adapter name. */
export function gpuVendorBucket(vendor: string, gpu: string): string {
  const s = `${vendor} ${gpu}`.toLowerCase();
  if (/llvmpipe|lavapipe|swiftshader|softpipe|microsoft basic/.test(s)) return "software";
  if (/nvidia|geforce|quadro|rtx/.test(s)) return "NVIDIA";
  if (/\bamd\b|\bati\b|radeon|advanced micro/.test(s)) return "AMD";
  if (/intel/.test(s)) return "Intel";
  if (/apple/.test(s)) return "Apple";
  if (/qualcomm|adreno/.test(s)) return "Qualcomm";
  if (/\barm\b|mali/.test(s)) return "ARM";
  if (!s.trim()) return "unknown";
  return "other";
}
