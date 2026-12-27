// DevTalk release cadence: at most one devtalk goes live per 7 days.
//
// Authors (agents included) may add posts at any pace. A post's release date is
// its frontmatter `date`, pushed back until it is at least MIN_GAP_DAYS after the
// previous post's release. Posts whose release date is still ahead stay off the
// site, the social drafts, the Reddit bot and the itch copy until that day.
// Posts dated before CADENCE_START were already live and keep their own dates.
//
// Shared by the Next.js site (src/lib/devtalks.ts) and the node scripts.

import { readFileSync, readdirSync, existsSync } from "node:fs";
import path from "node:path";
import matter from "gray-matter";

export const DEVTALK_MIN_GAP_DAYS = 7;
export const DEVTALK_CADENCE_START = "2026-12-21";
export const DEV_TALKS_DIR = path.join(process.cwd(), "content", "devtalks");

/** @param {string} isoDate YYYY-MM-DD  @param {number} days */
export function addDays(isoDate, days) {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function todayUtc() {
  return new Date().toISOString().slice(0, 10);
}

/** @param {unknown} value */
function normalizeDate(value) {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
  return "1970-01-01";
}

/**
 * @param {{ slug: string, date: string }[]} entries non-draft posts
 * @returns {Map<string, string>} slug -> release date (YYYY-MM-DD)
 */
export function computeDevTalkReleaseDates(entries) {
  const ordered = [...entries].sort((a, b) =>
    a.date === b.date ? a.slug.localeCompare(b.slug) : a.date < b.date ? -1 : 1,
  );
  /** @type {Map<string, string>} */
  const out = new Map();
  /** @type {string | null} */
  let previous = null;
  for (const entry of ordered) {
    let release = entry.date;
    if (entry.date >= DEVTALK_CADENCE_START && previous !== null) {
      const earliest = addDays(previous, DEVTALK_MIN_GAP_DAYS);
      if (release < earliest) release = earliest;
    }
    out.set(entry.slug, release);
    if (previous === null || release > previous) previous = release;
  }
  return out;
}

/**
 * Reads content/devtalks and returns the release date of every non-draft post.
 * @param {string} [dir]
 * @returns {Map<string, string>}
 */
export function readDevTalkReleaseDates(dir = DEV_TALKS_DIR) {
  if (!existsSync(dir)) return new Map();
  const entries = readdirSync(dir)
    .filter((name) => name.endsWith(".md") && name.toLowerCase() !== "readme.md")
    .map((filename) => {
      const data = matter(readFileSync(path.join(dir, filename), "utf8")).data;
      if (data.draft === true || data.draft === "true") return null;
      return { slug: filename.replace(/\.md$/, ""), date: normalizeDate(data.date) };
    })
    .filter((entry) => entry !== null);
  return computeDevTalkReleaseDates(/** @type {{slug: string, date: string}[]} */ (entries));
}

/**
 * True when the post is not a draft and its release date has arrived.
 * @param {string} slug
 * @param {Map<string, string>} [releaseDates]
 * @param {string} [today]
 */
export function isDevTalkReleased(slug, releaseDates = readDevTalkReleaseDates(), today = todayUtc()) {
  const release = releaseDates.get(slug);
  return release !== undefined && release <= today;
}
