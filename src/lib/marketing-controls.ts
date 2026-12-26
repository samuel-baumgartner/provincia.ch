import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  readMarketingState,
  readMarketingStateOrEmpty,
  updateMarketingState,
  type MarketingState,
} from "./marketing-state";

const CONTROLS_PATH = path.resolve(process.cwd(), "reports/marketing-controls.json");

export type MarketingControls = {
  masterPublish: boolean;
  redditAutoPost: boolean;
  xAutoPost: boolean;
  discordAutoPost: boolean;
  redditDryRun: boolean;
  socialDryRun: boolean;
  itch: {
    pageReady: boolean;
    pageUrl: string;
    coverReady: boolean;
    demoLinked: boolean;
    tagsSet: boolean;
  };
  reddit: {
    maxHelpfulPerDay: number;
    maxPromoPerDay: number;
    maxCommentsPerDay: number;
    minHelpfulPerPromo: number;
    minAccountAgeDays: number;
    minKarma: number;
    maxActionsPerRun: number;
    subCooldownHours: number;
    dayRunProbability: number;
    sessionSpanMinutes: number;
    lurkFetchesPerRun: number;
  };
  updatedAt: string | null;
  updatedBy: string | null;
};

export function defaultMarketingControls(): MarketingControls {
  return {
    masterPublish: false,
    redditAutoPost: false,
    xAutoPost: false,
    discordAutoPost: true,
    redditDryRun: false,
    socialDryRun: false,
    itch: {
      pageReady: false,
      pageUrl: "",
      coverReady: false,
      demoLinked: false,
      tagsSet: false,
    },
    reddit: {
      maxHelpfulPerDay: 3,
      maxPromoPerDay: 1,
      maxCommentsPerDay: 4,
      minHelpfulPerPromo: 3,
      minAccountAgeDays: 30,
      minKarma: 100,
      maxActionsPerRun: 4,
      subCooldownHours: 12,
      dayRunProbability: 0.8,
      sessionSpanMinutes: 30,
      lurkFetchesPerRun: 8,
    },
    updatedAt: null,
    updatedBy: null,
  };
}

function withDefaults(raw: Partial<MarketingControls>): MarketingControls {
  const base = defaultMarketingControls();
  return {
    ...base,
    ...raw,
    itch: { ...base.itch, ...(raw.itch ?? {}) },
    reddit: { ...base.reddit, ...(raw.reddit ?? {}) },
  };
}

function controlsFromFile(): MarketingControls {
  const base = defaultMarketingControls();
  if (!existsSync(CONTROLS_PATH)) return base;
  try {
    const raw = JSON.parse(readFileSync(CONTROLS_PATH, "utf8")) as Partial<MarketingControls>;
    return withDefaults(raw);
  } catch {
    return base;
  }
}

/** The newer of the admin's saved controls and the file in the repo. */
function mergeState(state: MarketingState): MarketingControls {
  const file = controlsFromFile();
  const saved = state.controls;
  return saved && (saved.updatedAt ?? "") >= (file.updatedAt ?? "") ? withDefaults(saved) : file;
}

export async function getMarketingControls(): Promise<MarketingControls> {
  return mergeState(await readMarketingStateOrEmpty());
}

export async function saveMarketingControls(
  partial: Partial<MarketingControls>,
  updatedBy = "admin",
): Promise<MarketingControls> {
  const current = mergeState(await readMarketingState());
  const next: MarketingControls = {
    ...current,
    ...partial,
    itch: { ...current.itch, ...(partial.itch ?? {}) },
    reddit: { ...current.reddit, ...(partial.reddit ?? {}) },
    updatedAt: new Date().toISOString(),
    updatedBy,
  };
  await updateMarketingState({ controls: next });
  return next;
}

export { CONTROLS_PATH };
