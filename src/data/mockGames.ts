import type { Game, HltbInfo } from '../types/game';

interface GameReferenceMeta {
  /** Omit hltb for multiplayer / endless / live-service games with no campaign ending */
  hltb?: HltbInfo;
  isMultiplayerOnly?: boolean;
}

/**
 * Steam AppIDs for competitive / endless / multiplayer-only titles
 * where HowLongToBeat has no meaningful completion time.
 */
export const NON_SOLO_STEAM_APPIDS = new Set<string>([
  '730',     // Counter-Strike 2
  '1172470', // Apex Legends
  '2357570', // Overwatch
  '1422450', // Deadlock
  '359550',  // Rainbow Six Siege
  '739630',  // Phasmophobia
  '4080220', // EA SPORTS FC 27
  '2669320', // EA SPORTS FC 25
  '2195250', // EA SPORTS FC 24
  '252950',  // Rocket League
  '570',     // Dota 2
  '578080',  // PUBG
  '440',     // Team Fortress 2
  '1085660', // Destiny 2
  '230410',  // Warframe
  '1938090', // Call of Duty HQ
  '2767030', // Marvel Rivals
]);

const NON_SOLO_TITLE_REGEX =
  /\b(counter-strike|cs2|apex legends|overwatch|deadlock|rainbow six|valorant|league of legends|teamfight tactics|fortnite|rocket league|dota 2|ea sports fc|fifa|pubg|marvel rivals|phasmophobia|warzone)\b/i;

export function isNonSoloGame(game: Pick<Game, 'steamAppId' | 'title'>): boolean {
  if (game.steamAppId && NON_SOLO_STEAM_APPIDS.has(game.steamAppId)) return true;
  if (NON_SOLO_TITLE_REGEX.test(game.title)) return true;
  return false;
}

/**
 * Static HowLongToBeat reference durations (Average / 100%) and multiplayer-only flags.
 * Zero fake playtime, zero fake sessions, zero fake achievements, zero fake Backloggd ratings.
 */
export const STEAM_ENRICHMENTS: Record<string, GameReferenceMeta> = {
  '1245620': { hltb: { averageHours: 60, completionistHours: 134 } },
  '1091500': { hltb: { averageHours: 62, completionistHours: 105 } },
  '367520': { hltb: { averageHours: 41, completionistHours: 64 } },
  '1086940': { hltb: { averageHours: 112, completionistHours: 170 } },
  '753640': { hltb: { averageHours: 22, completionistHours: 27 } },
  '814380': { hltb: { averageHours: 43, completionistHours: 71 } },
  '1174180': { hltb: { averageHours: 83, completionistHours: 185 } },
  '1145360': { hltb: { averageHours: 48, completionistHours: 96 } },
  '1551360': { hltb: { averageHours: 51, completionistHours: 132 } },
  '1888930': { hltb: { averageHours: 17, completionistHours: 23 } },
  '3240220': { hltb: { averageHours: 32, completionistHours: 85 } },
  '3764200': { hltb: { averageHours: 14, completionistHours: 30 } },

  // Multiplayer / Endless Games (strictly NO HowLongToBeat)
  '730': { isMultiplayerOnly: true },
  '1172470': { isMultiplayerOnly: true },
  '2357570': { isMultiplayerOnly: true },
  '1422450': { isMultiplayerOnly: true },
  '359550': { isMultiplayerOnly: true },
  '739630': { isMultiplayerOnly: true },
  '4080220': { isMultiplayerOnly: true },
};

export const TITLE_ENRICHMENTS: Record<string, GameReferenceMeta> = {
  'league of legends': { isMultiplayerOnly: true },
  'teamfight tactics': { isMultiplayerOnly: true },
  'grand theft auto v enhanced': { hltb: { averageHours: 32, completionistHours: 85 } },
  'resident evil requiem': { hltb: { averageHours: 14, completionistHours: 30 } },
  'grand theft auto vi': { hltb: { averageHours: 45, completionistHours: 110 } },
  'astro bot': { hltb: { averageHours: 11, completionistHours: 17 } },
};
