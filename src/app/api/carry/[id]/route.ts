import { CARRY_MAX_BYTES, isCarryId, readColony, storeColony, withinRateLimit } from "@/lib/carried-colonies";
import { BodyTooLargeError, clientIp, readBytesLimited } from "@/lib/request-body";

/**
 * A colony on its way to another device; see lib/carried-colonies.ts.
 *
 * PUT encrypted bytes (700 KiB at most): 200 stored, 409 id taken, 413 too large, 429 too often,
 * 503 no room today or no storage. GET: the bytes, or 404 when there is none (any more).
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The game also runs on other origins (itch.io). Whoever has an id holds the code anyway.
const HEADERS = {
  "Cache-Control": "no-store",
  "Access-Control-Allow-Origin": "*",
  "Cross-Origin-Resource-Policy": "cross-origin",
};

type Context = { params: Promise<{ id: string }> };

// Never without a body: in browsers the game takes a 204 for a lost connection.
const answer = (status: number) =>
  new Response(status === 200 ? "kept" : "refused", { status, headers: HEADERS });

function failed(err: unknown) {
  if (err instanceof BodyTooLargeError) return answer(413);
  console.error("carry failed", err instanceof Error ? err.message : err);
  return answer(503);
}

export function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      ...HEADERS,
      "Access-Control-Allow-Methods": "GET, PUT",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Max-Age": "86400",
    },
  });
}

export async function PUT(request: Request, { params }: Context) {
  const { id } = await params;
  if (!isCarryId(id)) return answer(400);
  try {
    if (!(await withinRateLimit("put", clientIp(request)))) return answer(429);
    const bytes = await readBytesLimited(request, CARRY_MAX_BYTES);
    if (bytes.byteLength === 0) return answer(400);
    return answer({ stored: 200, taken: 409, full: 503 }[await storeColony(id, bytes)]);
  } catch (err) {
    return failed(err);
  }
}

export async function GET(request: Request, { params }: Context) {
  const { id } = await params;
  if (!isCarryId(id)) return answer(400);
  try {
    if (!(await withinRateLimit("get", clientIp(request)))) return answer(429);
    const bytes = await readColony(id);
    if (!bytes) return answer(404);
    return new Response(new Uint8Array(bytes), {
      headers: { ...HEADERS, "Content-Type": "application/octet-stream" },
    });
  } catch (err) {
    return failed(err);
  }
}
