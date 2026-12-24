import type { PerfReport, StoredPerfReport } from "@/lib/perf-report-schema";

/**
 * Who a session report comes from.
 *
 * `test`: started by an automated check (emulator, software rendering, or one of our PCs with nobody
 * at the controls). `team`: played by hand on one of our PCs, or marked as ours in the admin.
 * `player`: everything else. An install that was marked by hand always keeps that mark.
 */
export type SessionOrigin = "player" | "team" | "test";
export type InstallLabel = "team" | "player";

/** The PCs that also run the automated checks (pop-os and desk). */
const OUR_PCS = [
  { cpu: "Ryzen 9 5900XT", cores: 32 },
  { cpu: "i7-14700", cores: 28, gpu: "UHD Graphics 770" },
];

function isEmulated(r: PerfReport): boolean {
  return /android emulator|swiftshader|llvmpipe|lavapipe|softpipe/i.test(r.platform?.gpu ?? "");
}

function isOurPc(r: PerfReport): boolean {
  const p = r.platform;
  return OUR_PCS.some(
    (pc) =>
      p?.cpu?.includes(pc.cpu) && p.cpu_cores === pc.cores && (!pc.gpu || p.gpu?.includes(pc.gpu)),
  );
}

/** Something only a person does; the automated runs load a colony and just let it run. */
function hasInput(r: PerfReport): boolean {
  const g = r.gameplay;
  if (!g) return false;
  return (
    Object.keys(g.actions?.placed ?? {}).length > 0 ||
    Object.keys(g.actions?.removed ?? {}).length > 0 ||
    (g.actions?.feedback_opened ?? 0) > 0 ||
    (g.tutorial?.steps_completed?.length ?? 0) > 0
  );
}

/** Judged from one report alone, for the moment it arrives. */
export function looksAutomated(r: PerfReport): boolean {
  return isEmulated(r) || (isOurPc(r) && !hasInput(r));
}

/** Origin per session id. One session with input makes all sessions of that install hand-played. */
export function sessionOrigins(
  reports: StoredPerfReport[],
  labels: Record<string, InstallLabel>,
): Map<string, SessionOrigin> {
  const played = new Set(reports.filter(hasInput).map((r) => r.install_id));
  return new Map(
    reports.map((r): [string, SessionOrigin] => {
      const label = labels[r.install_id];
      if (label) return [r.session_id, label];
      if (isEmulated(r)) return [r.session_id, "test"];
      if (isOurPc(r)) return [r.session_id, played.has(r.install_id) ? "team" : "test"];
      return [r.session_id, "player"];
    }),
  );
}

/** "Safari on iPhone": the browser tells the game nothing about the device. */
export function describeBrowser(userAgent: string): string {
  const pick = (rules: [RegExp, string][]) => rules.find(([rule]) => rule.test(userAgent))?.[1];
  const browser = pick([
    [/Edg/, "Edge"],
    [/OPR\//, "Opera"],
    [/SamsungBrowser/, "Samsung Internet"],
    [/Firefox|FxiOS/, "Firefox"],
    [/Chrome|CriOS/, "Chrome"],
    [/Safari/, "Safari"],
  ]);
  const system = pick([
    [/iPhone/, "iPhone"],
    [/iPad/, "iPad"],
    [/Android/, "Android"],
    [/Windows/, "Windows"],
    [/Macintosh/, "Mac"],
    [/CrOS/, "Chromebook"],
    [/Linux/, "Linux"],
  ]);
  return browser && system ? `${browser} on ${system}` : (browser ?? system ?? "");
}
