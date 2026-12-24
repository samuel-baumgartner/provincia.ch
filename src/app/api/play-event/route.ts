import { countPlayEvent, isPlayEvent } from "@/lib/play-page-stats";
import { hashClientIp, hitPerfRateLimit } from "@/lib/perf-reports";
import { BodyTooLargeError, clientIp, readBytesLimited } from "@/lib/request-body";

/** Counts one step on /play: POST "visit", "start" or "colony". Stores a number per day, no visitor. */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BOTS = /bot|crawl|spider|preview|headless|lighthouse|facebookexternalhit|curl|python/i;
const answer = (status: number) =>
  new Response(status === 200 ? "ok" : "refused", { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  const agent = request.headers.get("user-agent") ?? "";
  if (!agent || BOTS.test(agent)) return answer(200);
  try {
    const event = new TextDecoder().decode(await readBytesLimited(request, 16));
    if (!isPlayEvent(event)) return answer(400);
    const limit = await hitPerfRateLimit(hashClientIp(`play:${clientIp(request)}`));
    if (!limit.allowed) return answer(429);
    await countPlayEvent(event, /Mobi|Android|iPhone|iPad/.test(agent) ? "phone" : "computer");
    return answer(200);
  } catch (err) {
    if (err instanceof BodyTooLargeError) return answer(413);
    console.error("play-event failed", err instanceof Error ? err.message : err);
    return answer(503);
  }
}
