import {
  PERF_REPORT_MAX_BYTES,
  PerfSchemaError,
  sanitizePerfReport,
} from "@/lib/perf-report-schema";
import {
  hashClientIp,
  hitPerfRateLimit,
  perfStorageMode,
  storePerfReport,
} from "@/lib/perf-reports";
import { describeBrowser } from "@/lib/session-origin";

/**
 * Anonymous game session reports (schema v1 & v2).
 *
 * POST JSON ≤ 128 KiB → 200 stored/upserted · 400 schema failure · 413 too large ·
 * 429 rate-limited (120/hour per salted IP hash) · 503 storage unavailable.
 * Repeated posts for the same `session_id` upsert in place without double-counting totals.
 * Other methods get Next.js' automatic 405.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function errorResponse(status: number, error: string, headers?: Record<string, string>) {
  return Response.json({ error }, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

function clientIp(request: Request): string {
  const real = request.headers.get("x-real-ip")?.trim();
  if (real) return real;
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || "unknown";
}

class BodyTooLargeError extends Error {}

/** Reads at most `limit` bytes; throws `BodyTooLargeError` as soon as the body exceeds it. */
async function readBodyLimited(request: Request, limit: number): Promise<string> {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel().catch(() => undefined);
      throw new BodyTooLargeError();
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

export async function POST(request: Request) {
  const declared = request.headers.get("content-length");
  if (declared !== null && Number(declared) > PERF_REPORT_MAX_BYTES) {
    return errorResponse(413, "payload too large");
  }

  if (perfStorageMode() === "unavailable") {
    return errorResponse(503, "storage unavailable");
  }

  try {
    const limit = await hitPerfRateLimit(hashClientIp(clientIp(request)));
    if (!limit.allowed) {
      return errorResponse(429, "rate limited", { "Retry-After": String(limit.retryAfterS) });
    }
  } catch (err) {
    console.error("perf-report rate limit failed", err instanceof Error ? err.message : err);
    return errorResponse(503, "storage unavailable");
  }

  let text: string;
  try {
    text = await readBodyLimited(request, PERF_REPORT_MAX_BYTES);
  } catch (err) {
    if (err instanceof BodyTooLargeError) return errorResponse(413, "payload too large");
    return errorResponse(400, "unreadable body");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return errorResponse(400, "invalid JSON");
  }

  let report;
  try {
    report = sanitizePerfReport(parsed);
  } catch (err) {
    if (err instanceof PerfSchemaError) return errorResponse(400, err.message.slice(0, 200));
    throw err;
  }

  if (report.platform.os === "Web" && !report.platform.os_version) {
    report.platform.os_version = describeBrowser(request.headers.get("user-agent") ?? "");
    if (/\.itch\.(zone|io)$/.test(request.headers.get("origin") ?? "")) {
      report.platform.os_version += " (itch.io)";
    }
  }

  try {
    await storePerfReport(report);
  } catch (err) {
    console.error("perf-report store failed", err instanceof Error ? err.message : err);
    return errorResponse(503, "storage unavailable");
  }

  // Never without a body: in browsers the game takes a 204 for a lost connection and sends again.
  return new Response("stored", { status: 200, headers: { "Cache-Control": "no-store" } });
}
