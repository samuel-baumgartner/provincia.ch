import { cookies } from "next/headers";

export const ADMIN_COOKIE_NAME = "provincia_admin_auth";

const DEV_FALLBACK_PASSWORD = "Q7mP2xV9rL4c";
const SESSION_PAYLOAD = "provincia-admin-session-v1";

/**
 * Returns the configured admin password, or `""` in production when unset
 * so a leaked dev default never grants access to production data.
 */
export function configuredAdminPassword(): string {
  const fromEnv = process.env.ADMIN_PASSWORD?.trim() ?? "";
  if (fromEnv) return fromEnv;
  return process.env.NODE_ENV === "production" ? "" : DEV_FALLBACK_PASSWORD;
}

/** Edge-safe constant-time string comparison. */
function safeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.length !== bb.length || ab.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i += 1) {
    diff |= ab[i] ^ bb[i];
  }
  return diff === 0;
}

/** Derives the signed HMAC-SHA256 session token for the admin cookie (Edge + Node). */
export async function computeAdminSessionToken(): Promise<string> {
  const secret = configuredAdminPassword();
  if (!secret) return "";
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(SESSION_PAYLOAD));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function verifyAdminPassword(candidate: string): boolean {
  const expected = configuredAdminPassword();
  return expected.length > 0 && safeEqual(candidate, expected);
}

export async function isValidAdminCookie(cookieValue: string | undefined): Promise<boolean> {
  if (!cookieValue) return false;
  const expected = await computeAdminSessionToken();
  return expected.length > 0 && safeEqual(cookieValue, expected);
}

export async function isAdminAuthed(): Promise<boolean> {
  const cookieStore = await cookies();
  return isValidAdminCookie(cookieStore.get(ADMIN_COOKIE_NAME)?.value);
}

/**
 * Auth check for admin & agent-readable JSON endpoints.
 * Accepts either a valid signed admin cookie OR `Authorization: Bearer <token>`
 * matching an explicitly configured `AGENT_API_TOKEN` (or env-set `ADMIN_PASSWORD`
 * in non-production / when `AGENT_API_TOKEN` is unset and `ADMIN_PASSWORD` is configured).
 */
export async function isAdminOrAgentRequest(request: Request): Promise<boolean> {
  if (await isAdminAuthed()) return true;
  const auth = request.headers.get("authorization") ?? "";
  if (!auth.toLowerCase().startsWith("bearer ")) return false;
  const token = auth.slice(7).trim();
  if (!token) return false;
  const agentToken = process.env.AGENT_API_TOKEN?.trim() ?? "";
  if (agentToken) return safeEqual(token, agentToken);
  const adminPassword = configuredAdminPassword();
  return adminPassword.length > 0 && safeEqual(token, adminPassword);
}
