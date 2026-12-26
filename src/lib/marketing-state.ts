import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { MarketingControls } from "./marketing-controls";

/**
 * What the admin page changed: saved controls, and the reason text of the last
 * soft halt that was cleared (a new halt has a new reason, so it shows again).
 * Lives in the site's Redis, because files on Vercel are read-only. Without Redis
 * (local dev) it is a file in data/, which git ignores.
 */
export type MarketingState = {
  controls?: MarketingControls;
  haltCleared?: string;
};

const KEY = "marketing:state";
const LOCAL_FILE = path.join(process.cwd(), "data", "marketing-state.json");

async function redis(command: string[]): Promise<{ result: unknown } | null> {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim() || process.env.KV_REST_API_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim() || process.env.KV_REST_API_TOKEN?.trim();
  if (!url || !token) {
    if (process.env.VERCEL) throw new Error("Redis is not configured");
    return null;
  }
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(command),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Redis answered ${res.status}`);
  return (await res.json()) as { result: unknown };
}

/** Throws when the store cannot be read. */
export async function readMarketingState(): Promise<MarketingState> {
  const reply = await redis(["GET", KEY]);
  if (reply) return reply.result ? (JSON.parse(String(reply.result)) as MarketingState) : {};
  try {
    return JSON.parse(await readFile(LOCAL_FILE, "utf8")) as MarketingState;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw err;
  }
}

/** For pages: falls back to the files in reports/ when the store cannot be read. */
export async function readMarketingStateOrEmpty(): Promise<MarketingState> {
  try {
    return await readMarketingState();
  } catch (err) {
    console.error("Marketing state unavailable:", err);
    return {};
  }
}

export async function updateMarketingState(patch: MarketingState): Promise<void> {
  const json = JSON.stringify({ ...(await readMarketingState()), ...patch });
  if (await redis(["SET", KEY, json])) return;
  await mkdir(path.dirname(LOCAL_FILE), { recursive: true });
  await writeFile(LOCAL_FILE, `${json}\n`, "utf8");
}
