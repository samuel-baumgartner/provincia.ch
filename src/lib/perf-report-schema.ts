/**
 * Validation and sanitising for anonymous game session reports (schema v1 & v2).
 *
 * Rules: `schema` is 1 or 2, UUID-shaped ids, strings capped at 200 chars, arrays
 * capped, numbers finite and clamped to sane ranges, unknown keys dropped.
 * Missing optional fields get neutral defaults; a known field with the wrong JSON
 * type rejects the whole report (400).
 */

export const PERF_REPORT_MAX_BYTES = 128 * 1024;

const MAX_STRING = 200;
const MAX_SPIKES = 50;
const MAX_TOP = 5;
const MAX_HIST_BOUNDS = 16;
const MAX_CHANNELS = 64;
const MAX_SPEED_KEYS = 16;
const MAX_ACTION_KEYS = 48;
const MAX_BREADCRUMBS = 40;
const MAX_TUTORIAL_STEPS = 48;
const MAX_GOALS = 64;
const MAX_ERRORS = 25;
const MAX_WARNINGS = 20;
const MAX_TRACE_FRAMES = 4;
const MAX_LOG_TAIL = 25;
const MAX_ALERTS = 16;
const MAX_RESOURCES = 24;
const MAX_MS = 600_000;
const MAX_COUNT = 1_000_000_000;
const MAX_DURATION_S = 60 * 60 * 24 * 30;
const MAX_ENTITIES = 10_000_000;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CHANNEL_RE = /^[A-Za-z0-9_.:\-/]{1,48}$/;
const SPEED_KEY_RE = /^\d{1,3}(?:\.\d{1,2})?$/;
const KEY_RE = /^[A-Za-z0-9_.:\-/]{1,64}$/;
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

export type TimedEvent = { id: string; t_s: number };
export type Breadcrumb = { t_s: number; ev: string };
export type AlertSummary = { id: string; count: number };

export type DiagErrorEntry = {
  owner: string;
  msg: string;
  scene: string;
  count: number;
  first_t_s: number;
  last_t_s: number;
};

export type EngineErrorEntry = {
  type: string;
  file: string;
  line: number;
  func: string;
  msg: string;
  trace: string[];
  count: number;
  first_t_s: number;
  last_t_s: number;
};

export type TelemetryGameplay = {
  locale: string;
  mode: string;
  ever_in_colony: boolean;
  map_slot: number;
  started_new_game: boolean;
  resumed_save: boolean;
  day_start: number;
  day_end: number;
  season_end: string;
  tutorial: {
    active: boolean;
    completed: boolean;
    step_index: number;
    step_id: string;
    furthest_step_index: number;
    furthest_step_id: string;
    steps_completed: TimedEvent[];
  };
  goals: {
    completed_count: number;
    total_count: number;
    completed_in_session: TimedEvent[];
  };
  actions: {
    placed: Record<string, number>;
    removed: Record<string, number>;
    battles: { started: number; won: number; lost: number };
    saves: number;
    loads: number;
    feedback_opened: number;
    feedback_sent: number;
  };
  colony_end: {
    colonists: number;
    buildings: number;
    soldiers: number;
    day: number;
    season: string;
    alerts: AlertSummary[];
    resources: Record<string, number>;
  };
  breadcrumbs: Breadcrumb[];
};

export type TelemetryErrors = {
  diag_errors: DiagErrorEntry[];
  diag_warnings: DiagErrorEntry[];
  engine_errors: EngineErrorEntry[];
  prev_crash_log_tail: string[];
};

export type PerfReport = {
  schema: 1 | 2;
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
  gameplay?: TelemetryGameplay;
  errors?: TelemetryErrors;
};

/** Report as stored: the sanitised payload plus server receive/update timestamps. */
export type StoredPerfReport = PerfReport & {
  received_at: string;
  updated_at?: string;
};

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

function sanitizeCountMap(raw: unknown, path: string, maxKeys: number): Record<string, number> {
  const src = obj(raw, path);
  const out: Record<string, number> = {};
  let n = 0;
  for (const [key, value] of Object.entries(src)) {
    if (n >= maxKeys) break;
    if (!KEY_RE.test(key)) continue;
    out[key] = count(value, `${path}.${key}`);
    n += 1;
  }
  return out;
}

function sanitizeTimedEvents(raw: unknown, path: string, cap: number): TimedEvent[] {
  return arr(raw, path)
    .slice(0, cap)
    .map((item, i) => {
      const o = obj(item, `${path}[${i}]`, true);
      return {
        id: str(o.id, `${path}[${i}].id`, 64),
        t_s: num(o.t_s, `${path}[${i}].t_s`, { max: MAX_DURATION_S }),
      };
    })
    .filter((e) => e.id.length > 0);
}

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

export function sanitizeGameplay(raw: unknown, path = "gameplay"): TelemetryGameplay {
  const g = obj(raw, path);
  const tut = obj(g.tutorial, `${path}.tutorial`);
  const goals = obj(g.goals, `${path}.goals`);
  const actions = obj(g.actions, `${path}.actions`);
  const battles = obj(actions.battles, `${path}.actions.battles`);
  const col = obj(g.colony_end, `${path}.colony_end`);

  const alerts: AlertSummary[] = arr(col.alerts, `${path}.colony_end.alerts`)
    .slice(0, MAX_ALERTS)
    .map((item, i) => {
      const a = obj(item, `${path}.colony_end.alerts[${i}]`, true);
      return {
        id: str(a.id, `${path}.colony_end.alerts[${i}].id`, 64),
        count: count(a.count, `${path}.colony_end.alerts[${i}].count`),
      };
    })
    .filter((a) => a.id.length > 0);

  const breadcrumbs: Breadcrumb[] = arr(g.breadcrumbs, `${path}.breadcrumbs`)
    .slice(-MAX_BREADCRUMBS)
    .map((item, i) => {
      const b = obj(item, `${path}.breadcrumbs[${i}]`, true);
      return {
        t_s: num(b.t_s, `${path}.breadcrumbs[${i}].t_s`, { max: MAX_DURATION_S }),
        ev: str(b.ev, `${path}.breadcrumbs[${i}].ev`, 80),
      };
    })
    .filter((b) => b.ev.length > 0);

  return {
    locale: str(g.locale, `${path}.locale`, 16),
    mode: str(g.mode, `${path}.mode`, 24) || "title",
    ever_in_colony: bool(g.ever_in_colony, `${path}.ever_in_colony`),
    map_slot: num(g.map_slot, `${path}.map_slot`, { min: -1, max: 1000, int: true }),
    started_new_game: bool(g.started_new_game, `${path}.started_new_game`),
    resumed_save: bool(g.resumed_save, `${path}.resumed_save`),
    day_start: count(g.day_start, `${path}.day_start`),
    day_end: count(g.day_end, `${path}.day_end`),
    season_end: str(g.season_end, `${path}.season_end`, 16),
    tutorial: {
      active: bool(tut.active, `${path}.tutorial.active`),
      completed: bool(tut.completed, `${path}.tutorial.completed`),
      step_index: num(tut.step_index, `${path}.tutorial.step_index`, { min: -1, max: 500, int: true }),
      step_id: str(tut.step_id, `${path}.tutorial.step_id`, 64),
      furthest_step_index: num(tut.furthest_step_index, `${path}.tutorial.furthest_step_index`, {
        min: -1,
        max: 500,
        int: true,
      }),
      furthest_step_id: str(tut.furthest_step_id, `${path}.tutorial.furthest_step_id`, 64),
      steps_completed: sanitizeTimedEvents(
        tut.steps_completed,
        `${path}.tutorial.steps_completed`,
        MAX_TUTORIAL_STEPS,
      ),
    },
    goals: {
      completed_count: count(goals.completed_count, `${path}.goals.completed_count`),
      total_count: count(goals.total_count, `${path}.goals.total_count`),
      completed_in_session: sanitizeTimedEvents(
        goals.completed_in_session,
        `${path}.goals.completed_in_session`,
        MAX_GOALS,
      ),
    },
    actions: {
      placed: sanitizeCountMap(actions.placed, `${path}.actions.placed`, MAX_ACTION_KEYS),
      removed: sanitizeCountMap(actions.removed, `${path}.actions.removed`, MAX_ACTION_KEYS),
      battles: {
        started: count(battles.started, `${path}.actions.battles.started`),
        won: count(battles.won, `${path}.actions.battles.won`),
        lost: count(battles.lost, `${path}.actions.battles.lost`),
      },
      saves: count(actions.saves, `${path}.actions.saves`),
      loads: count(actions.loads, `${path}.actions.loads`),
      feedback_opened: count(actions.feedback_opened, `${path}.actions.feedback_opened`),
      feedback_sent: count(actions.feedback_sent, `${path}.actions.feedback_sent`),
    },
    colony_end: {
      colonists: entities(col.colonists, `${path}.colony_end.colonists`),
      buildings: entities(col.buildings, `${path}.colony_end.buildings`),
      soldiers: entities(col.soldiers, `${path}.colony_end.soldiers`),
      day: count(col.day, `${path}.colony_end.day`),
      season: str(col.season, `${path}.colony_end.season`, 16),
      alerts,
      resources: sanitizeCountMap(col.resources, `${path}.colony_end.resources`, MAX_RESOURCES),
    },
    breadcrumbs,
  };
}

export function sanitizeErrors(raw: unknown, path = "errors"): TelemetryErrors {
  const e = obj(raw, path);
  const sanitizeDiag = (listRaw: unknown, p: string, cap: number): DiagErrorEntry[] =>
    arr(listRaw, p)
      .slice(0, cap)
      .map((item, i) => {
        const d = obj(item, `${p}[${i}]`, true);
        return {
          owner: str(d.owner, `${p}[${i}].owner`, 64),
          msg: str(d.msg, `${p}[${i}].msg`, MAX_STRING),
          scene: str(d.scene, `${p}[${i}].scene`, 32),
          count: Math.max(1, count(d.count, `${p}[${i}].count`)),
          first_t_s: num(d.first_t_s, `${p}[${i}].first_t_s`, { max: MAX_DURATION_S }),
          last_t_s: num(d.last_t_s, `${p}[${i}].last_t_s`, { max: MAX_DURATION_S }),
        };
      })
      .filter((d) => d.owner.length > 0 || d.msg.length > 0);

  const engineErrors: EngineErrorEntry[] = arr(e.engine_errors, `${path}.engine_errors`)
    .slice(0, MAX_ERRORS)
    .map((item, i) => {
      const d = obj(item, `${path}.engine_errors[${i}]`, true);
      const trace = arr(d.trace, `${path}.engine_errors[${i}].trace`)
        .slice(0, MAX_TRACE_FRAMES)
        .map((line, j) => str(line, `${path}.engine_errors[${i}].trace[${j}]`, MAX_STRING))
        .filter(Boolean);
      return {
        type: str(d.type, `${path}.engine_errors[${i}].type`, 16) || "error",
        file: str(d.file, `${path}.engine_errors[${i}].file`, MAX_STRING),
        line: count(d.line, `${path}.engine_errors[${i}].line`),
        func: str(d.func, `${path}.engine_errors[${i}].func`, 96),
        msg: str(d.msg, `${path}.engine_errors[${i}].msg`, MAX_STRING),
        trace,
        count: Math.max(1, count(d.count, `${path}.engine_errors[${i}].count`)),
        first_t_s: num(d.first_t_s, `${path}.engine_errors[${i}].first_t_s`, { max: MAX_DURATION_S }),
        last_t_s: num(d.last_t_s, `${path}.engine_errors[${i}].last_t_s`, { max: MAX_DURATION_S }),
      };
    })
    .filter((d) => d.msg.length > 0 || d.file.length > 0);

  const tail = arr(e.prev_crash_log_tail, `${path}.prev_crash_log_tail`)
    .slice(-MAX_LOG_TAIL)
    .map((line, i) => str(line, `${path}.prev_crash_log_tail[${i}]`, MAX_STRING))
    .filter(Boolean);

  return {
    diag_errors: sanitizeDiag(e.diag_errors, `${path}.diag_errors`, MAX_ERRORS),
    diag_warnings: sanitizeDiag(e.diag_warnings, `${path}.diag_warnings`, MAX_WARNINGS),
    engine_errors: engineErrors,
    prev_crash_log_tail: tail,
  };
}

/** Throws `PerfSchemaError` on schema failure; returns a fresh object with only known keys. */
export function sanitizePerfReport(raw: unknown): PerfReport {
  const r = obj(raw, "$", true);
  if (r.schema !== 1 && r.schema !== 2) fail("schema", "expected 1 or 2");
  const schema: 1 | 2 = r.schema;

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

  const out: PerfReport = {
    schema,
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

  if (r.gameplay !== undefined && r.gameplay !== null) {
    out.gameplay = sanitizeGameplay(r.gameplay, "gameplay");
  }
  if (r.errors !== undefined && r.errors !== null) {
    out.errors = sanitizeErrors(r.errors, "errors");
  }
  return out;
}

/** Coarse OS bucket for the per-OS counter (keeps the Redis hash small). */
export function osBucket(os: string): string {
  const s = os.toLowerCase();
  if (s.includes("windows")) return "Windows";
  if (s.includes("mac") || s.includes("os x") || s.includes("darwin")) return "macOS";
  if (s.includes("linux")) return "Linux";
  if (s === "web") return "Browser";
  if (s.includes("android")) return "Android";
  if (s === "ios") return "iOS";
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
