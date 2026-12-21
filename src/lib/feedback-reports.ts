import { randomBytes } from "node:crypto";
import {
  type FeedbackCategory,
  type FeedbackStatus,
  type FeedbackSubmission,
  type StoredFeedbackReport,
} from "@/lib/feedback-schema";
import {
  PerfStorageError,
  perfStorageMode,
  upstashPipeline,
  type PerfStorageMode,
} from "@/lib/perf-reports";

export const FEEDBACK_RATE_LIMIT_PER_HOUR = 20;
const RATE_WINDOW_S = 60 * 60;
const MAX_STORED_FEEDBACK = 1000;
const ATTACHMENT_TTL_S = 60 * 60 * 24 * 60; // 60 days

const KEY_ITEMS = "feedback:items";
const KEY_ORDER = "feedback:order";
const shotKey = (id: string) => `feedback:shot:${id}`;
const saveKey = (id: string) => `feedback:save:${id}`;
const rateKey = (hash: string) => `feedback:rl:${hash}`;

type FeedbackMemory = {
  items: Map<string, StoredFeedbackReport>;
  order: string[];
  shots: Map<string, string>;
  saves: Map<string, string>;
  rate: Map<string, { count: number; expiresAt: number }>;
};

const globalForFeedback = globalThis as unknown as { __provinciaFeedbackMemory?: FeedbackMemory };

function mem(): FeedbackMemory {
  if (!globalForFeedback.__provinciaFeedbackMemory) {
    globalForFeedback.__provinciaFeedbackMemory = {
      items: new Map(),
      order: [],
      shots: new Map(),
      saves: new Map(),
      rate: new Map(),
    };
  }
  return globalForFeedback.__provinciaFeedbackMemory;
}

export async function hitFeedbackRateLimit(
  ipHash: string,
): Promise<{ allowed: boolean; retryAfterS: number }> {
  const mode = perfStorageMode();
  if (mode === "unavailable") throw new PerfStorageError("storage unavailable");
  if (mode === "memory") {
    const now = Date.now();
    const store = mem().rate;
    for (const [k, v] of store) if (v.expiresAt <= now) store.delete(k);
    const entry = store.get(ipHash) ?? { count: 0, expiresAt: now + RATE_WINDOW_S * 1000 };
    entry.count += 1;
    store.set(ipHash, entry);
    return {
      allowed: entry.count <= FEEDBACK_RATE_LIMIT_PER_HOUR,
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
  return { allowed: count <= FEEDBACK_RATE_LIMIT_PER_HOUR, retryAfterS: ttl };
}

export async function storeFeedbackReport(
  submission: FeedbackSubmission,
  screenshotBytes: number,
  saveBytes: number,
): Promise<StoredFeedbackReport> {
  const mode = perfStorageMode();
  if (mode === "unavailable") throw new PerfStorageError("storage unavailable");

  const id = `fb_${randomBytes(4).toString("hex")}`;
  const nowMs = Date.now();
  const report: StoredFeedbackReport = {
    id,
    received_at: new Date(nowMs).toISOString(),
    status: "open",
    triage_note: "",
    category: submission.category,
    message: submission.message,
    contact: submission.contact,
    trigger: submission.trigger,
    has_screenshot: Boolean(submission.screenshot_jpg_b64),
    screenshot_bytes: screenshotBytes,
    has_save: Boolean(submission.save_gzip_b64),
    save_bytes: saveBytes,
    save_slot: submission.save_slot,
    context: submission.context,
  };

  if (mode === "memory") {
    const m = mem();
    m.items.set(id, report);
    m.order.unshift(id);
    if (submission.screenshot_jpg_b64) m.shots.set(id, submission.screenshot_jpg_b64);
    if (submission.save_gzip_b64) m.saves.set(id, submission.save_gzip_b64);
    while (m.order.length > MAX_STORED_FEEDBACK) {
      const old = m.order.pop();
      if (old) {
        m.items.delete(old);
        m.shots.delete(old);
        m.saves.delete(old);
      }
    }
  } else {
    const cmds: (string | number)[][] = [
      ["HSET", KEY_ITEMS, id, JSON.stringify(report)],
      ["ZADD", KEY_ORDER, nowMs, id],
      ["ZCARD", KEY_ORDER],
    ];
    if (submission.screenshot_jpg_b64) {
      cmds.push(["SET", shotKey(id), submission.screenshot_jpg_b64, "EX", ATTACHMENT_TTL_S]);
    }
    if (submission.save_gzip_b64) {
      cmds.push(["SET", saveKey(id), submission.save_gzip_b64, "EX", ATTACHMENT_TTL_S]);
    }
    const results = await upstashPipeline(cmds);
    const card = Number(results[2]) || 0;
    if (card > MAX_STORED_FEEDBACK) {
      const [oldest] = await upstashPipeline([
        ["ZRANGE", KEY_ORDER, 0, card - MAX_STORED_FEEDBACK - 1],
      ]);
      if (Array.isArray(oldest) && oldest.length > 0) {
        const ids = oldest.map(String);
        await upstashPipeline([
          ["ZREM", KEY_ORDER, ...ids],
          ["HDEL", KEY_ITEMS, ...ids],
        ]);
      }
    }
  }

  return report;
}

export async function notifyFeedbackDiscord(report: StoredFeedbackReport): Promise<void> {
  const url = process.env.DISCORD_WEBHOOK_URL?.trim();
  if (!url) return;
  try {
    const os = String(report.context.platform?.os ?? "?");
    const ver = report.context.game_version || "?";
    const flags = [
      report.has_screenshot ? "screenshot" : null,
      report.has_save ? "save" : null,
      (report.context.errors?.diag_errors?.length ?? 0) +
        (report.context.errors?.engine_errors?.length ?? 0) >
      0
        ? "errors"
        : null,
    ]
      .filter(Boolean)
      .join(", ");
    const excerpt =
      report.message.length > 260 ? `${report.message.slice(0, 257)}…` : report.message;
    const content = [
      `**[${report.category.toUpperCase()}]** \`${report.id}\` (${ver} · ${os}${flags ? ` · ${flags}` : ""})`,
      `> ${excerpt.replace(/\n/g, "\n> ")}`,
      `https://provincia.ch/admin/feedback#${report.id}`,
    ].join("\n");
    await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content, allowed_mentions: { parse: [] } }),
      signal: AbortSignal.timeout(4000),
    });
  } catch (err) {
    console.error("feedback discord notify failed", err instanceof Error ? err.message : err);
  }
}

export async function listFeedbackReports(opts?: {
  status?: FeedbackStatus | "all";
  category?: FeedbackCategory | "all";
  limit?: number;
}): Promise<{ mode: PerfStorageMode; error: string | null; items: StoredFeedbackReport[] }> {
  const mode = perfStorageMode();
  const limit = Math.min(200, Math.max(1, opts?.limit ?? 100));
  if (mode === "unavailable") return { mode, error: null, items: [] };

  try {
    let rawItems: StoredFeedbackReport[] = [];
    if (mode === "memory") {
      const m = mem();
      rawItems = m.order
        .slice(0, 300)
        .map((id) => m.items.get(id))
        .filter((x): x is StoredFeedbackReport => Boolean(x));
    } else {
      const [idsRaw] = await upstashPipeline([["ZREVRANGE", KEY_ORDER, 0, 299]]);
      const ids = Array.isArray(idsRaw) ? idsRaw.map(String) : [];
      if (ids.length > 0) {
        const [chunk] = await upstashPipeline([["HMGET", KEY_ITEMS, ...ids]]);
        if (Array.isArray(chunk)) {
          for (const entry of chunk) {
            if (typeof entry !== "string" || !entry) continue;
            try {
              rawItems.push(JSON.parse(entry) as StoredFeedbackReport);
            } catch {
              // ignore
            }
          }
        }
      }
    }

    const filtered = rawItems.filter((item) => {
      if (opts?.status && opts.status !== "all" && item.status !== opts.status) return false;
      if (opts?.category && opts.category !== "all" && item.category !== opts.category) return false;
      return true;
    });
    return { mode, error: null, items: filtered.slice(0, limit) };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "read failed";
    return { mode, error: msg, items: [] };
  }
}

export async function getFeedbackReport(id: string): Promise<StoredFeedbackReport | null> {
  if (!/^fb_[0-9a-f]{8}$/.test(id)) return null;
  const mode = perfStorageMode();
  if (mode === "unavailable") return null;
  if (mode === "memory") return mem().items.get(id) ?? null;
  const [raw] = await upstashPipeline([["HGET", KEY_ITEMS, id]]);
  if (typeof raw !== "string" || !raw) return null;
  try {
    return JSON.parse(raw) as StoredFeedbackReport;
  } catch {
    return null;
  }
}

export async function updateFeedbackStatus(
  id: string,
  status: FeedbackStatus,
  triageNote?: string,
): Promise<StoredFeedbackReport | null> {
  const existing = await getFeedbackReport(id);
  if (!existing) return null;
  const updated: StoredFeedbackReport = {
    ...existing,
    status,
    triage_note: triageNote !== undefined ? triageNote.trim().slice(0, 400) : existing.triage_note,
  };
  const mode = perfStorageMode();
  if (mode === "memory") {
    mem().items.set(id, updated);
  } else if (mode === "redis") {
    await upstashPipeline([["HSET", KEY_ITEMS, id, JSON.stringify(updated)]]);
  }
  return updated;
}

export async function getFeedbackAttachment(
  id: string,
  kind: "shot" | "save",
): Promise<Buffer | null> {
  if (!/^fb_[0-9a-f]{8}$/.test(id)) return null;
  const mode = perfStorageMode();
  if (mode === "unavailable") return null;
  let b64: string | null = null;
  if (mode === "memory") {
    b64 = (kind === "shot" ? mem().shots.get(id) : mem().saves.get(id)) ?? null;
  } else {
    const [raw] = await upstashPipeline([["GET", kind === "shot" ? shotKey(id) : saveKey(id)]]);
    b64 = typeof raw === "string" && raw.length > 0 ? raw : null;
  }
  if (!b64) return null;
  return Buffer.from(b64, "base64");
}
