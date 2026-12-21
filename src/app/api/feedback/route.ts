import { after } from "next/server";
import {
  FEEDBACK_MAX_BYTES,
  FeedbackSchemaError,
  sanitizeFeedbackSubmission,
} from "@/lib/feedback-schema";
import {
  hitFeedbackRateLimit,
  notifyFeedbackDiscord,
  storeFeedbackReport,
} from "@/lib/feedback-reports";
import { hashClientIp, perfStorageMode } from "@/lib/perf-reports";

/**
 * In-game player feedback & bug reports.
 *
 * POST JSON ≤ 780 KiB → 201 `{ ok: true, id }` · 400 schema failure · 413 too large ·
 * 429 rate-limited (20/hour per salted IP hash) · 503 storage unavailable.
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
  if (declared !== null && Number(declared) > FEEDBACK_MAX_BYTES) {
    return errorResponse(413, "payload too large");
  }

  if (perfStorageMode() === "unavailable") {
    return errorResponse(503, "storage unavailable");
  }

  try {
    const limit = await hitFeedbackRateLimit(hashClientIp(clientIp(request)));
    if (!limit.allowed) {
      return errorResponse(429, "rate limited", { "Retry-After": String(limit.retryAfterS) });
    }
  } catch (err) {
    console.error("feedback rate limit failed", err instanceof Error ? err.message : err);
    return errorResponse(503, "storage unavailable");
  }

  let text: string;
  try {
    text = await readBodyLimited(request, FEEDBACK_MAX_BYTES);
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

  let validated;
  try {
    validated = sanitizeFeedbackSubmission(parsed);
  } catch (err) {
    if (err instanceof FeedbackSchemaError) return errorResponse(400, err.message.slice(0, 200));
    throw err;
  }

  try {
    const stored = await storeFeedbackReport(
      validated.submission,
      validated.screenshotBytes,
      validated.saveBytes,
    );
    after(() => notifyFeedbackDiscord(stored));
    return Response.json(
      { ok: true, id: stored.id },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    console.error("feedback store failed", err instanceof Error ? err.message : err);
    return errorResponse(503, "storage unavailable");
  }
}
