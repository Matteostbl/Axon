import type {
  BackloggdInfo,
  Game,
  HltbInfo,
  Platform,
  PlaySession,
  ScanSummary,
  SteamAchievement,
} from './game';

export interface ActiveGameSessionState {
  gameId: string;
  title: string;
  processName: string;
  startedAt: number;
  elapsedSeconds: number;
  confirmed: boolean;
  pendingLaunch: boolean;
}

export interface PlaytimeTrackerState {
  enabled: boolean;
  sessions?: ActiveGameSessionState[];
  activeGameId: string | null;
  activeGameTitle: string | null;
  processName: string;
  startedAt: number | null;
  elapsedSeconds: number;
  confirmed: boolean;
  pendingLaunch: boolean;
}

export interface PlaytimeSessionRecord {
  gameId: string;
  title: string;
  addedSeconds: number;
  totalSessionSeconds: number;
  addedMinutes: number;
  totalTrackedSeconds: number;
  lastPlayedTimestamp: number;
  session: PlaySession;
  finalized: boolean;
}

export interface PlaytimeDiskDb {
  version: number;
  games: Record<
    string,
    {
      trackedSeconds: number;
      lastPlayedTimestamp?: number;
      sessions: PlaySession[];
    }
  >;
}

export interface LocalSteamUser {
  steamId64: string;
  personaName: string;
  mostRecent: boolean;
  timestamp: number;
}

export interface SteamSyncResult {
  ok: boolean;
  source: 'steam-web-api' | 'local-public';
  steamId64: string;
  localUsers: LocalSteamUser[];
  profile: {
    steamId64: string;
    personaName: string;
    avatarUrl: string;
    profileUrl: string;
  } | null;
  playtimeByAppId: Record<
    string,
    { playtimeHours: number; lastPlayedTimestamp?: number; iconUrl?: string }
  >;
  achievementsByAppId: Record<
    string,
    {
      unlockedCount: number;
      totalCount: number;
      items: SteamAchievement[];
      personalSynced: boolean;
    }
  >;
  ownedGames?: Game[];
  syncedAt: string;
  error: string | null;
}

export interface ArtworkOptionItem {
  id: string;
  url: string;
  thumb: string;
  width: number;
  height: number;
}

export interface AutoFetchArtworksResult {
  ok: boolean;
  source: 'steamgriddb' | 'steam' | 'igdb' | 'none';
  error?: string;
  coverUrl: string;
  heroUrl: string;
  iconUrl: string;
  logoUrl: string;
  options: {
    grids: ArtworkOptionItem[];
    heroes: ArtworkOptionItem[];
    icons: ArtworkOptionItem[];
    logos: ArtworkOptionItem[];
  };
}

export interface KomaDataDocument {
  schemaVersion: number;
  app: 'AXON' | 'KOMA';
  updatedAt: string;
  profile: Record<string, unknown>;
  uiPrefs: Record<string, unknown>;
  manualGames: Game[];
  gamesMeta: Record<string, Record<string, unknown>>;
}

export interface KomaStorageStats {
  dataDir: string;
  dataFilePath: string;
  exists: boolean;
  updatedAt: string | null;
  dataBytes: number;
  artworkCount: number;
  artworkBytes: number;
  manualGamesCount: number;
  trackedGamesCount: number;
  sessionsCount: number;
  wrappedDaysCount?: number;
  wrappedYears?: number[];
  wrappedTotalSeconds?: number;
}

export interface KomaUpdaterState {
  status:
    | 'not-configured'
    | 'idle'
    | 'checking'
    | 'available'
    | 'up-to-date'
    | 'downloading'
    | 'downloaded'
    | 'error';
  configured: boolean;
  currentVersion: string;
  availableVersion: string | null;
  releaseName: string | null;
  releaseNotes: string | null;
  percent: number;
  bytesPerSecond: number;
  transferred: number;
  total: number;
  repoSlug: string | null;
  lastCheckedAt: string | null;
  error: string | null;
}

export interface RecentActivityDay {
  dateKey: string;
  weekdayIndex: number;
  dayNumber: number;
  monthNumber?: number;
  totalSeconds: number;
  sessions: number;
  topGameId: string | null;
  topGameTitle: string | null;
}

export interface PeriodTopGame {
  gameId: string;
  title: string;
  platform: string;
  totalSeconds: number;
  sharePercent: number;
}

export interface ArchivedSessionEntry {
  id: string;
  gameId: string;
  title: string;
  platform: string;
  startedAt: number;
  endedAt: number;
  dateKey: string;
  durationSeconds: number;
  source?: string;
}

export interface WrappedYearReport {
  year: number;
  hasData: boolean;
  totalSeconds: number;
  totalHours: number;
  totalSessions: number;
  averageSessionSeconds?: number;
  activeDays: number;
  streaks: {
    longestStreakDays: number;
    longestStreakStart: string | null;
    longestStreakEnd: string | null;
  };
  topGames: Array<{
    gameId: string;
    title: string;
    platform: string;
    totalSeconds: number;
    totalHours: number;
    sharePercent: number;
    sessions: number;
    longestSessionSeconds: number;
    daysPlayedCount: number;
    firstPlayedInYearAt: string | null;
    lastPlayedInYearAt: string | null;
  }>;
  monthlyBreakdown: Array<{
    month: number;
    monthKey: string;
    totalSeconds: number;
    totalHours: number;
    sessions: number;
    topGameId: string | null;
    topGameTitle: string | null;
  }>;
  weekdayBreakdown: number[];
  hourlyProfile: number[];
  playerArchetype: 'night_owl' | 'evening_gamer' | 'afternoon_player' | 'early_bird' | 'balanced';
  platformBreakdown: Array<{
    platform: string;
    totalSeconds: number;
    totalHours: number;
    sessions: number;
    sharePercent: number;
  }>;
  longestSession: {
    sessionId: string;
    gameId: string;
    title: string;
    platform: string;
    startedAt: number;
    endedAt: number;
    dateKey: string;
    durationSeconds: number;
  } | null;
  newGamesDiscovered: Array<{
    gameId: string;
    title: string;
    platform: string;
    firstTrackedAt: string;
  }>;
  perfect100Games: Array<{
    gameId: string;
    title: string;
    steamAppId?: string;
    totalAchievements: number;
    completedAt: string;
  }>;
  dailyHeatmap: Record<
    string,
    {
      totalSeconds: number;
      sessions: number;
      games: Record<string, number>;
    }
  >;
}

export interface RecentActivitySummary {
  report?: WrappedYearReport;
  year: number;
  month: number;
  last7Days: RecentActivityDay[];
  last7TotalSeconds: number;
  last7TotalSessions: number;
  previous7TotalSeconds?: number;
  topLast7Games?: PeriodTopGame[];
  last30Days?: RecentActivityDay[];
  last30TotalSeconds?: number;
  last30TotalSessions?: number;
  topLast30Games?: PeriodTopGame[];
  monthTotalSeconds: number;
  monthTotalSessions: number;
  monthActiveDays: number;
  topMonthGames: PeriodTopGame[];
  recentSessions?: ArchivedSessionEntry[];
  currentStreakDays: number;
  totalDaysArchived: number;
  totalSecondsYear: number;
  availableYears?: number[];
}

export interface GlobalGameSearchItem {
  id: string;
  slug: string;
  title: string;
  year: string | null;
  coverUrl: string;
  platforms: string[];
}

export interface CommunityFeatureItem {
  id: number;
  number: number;
  title: string;
  body: string;
  url: string;
  author: string;
  votes: number;
  comments: number;
  status: 'open' | 'planned' | 'in-progress';
  labels: string[];
  createdAt: string;
}

export interface AppDiagnosticsInfo {
  appVersion: string;
  electronVersion: string;
  platform: string;
  arch: string;
  osRelease: string;
  repoSlug: string;
}

export interface DisplayOptionInfo {
  id: string;
  label: string;
  nativeWidth: number;
  nativeHeight: number;
  bounds: { x: number; y: number; width: number; height: number };
  scaleFactor: number;
  isPrimary: boolean;
}

export interface AudioDeviceInfo {
  id: string;
  name: string;
  isDefault: boolean;
}

export interface LibraryCachePayload {
  savedAt: string;
  games: Game[];
  steamSyncInfo?: SteamSyncResult | null;
}

export interface KomaNativeWindowBridge {
  isNativeApp: boolean;
  readonly appVersion?: string;
  minimize: () => Promise<void>;
  toggleMaximize: () => Promise<boolean>;
  close: () => Promise<void>;
  quitApp?: () => Promise<boolean>;
  shutdownPc?: () => Promise<boolean>;
  setFullscreen: (enabled: boolean) => Promise<void>;
  getDisplays?: () => Promise<DisplayOptionInfo[]>;
  getAudioDevices?: () => Promise<AudioDeviceInfo[]>;
  setBackgroundPrefs: (prefs: {
    keepInTray?: boolean;
    xboxGuideGlobal?: boolean;
    hideOnGameLaunch?: boolean;
    reopenAfterGameExit?: boolean;
    consoleDisplayId?: string;
    launchGamesOnConsoleDisplay?: boolean;
    consoleAudioDeviceId?: string;
  }) => Promise<boolean>;
  getLoginItemStatus?: () => Promise<{ openAtLogin: boolean; packaged: boolean }>;
  setLoginItem?: (payload: {
    openAtLogin: boolean;
    startMinimized?: boolean;
  }) => Promise<{ ok: boolean; openAtLogin: boolean; error?: string }>;
  getShortcutStatus?: () => Promise<{
    desktopExists: boolean;
    startMenuExists: boolean;
    taskbarPinned: boolean;
  }>;
  createDesktopShortcut?: () => Promise<{
    ok: boolean;
    path?: string;
    status?: { desktopExists: boolean; startMenuExists: boolean; taskbarPinned: boolean };
    error?: string;
  }>;
  pinToTaskbar?: () => Promise<{
    ok: boolean;
    alreadyPinned?: boolean;
    message?: string;
    status?: { desktopExists: boolean; startMenuExists: boolean; taskbarPinned: boolean };
    error?: string;
  }>;
  getGamepadStatus: () => Promise<{ connected: boolean; battery: number }>;
  loadLibraryCache: () => Promise<LibraryCachePayload | null>;
  saveLibraryCache: (payload: LibraryCachePayload) => Promise<boolean>;
  dataLoad: () => Promise<KomaDataDocument | null>;
  dataSave: (payload: {
    profile: unknown;
    uiPrefs: unknown;
    manualGames: Game[];
    gamesMeta: unknown;
  }) => Promise<{ ok: boolean; filePath?: string; updatedAt?: string; error?: string }>;
  dataStats: () => Promise<KomaStorageStats>;
  dataOpenDir: () => Promise<boolean>;
  dataExport: (payload?: {
    liveData?: {
      profile: unknown;
      uiPrefs: unknown;
      manualGames: Game[];
      gamesMeta: unknown;
    };
    includeApiKeys?: boolean;
    includeArtworks?: boolean;
  }) => Promise<{
    ok: boolean;
    canceled?: boolean;
    filePath?: string;
    sizeBytes?: number;
    artworksCount?: number;
    gamesCount?: number;
    manualCount?: number;
    error?: string;
  }>;
  dataImport: () => Promise<{
    ok: boolean;
    canceled?: boolean;
    data?: KomaDataDocument;
    restoredArtworks?: number;
    restoredGamesCount?: number;
    restoredManualCount?: number;
    error?: string;
  }>;
  wrappedOverview?: () => Promise<{
    filePath: string;
    years: number[];
    totalDaysRecorded: number;
    totalSessionsRecorded: number;
    totalSecondsRecorded: number;
    currentYear: number;
    currentYearDays: number;
    currentYearSeconds: number;
    currentYearSessions: number;
  }>;
  wrappedReport?: (year?: number) => Promise<WrappedYearReport>;
  wrappedActivity?: (period?: string, year?: number) => Promise<RecentActivitySummary>;
  updaterGetState?: () => Promise<KomaUpdaterState | null>;
  updaterCheck?: () => Promise<KomaUpdaterState | null>;
  updaterDownload?: () => Promise<{ ok: boolean; error?: string; state?: KomaUpdaterState }>;
  updaterInstall?: () => Promise<boolean>;
  onUpdaterStatus?: (cb: (state: KomaUpdaterState) => void) => () => void;
  scanGames: () => Promise<ScanSummary>;
  launchGame: (payload: {
    title?: string;
    platform: Platform;
    steamAppId?: string;
    epicAppName?: string;
    riotClientExe?: string;
    riotProduct?: string;
    executablePath?: string;
    customExecutablePath?: string;
    launchArgs?: string;
    action?: 'launch' | 'install';
  }) => Promise<{ ok: boolean; message: string }>;
  getSteamAchievements: (
    appId: string,
    opts?: { steamId64?: string; steamApiKey?: string; force?: boolean }
  ) => Promise<{
    unlockedCount: number;
    totalCount: number;
    items: SteamAchievement[];
    personalSynced?: boolean;
  }>;
  syncSteam: (opts?: {
    steamId64?: string;
    steamApiKey?: string;
    installedAppIds?: string[];
    includeUninstalled?: boolean;
    fastMode?: boolean;
    force?: boolean;
  }) => Promise<SteamSyncResult>;
  getBackloggd: (title: string) => Promise<BackloggdInfo | null>;
  getHltb: (payload: { title: string; steamAppId?: string }) => Promise<HltbInfo | null>;
  searchGlobalGames?: (query: string) => Promise<GlobalGameSearchItem[]>;
  getGlobalGameCover?: (slug: string) => Promise<string>;
  openExternal: (url: string) => Promise<boolean>;
  getDiagnostics?: () => Promise<AppDiagnosticsInfo>;
  listFeatureRequests?: (opts?: { force?: boolean }) => Promise<{
    ok: boolean;
    repoSlug: string;
    items: CommunityFeatureItem[];
    cached?: boolean;
    error?: string;
  }>;
  openFolder: (folderPath: string) => Promise<boolean>;
  pickExecutable: (opts?: { defaultPath?: string }) => Promise<{
    ok: boolean;
    path?: string;
    suggestedTitle?: string;
    iconUrl?: string;
    canceled?: boolean;
    error?: string;
  }>;
  pickArtwork: (payload: {
    gameId: string;
    slot: 'hero' | 'cover' | 'icon' | 'logo';
  }) => Promise<{ ok: boolean; url?: string; canceled?: boolean; error?: string }>;
  autoFetchArtworks: (payload: {
    gameId?: string;
    title: string;
    steamAppId?: string;
    steamGridDbApiKey?: string;
    downloadLocal?: boolean;
  }) => Promise<AutoFetchArtworksResult>;
  downloadArtworkUrl: (payload: {
    gameId: string;
    slot: 'hero' | 'cover' | 'icon' | 'logo';
    url: string;
  }) => Promise<{ ok: boolean; url: string }>;
  trackerSyncGames: (
    games: Array<{
      source?: Game['source'];
      id: string;
      title: string;
      platform: Platform;
      installed: boolean;
      installPath?: string;
      executablePath?: string;
      customProcessName?: string;
    }>
  ) => Promise<boolean>;
  trackerNotifyLaunch: (payload: {
    gameId: string;
    title: string;
  }) => Promise<PlaytimeTrackerState | null>;
  trackerStop: (gameId: string) => Promise<(PlaytimeTrackerState & { closeRequested: boolean }) | null>;
  trackerGetState: () => Promise<PlaytimeTrackerState | null>;
  trackerGetDb: () => Promise<PlaytimeDiskDb>;
  trackerSetEnabled: (enabled: boolean) => Promise<boolean>;
  onPlaytimeUpdate: (cb: (state: PlaytimeTrackerState) => void) => () => void;
  onSessionRecorded: (cb: (record: PlaytimeSessionRecord) => void) => () => void;
  onXboxGuide: (cb: (data: { forceTv: boolean; toggleGuideMenu?: boolean }) => void) => () => void;
  onGamepadAction: (cb: (action: string) => void) => () => void;
  onGamepadStatus: (cb: (status: { connected: boolean; battery: number }) => void) => () => void;
  onPowerMode?: (cb: (state: { lowPower: boolean; inGame: boolean }) => void) => () => void;
}

declare global {
  interface Window {
    komaWindow?: KomaNativeWindowBridge;
  }
}
