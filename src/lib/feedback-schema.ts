/**
 * Validation and sanitisation for player-submitted in-game feedback & bug reports.
 */

import {
  sanitizeErrors,
  type Breadcrumb,
  type TelemetryErrors,
} from "@/lib/perf-report-schema";

export const FEEDBACK_MAX_BYTES = 780 * 1024;
export const FEEDBACK_CATEGORIES = ["bug", "balance", "idea", "praise"] as const;
export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number];
export const FEEDBACK_STATUSES = ["open", "fixed", "ignored"] as const;
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];

const MAX_MESSAGE = 2000;
const MAX_CONTACT = 160;
const MAX_SCREENSHOT_BYTES = 200_000;
const MAX_SAVE_GZIP_BYTES = 380_000;
const CONTROL_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;

export type FeedbackContext = {
  install_id: string;
  session_id: string;
  game_version: string;
  build: string;
  engine: string;
  locale: string;
  mode: string;
  duration_s: number;
  platform: Record<string, string | number>;
  tutorial: Record<string, unknown>;
  colony: Record<string, unknown>;
  errors: TelemetryErrors;
  breadcrumbs: Breadcrumb[];
};

export type FeedbackSubmission = {
  schema: 1;
  category: FeedbackCategory;
  message: string;
  contact: string;
  trigger: string;
  context: FeedbackContext;
  screenshot_jpg_b64: string | null;
  save_gzip_b64: string | null;
  save_slot: string;
};

export type StoredFeedbackReport = {
  id: string;
  received_at: string;
  status: FeedbackStatus;
  triage_note: string;
  category: FeedbackCategory;
  message: string;
  contact: string;
  trigger: string;
  has_screenshot: boolean;
  screenshot_bytes: number;
  has_save: boolean;
  save_bytes: number;
  save_slot: string;
  context: FeedbackContext;
};

export class FeedbackSchemaError extends Error {}

function fail(path: string, message: string): never {
  throw new FeedbackSchemaError(`${path}: ${message}`);
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function cleanText(v: unknown, path: string, max: number, keepNewlines = false): string {
  if (v === undefined || v === null) return "";
  if (typeof v !== "string") fail(path, "expected string");
  const stripped = keepNewlines ? v.replace(CONTROL_RE, "") : v.replace(/[\u0000-\u001f\u007f]/g, "");
  return stripped.trim().slice(0, max);
}

function validateBase64Binary(
  raw: unknown,
  path: string,
  maxDecodedBytes: number,
  magic: number[],
): { b64: string; bytes: number } | null {
  if (raw === undefined || raw === null || raw === "") return null;
  if (typeof raw !== "string") fail(path, "expected base64 string");
  const cleaned = raw.replace(/\s+/g, "");
  if (cleaned.length === 0) return null;
  if (cleaned.length > Math.ceil((maxDecodedBytes * 4) / 3) + 16) {
    fail(path, "attachment exceeds size limit");
  }
  const buf = Buffer.from(cleaned, "base64");
  if (buf.byteLength === 0 || buf.byteLength > maxDecodedBytes) {
    fail(path, "attachment exceeds decoded size limit");
  }
  for (let i = 0; i < magic.length; i += 1) {
    if (buf[i] !== magic[i]) fail(path, "invalid file header");
  }
  return { b64: cleaned, bytes: buf.byteLength };
}

function sanitizeFlat(raw: unknown): Record<string, string | number> {
  if (!isObj(raw)) return {};
  const out: Record<string, string | number> = {};
  let n = 0;
  for (const [k, v] of Object.entries(raw)) {
    if (n >= 16) break;
    const key = k.slice(0, 32);
    if (typeof v === "string") out[key] = v.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 160);
    else if (typeof v === "number" && Number.isFinite(v)) out[key] = v;
    else continue;
    n += 1;
  }
  return out;
}

function sanitizeSmallJson(raw: unknown, maxKeys = 16): Record<string, unknown> {
  if (!isObj(raw)) return {};
  const out: Record<string, unknown> = {};
  let n = 0;
  for (const [k, v] of Object.entries(raw)) {
    if (n >= maxKeys) break;
    if (typeof v === "string") out[k.slice(0, 32)] = v.slice(0, 120);
    else if (typeof v === "number" && Number.isFinite(v)) out[k.slice(0, 32)] = v;
    else if (typeof v === "boolean") out[k.slice(0, 32)] = v;
    else if (Array.isArray(v)) out[k.slice(0, 32)] = v.slice(0, 16);
    else if (isObj(v)) out[k.slice(0, 32)] = sanitizeFlat(v);
    n += 1;
  }
  return out;
}

export function sanitizeFeedbackSubmission(raw: unknown): {
  submission: FeedbackSubmission;
  screenshotBytes: number;
  saveBytes: number;
} {
  if (!isObj(raw)) fail("$", "expected object");
  if (raw.schema !== undefined && raw.schema !== 1) fail("schema", "expected 1");

  const catRaw = cleanText(raw.category, "category", 16).toLowerCase();
  const category: FeedbackCategory = (FEEDBACK_CATEGORIES as readonly string[]).includes(catRaw)
    ? (catRaw as FeedbackCategory)
    : "bug";

  const message = cleanText(raw.message, "message", MAX_MESSAGE, true);
  if (message.length < 1) fail("message", "message is required");

  const contact = cleanText(raw.contact, "contact", MAX_CONTACT);
  const trigger = cleanText(raw.trigger, "trigger", 24) || "menu";
  const saveSlot = cleanText(raw.save_slot, "save_slot", 48);

  const ctxRaw = isObj(raw.context) ? raw.context : {};
  const crumbsRaw = Array.isArray(ctxRaw.breadcrumbs) ? ctxRaw.breadcrumbs : [];
  const breadcrumbs: Breadcrumb[] = crumbsRaw
    .slice(-40)
    .filter(isObj)
    .map((b) => ({
      t_s: typeof b.t_s === "number" && Number.isFinite(b.t_s) ? Math.max(0, b.t_s) : 0,
      ev: typeof b.ev === "string" ? b.ev.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 80) : "",
    }))
    .filter((b) => b.ev.length > 0);

  const context: FeedbackContext = {
    install_id: cleanText(ctxRaw.install_id, "context.install_id", 40),
    session_id: cleanText(ctxRaw.session_id, "context.session_id", 40),
    game_version: cleanText(ctxRaw.game_version, "context.game_version", 64),
    build: cleanText(ctxRaw.build, "context.build", 24),
    engine: cleanText(ctxRaw.engine, "context.engine", 64),
    locale: cleanText(ctxRaw.locale, "context.locale", 16),
    mode: cleanText(ctxRaw.mode, "context.mode", 24),
    duration_s:
      typeof ctxRaw.duration_s === "number" && Number.isFinite(ctxRaw.duration_s)
        ? Math.max(0, Math.round(ctxRaw.duration_s))
        : 0,
    platform: sanitizeFlat(ctxRaw.platform),
    tutorial: sanitizeSmallJson(ctxRaw.tutorial),
    colony: sanitizeSmallJson(ctxRaw.colony),
    errors: sanitizeErrors(ctxRaw.errors, "context.errors"),
    breadcrumbs,
  };

  // Validate JPEG SOI (0xFF 0xD8 0xFF) and GZIP magic (0x1F 0x8B).
  const shot = validateBase64Binary(
    raw.screenshot_jpg_b64,
    "screenshot_jpg_b64",
    MAX_SCREENSHOT_BYTES,
    [0xff, 0xd8, 0xff],
  );
  const save = validateBase64Binary(
    raw.save_gzip_b64,
    "save_gzip_b64",
    MAX_SAVE_GZIP_BYTES,
    [0x1f, 0x8b],
  );

  return {
    submission: {
      schema: 1,
      category,
      message,
      contact,
      trigger,
      context,
      screenshot_jpg_b64: shot?.b64 ?? null,
      save_gzip_b64: save?.b64 ?? null,
      save_slot: save ? saveSlot : "",
    },
    screenshotBytes: shot?.bytes ?? 0,
    saveBytes: save?.bytes ?? 0,
  };
}
