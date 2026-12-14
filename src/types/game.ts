export type Platform =
  | 'steam'
  | 'epic'
  | 'gog'
  | 'riot'
  | 'rockstar'
  | 'xbox'
  | 'ubisoft'
  | 'ea'
  | 'local'
  | 'emulator';

export type AppMode = 'desktop' | 'tv';
export type DesktopView = 'library' | 'planner' | 'stats' | 'detail';
export type SortOption = 'alphabetical' | 'recent' | 'playtime' | 'achievements';
export type ViewLayout = 'grid' | 'list';
export type TvTab = 'recent' | 'library' | 'favorites' | 'achievements' | 'playtime';

export interface GameCollection {
  id: string;
  name: string;
}

export type PlannerStatus = 'playing' | 'planned' | 'completed';

export interface PlannerItem {
  id: string;
  gameId?: string;
  title: string;
  coverUrl?: string;
  platform?: Platform | 'custom';
  status: PlannerStatus;
  targetWhen?: string;
  estimatedHours?: number;
  note?: string;
  addedAt: string;
  completedAt?: string;
}

export interface AdvancedFilters {
  installStatus: 'all' | 'installed' | 'uninstalled';
  platforms: Platform[];
  playtime: 'all' | 'never' | 'played' | '10h' | '50h';
  onlyFavorites: boolean;
  onlyPerfect100: boolean;
  onlyWithSteamAch: boolean;
  gameType: 'all' | 'solo' | 'multiplayer';
}

export const DEFAULT_ADVANCED_FILTERS: AdvancedFilters = {
  installStatus: 'all',
  platforms: [],
  playtime: 'all',
  onlyFavorites: false,
  onlyPerfect100: false,
  onlyWithSteamAch: false,
  gameType: 'all',
};

export interface SteamAchievement {
  id: string;
  name: string;
  description: string;
  iconUrl: string;
  lockedIconUrl?: string;
  unlocked: boolean;
  unlockedAt?: string;
  unlockTimestamp?: number;
  globalRarityPercent: number;
}

export interface PlaySession {
  id: string;
  dateLabel: string;
  timeRange: string;
  durationMinutes: number;
}

export interface HltbInfo {
  averageHours: number;
  completionistHours: number;
}

export interface BackloggdInfo {
  rating: number; // 0 to 5
  ratingsCountLabel: string;
  distribution: number[]; // 10 bars: 0.5★ -> 5.0★ normalized 0..100
  url: string;
}

export interface Game {
  id: string;
  title: string;
  platform: Platform;
  steamAppId?: string;
  epicAppName?: string;
  riotClientExe?: string;
  riotProduct?: string;
  installPath?: string;
  executablePath?: string;
  customExecutablePath?: string;
  launchArgs?: string;
  customProcessName?: string;
  sizeBytes?: number;
  installed: boolean;
  isFavorite?: boolean;
  isHidden?: boolean;
  isRunning?: boolean;
  collectionIds?: string[];
  source: 'scanned' | 'manual' | 'mock';

  // Visual asset slots (square game icon, 2:3 cover, 16:9 / 4K hero, transparent PNG logo)
  iconUrl?: string;
  coverUrl: string;
  coverFallbackUrl?: string;
  heroUrl: string;
  heroFallbackUrl?: string;
  logoUrl?: string;

  // Playtime & History (local tracking)
  playtimeHours: number;
  avgSessionMinutes: number;
  lastPlayedTimestamp?: number;
  lastPlayedLabel?: string;
  sessions: PlaySession[];

  // Optional community discovery cards (HLTB & Backloggd)
  hltb?: HltbInfo;
  backloggd?: BackloggdInfo;

  // Steam Achievements ONLY (undefined for non-Steam platforms!)
  steamAchievements?: {
    unlockedCount: number;
    totalCount: number;
    items: SteamAchievement[];
  };
}

export interface ScanSummary {
  scannedAt: string;
  durationMs: number;
  steamLibrariesFound: string[];
  counts: Record<Platform, number>;
  games: Game[];
}
