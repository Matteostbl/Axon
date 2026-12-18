import { withoutRiotChannel } from './riotCache';
import { isNonSoloGame, STEAM_ENRICHMENTS, TITLE_ENRICHMENTS } from '../data/mockGames';
import {
  DEFAULT_ADVANCED_FILTERS,
  type AdvancedFilters,
  type BackloggdInfo,
  type Game,
  type GameCollection,
  type HltbInfo,
  type PlannerItem,
  type Platform,
  type PlaySession,
  type ScanSummary,
  type SortOption,
  type SteamAchievement,
} from '../types/game';
import type {
  AutoFetchArtworksResult,
  KomaDataDocument,
  KomaStorageStats,
  LibraryCachePayload,
} from '../types/electron';
import { DEFAULT_SETTINGS, loadAppSettings, saveAppSettings, type AppSettings } from '../data/avatars';

const MANUAL_GAMES_KEY = 'koma:v01:manual-games';
const USER_META_KEY = 'koma:v01:user-meta';
const UI_PREFS_KEY = 'koma:v03:ui-prefs';
const FAST_CACHE_KEY = 'koma:v03:fast-library';

export interface PersistedUiPrefs {
  sortBy: SortOption;
  pinInstalledTop: boolean;
  sortRecentSidebar: boolean;
  sidebarWidth: number;
  scope: string; // 'all' | 'installed' | 'favorites' | 'hidden' | 'col:<id>'
  collections: GameCollection[];
  plannerItems: PlannerItem[];
  advancedFilters: AdvancedFilters;
}

export const DEFAULT_COLLECTIONS: GameCollection[] = [
  { id: 'col-to-finish', name: 'À finir' },
  { id: 'col-coop', name: 'Coop & Multi' },
];

export const DEFAULT_UI_PREFS: PersistedUiPrefs = {
  sortBy: 'recent',
  pinInstalledTop: true,
  sortRecentSidebar: false,
  sidebarWidth: 288,
  scope: 'all',
  collections: DEFAULT_COLLECTIONS,
  plannerItems: [],
  advancedFilters: DEFAULT_ADVANCED_FILTERS,
};

export function loadPersistedUiPrefs(): PersistedUiPrefs {
  try {
    const raw = localStorage.getItem(UI_PREFS_KEY);
    if (!raw) return DEFAULT_UI_PREFS;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_UI_PREFS,
      ...parsed,
      collections: Array.isArray(parsed.collections) ? parsed.collections : DEFAULT_COLLECTIONS,
      plannerItems: Array.isArray(parsed.plannerItems) ? parsed.plannerItems : [],
      advancedFilters: {
        ...DEFAULT_ADVANCED_FILTERS,
        ...(parsed.advancedFilters || {}),
      },
    };
  } catch {
    return DEFAULT_UI_PREFS;
  }
}

let diskSaveTimer: ReturnType<typeof setTimeout> | null = null;

export function buildLiveKomaDataSnapshot() {
  return {
    profile: loadAppSettings(),
    uiPrefs: loadPersistedUiPrefs(),
    manualGames: loadManualGames(),
    gamesMeta: loadUserMeta(),
  };
}

export function scheduleUnifiedDiskSave(): void {
  if (!window.komaWindow?.dataSave) return;
  if (diskSaveTimer) clearTimeout(diskSaveTimer);
  diskSaveTimer = setTimeout(() => {
    diskSaveTimer = null;
    void window.komaWindow?.dataSave(buildLiveKomaDataSnapshot());
  }, 220);
}

export async function flushUnifiedDiskSaveNow(): Promise<void> {
  if (!window.komaWindow?.dataSave) return;
  if (diskSaveTimer) {
    clearTimeout(diskSaveTimer);
    diskSaveTimer = null;
  }
  await window.komaWindow.dataSave(buildLiveKomaDataSnapshot());
}

export async function hydrateUnifiedDiskData(): Promise<{
  restoredFromDisk: boolean;
  profile?: AppSettings;
  uiPrefs?: PersistedUiPrefs;
}> {
  if (!window.komaWindow?.dataLoad) return { restoredFromDisk: false };
  try {
    const disk = await window.komaWindow.dataLoad();
    if (!disk) {
      // First launch with unified store -> immediately consolidate existing localStorage into koma-data.json
      await flushUnifiedDiskSaveNow();
      return { restoredFromDisk: false };
    }

    // If localStorage was cleared or missing entries, hydrate seamlessly from koma-data.json
    // Also strip any legacy fake demo sessions ('s1'/'s2'/'s3') permanently
    const currentMeta = loadUserMeta();
    const diskMeta = (disk.gamesMeta || {}) as Record<string, UserGameMeta>;
    const mergedMeta: Record<string, UserGameMeta> = { ...diskMeta, ...currentMeta };
    for (const key of Object.keys(mergedMeta)) {
      if (Array.isArray(mergedMeta[key]?.sessions)) {
        mergedMeta[key] = {
          ...mergedMeta[key],
          sessions: sanitizeSessions(mergedMeta[key].sessions),
        };
      }
    }
    localStorage.setItem(USER_META_KEY, JSON.stringify(mergedMeta));

    const currentManual = loadManualGames();
    const diskManual = Array.isArray(disk.manualGames) ? disk.manualGames : [];
    const seenManual = new Set(currentManual.map((g) => g.id));
    const mergedManual = [...currentManual, ...diskManual.filter((g) => !seenManual.has(g.id))];
    localStorage.setItem(MANUAL_GAMES_KEY, JSON.stringify(mergedManual));

    const hasLocalSettings = Boolean(localStorage.getItem('koma:v02:settings'));
    let profile: AppSettings | undefined;
    if (!hasLocalSettings && disk.profile && typeof disk.profile === 'object') {
      profile = { ...DEFAULT_SETTINGS, ...(disk.profile as Partial<AppSettings>) };
      saveAppSettings(profile);
    }

    const hasLocalUi = Boolean(localStorage.getItem(UI_PREFS_KEY));
    let uiPrefs: PersistedUiPrefs | undefined;
    if (!hasLocalUi && disk.uiPrefs && typeof disk.uiPrefs === 'object') {
      uiPrefs = {
        ...DEFAULT_UI_PREFS,
        ...(disk.uiPrefs as Partial<PersistedUiPrefs>),
        advancedFilters: {
          ...DEFAULT_ADVANCED_FILTERS,
          ...((disk.uiPrefs as Partial<PersistedUiPrefs>).advancedFilters || {}),
        },
      };
      localStorage.setItem(UI_PREFS_KEY, JSON.stringify(uiPrefs));
    }

    // Write back merged state so disk file always stays 100% up-to-date
    scheduleUnifiedDiskSave();
    return { restoredFromDisk: Boolean(profile || uiPrefs || mergedManual.length > currentManual.length), profile, uiPrefs };
  } catch {
    return { restoredFromDisk: false };
  }
}

export function applyImportedKomaData(doc: KomaDataDocument): {
  profile: AppSettings;
  uiPrefs: PersistedUiPrefs;
  manualGames: Game[];
  gamesMeta: Record<string, UserGameMeta>;
} {
  const profile: AppSettings = {
    ...DEFAULT_SETTINGS,
    ...((doc.profile || {}) as Partial<AppSettings>),
  };
  saveAppSettings(profile);

  const rawUi = (doc.uiPrefs || {}) as Partial<PersistedUiPrefs>;
  const uiPrefs: PersistedUiPrefs = {
    ...DEFAULT_UI_PREFS,
    ...rawUi,
    advancedFilters: {
      ...DEFAULT_ADVANCED_FILTERS,
      ...(rawUi.advancedFilters || {}),
    },
  };
  localStorage.setItem(UI_PREFS_KEY, JSON.stringify(uiPrefs));

  const manualGames: Game[] = Array.isArray(doc.manualGames) ? doc.manualGames : [];
  localStorage.setItem(MANUAL_GAMES_KEY, JSON.stringify(manualGames));

  const gamesMeta = (doc.gamesMeta || {}) as Record<string, UserGameMeta>;
  localStorage.setItem(USER_META_KEY, JSON.stringify(gamesMeta));

  return { profile, uiPrefs, manualGames, gamesMeta };
}

export async function getKomaStorageStats(): Promise<KomaStorageStats | null> {
  if (!window.komaWindow?.dataStats) return null;
  try {
    return await window.komaWindow.dataStats();
  } catch {
    return null;
  }
}

export async function exportKomaBackup(opts?: {
  includeApiKeys?: boolean;
  includeArtworks?: boolean;
}) {
  if (!window.komaWindow?.dataExport) {
    return { ok: false as const, error: 'Disponible uniquement dans AXON.exe.' };
  }
  return window.komaWindow.dataExport({
    liveData: buildLiveKomaDataSnapshot(),
    includeApiKeys: opts?.includeApiKeys !== false,
    includeArtworks: opts?.includeArtworks !== false,
  });
}

export async function importKomaBackup() {
  if (!window.komaWindow?.dataImport) {
    return { ok: false as const, error: 'Disponible uniquement dans AXON.exe.' };
  }
  return window.komaWindow.dataImport();
}

export async function openKomaDataDirectory(): Promise<boolean> {
  if (!window.komaWindow?.dataOpenDir) return false;
  return window.komaWindow.dataOpenDir();
}

export function savePersistedUiPrefs(prefs: PersistedUiPrefs): void {
  try {
    localStorage.setItem(UI_PREFS_KEY, JSON.stringify(prefs));
    scheduleUnifiedDiskSave();
  } catch {
    // ignore
  }
}

export interface UserGameMeta {
  isFavorite?: boolean;
  isHidden?: boolean;
  collectionIds?: string[];
  playtimeHours?: number;
  playtimeSeconds?: number;
  manualPlaytimeOffsetHours?: number;
  lastPlayedTimestamp?: number;
  customExecutablePath?: string;
  launchArgs?: string;
  customProcessName?: string;
  sessions?: PlaySession[];
  customCoverUrl?: string;
  customHeroUrl?: string;
  customIconUrl?: string;
  customLogoUrl?: string;
}

function loadUserMeta(): Record<string, UserGameMeta> {
  try {
    return JSON.parse(localStorage.getItem(USER_META_KEY) || '{}');
  } catch {
    return {};
  }
}

export function loadUserMetaMap(): Record<string, UserGameMeta> {
  return loadUserMeta();
}

export function saveUserMeta(gameId: string, patch: Partial<UserGameMeta>): void {
  const all = loadUserMeta();
  all[gameId] = { ...all[gameId], ...patch };
  localStorage.setItem(USER_META_KEY, JSON.stringify(all));
  scheduleUnifiedDiskSave();
}

export function loadManualGames(): Game[] {
  try {
    return JSON.parse(localStorage.getItem(MANUAL_GAMES_KEY) || '[]');
  } catch {
    return [];
  }
}

export function addManualGame(input: {
  title: string;
  platform: Platform;
  executablePath: string;
  iconUrl?: string;
  coverUrl?: string;
  heroUrl?: string;
}): Game {
  const manual = loadManualGames();
  const game: Game = {
    id: `manual-${Date.now()}`,
    title: input.title.trim(),
    platform: input.platform,
    executablePath: input.executablePath.trim(),
    installPath: input.executablePath.trim()
      ? input.executablePath.trim().replace(/[\\/][^\\/]+$/, '')
      : undefined,
    installed: true,
    source: 'manual',
    iconUrl: input.iconUrl?.trim() || undefined,
    coverUrl: input.coverUrl?.trim() || '',
    heroUrl: input.heroUrl?.trim() || '',
    playtimeHours: 0,
    avgSessionMinutes: 0,
    sessions: [],
  };
  const next = [...manual, game];
  localStorage.setItem(MANUAL_GAMES_KEY, JSON.stringify(next));
  scheduleUnifiedDiskSave();
  return game;
}

export function removeManualGame(gameId: string): void {
  const manual = loadManualGames().filter((g) => g.id !== gameId);
  localStorage.setItem(MANUAL_GAMES_KEY, JSON.stringify(manual));
  scheduleUnifiedDiskSave();
}

function isLegacyFakeSession(s: PlaySession): boolean {
  if (!s) return false;
  if (s.id === 's1' || s.id === 's2' || s.id === 's3') return true;
  if (
    /^\d+-s[12]$/.test(s.id) &&
    (s.dateLabel === 'Yesterday' || s.dateLabel === 'Mon 8 Dec' || s.dateLabel === 'Today')
  ) {
    return true;
  }
  return false;
}

function sanitizeSessions(list?: PlaySession[]): PlaySession[] {
  if (!Array.isArray(list)) return [];
  return list.filter((s) => !isLegacyFakeSession(s));
}

function sanitizeSteamAchievements(
  ach?: Game['steamAchievements']
): Game['steamAchievements'] {
  if (!ach) return undefined;
  const hasFakeStub =
    Array.isArray(ach.items) &&
    ach.items.length > 0 &&
    ach.items.every((item) => item.id?.startsWith('elden-'));
  if (hasFakeStub) return undefined;
  return ach;
}

export function enrichGameWithMeta(game: Game, metaMap: Record<string, UserGameMeta>): Game {
  const userMeta = metaMap[game.id];
  const titleKey = game.title.trim().toLowerCase();
  const steamEnrich =
    (game.steamAppId ? STEAM_ENRICHMENTS[game.steamAppId] : undefined) ??
    TITLE_ENRICHMENTS[titleKey];

  const basePlaytime =
    userMeta?.playtimeSeconds !== undefined
      ? Number((userMeta.playtimeSeconds / 3600).toFixed(3))
      : userMeta?.playtimeHours !== undefined
        ? userMeta.playtimeHours
        : (game.playtimeHours || 0) + (userMeta?.manualPlaytimeOffsetHours ?? 0);

  const sessions = sanitizeSessions(
    userMeta?.sessions?.length ? userMeta.sessions : game.sessions
  );

  const avgSessionMinutes =
    sessions.length > 0
      ? Math.round(sessions.reduce((acc, s) => acc + s.durationMinutes, 0) / sessions.length)
      : 0;

  const nonSolo = Boolean(steamEnrich?.isMultiplayerOnly) || isNonSoloGame(game);
  const mergedLastPlayed = Math.max(
    game.lastPlayedTimestamp ?? 0,
    userMeta?.lastPlayedTimestamp ?? 0
  );

  return {
    ...game,
    customExecutablePath: userMeta?.customExecutablePath || game.customExecutablePath,
    launchArgs: userMeta?.launchArgs !== undefined ? userMeta.launchArgs : game.launchArgs,
    customProcessName: userMeta?.customProcessName || game.customProcessName,
    iconUrl: userMeta?.customIconUrl || game.iconUrl,
    coverUrl: userMeta?.customCoverUrl || game.coverUrl,
    heroUrl: userMeta?.customHeroUrl || game.heroUrl,
    logoUrl: userMeta?.customLogoUrl || game.logoUrl,
    isFavorite: userMeta?.isFavorite ?? game.isFavorite ?? false,
    isHidden: userMeta?.isHidden ?? game.isHidden ?? false,
    collectionIds: Array.isArray(userMeta?.collectionIds)
      ? userMeta.collectionIds
      : (game.collectionIds ?? []),
    playtimeHours: basePlaytime,
    avgSessionMinutes,
    lastPlayedTimestamp: mergedLastPlayed > 0 ? mergedLastPlayed : game.lastPlayedTimestamp,
    sessions,
    hltb: nonSolo ? undefined : (game.hltb ?? steamEnrich?.hltb),
    backloggd: game.backloggd,
    // Strictly real Steam-only achievements (zero mock fallback)!
    steamAchievements:
      game.platform === 'steam' ? sanitizeSteamAchievements(game.steamAchievements) : undefined,
  };
}

/**
 * Scanner Service Abstraction:
 * - In KOMA.exe (Electron): calls native Windows PC scanner via IPC
 * - Zero fake/demo games fallback: returns only real scanned & manually added games
 */
export async function scanPcLibrary(): Promise<ScanSummary> {
  const metaMap = loadUserMeta();
  const manualGames = loadManualGames();

  try {
    let data: ScanSummary;
    if (window.komaWindow?.scanGames) {
      data = await window.komaWindow.scanGames();
    } else {
      const res = await fetch('/api/scan', { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      data = await res.json();
    }

    const merged = [...data.games, ...manualGames]
      .filter((g) => g.source !== 'mock')
      .map((g) => enrichGameWithMeta(g, metaMap))
      .sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }));

    return {
      ...data,
      counts: {
        ...data.counts,
        local: manualGames.filter((g) => g.platform === 'local').length,
        emulator: manualGames.filter((g) => g.platform === 'emulator').length,
      },
      games: merged,
    };
  } catch {
    // No mock fallback: return only real manually added games if scanner is unreachable
  }

  const onlyManual = manualGames
    .map((g) => enrichGameWithMeta(g, metaMap))
    .sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }));

  return {
    scannedAt: new Date().toISOString(),
    durationMs: 0,
    steamLibrariesFound: [],
    counts: {
      steam: onlyManual.filter((g) => g.platform === 'steam').length,
      epic: onlyManual.filter((g) => g.platform === 'epic').length,
      gog: onlyManual.filter((g) => g.platform === 'gog').length,
      riot: onlyManual.filter((g) => g.platform === 'riot').length,
      rockstar: onlyManual.filter((g) => g.platform === 'rockstar').length,
      xbox: onlyManual.filter((g) => g.platform === 'xbox').length,
      ubisoft: onlyManual.filter((g) => g.platform === 'ubisoft').length,
      ea: onlyManual.filter((g) => g.platform === 'ea').length,
      local: onlyManual.filter((g) => g.platform === 'local').length,
      emulator: onlyManual.filter((g) => g.platform === 'emulator').length,
    },
    games: onlyManual,
  };
}

export async function launchGameOnPc(
  game: Game,
  action: 'launch' | 'install' = 'launch'
): Promise<{ ok: boolean; message: string }> {
  const payload = {
    title: game.title,
    platform: game.platform,
    steamAppId: game.steamAppId,
    epicAppName: game.epicAppName,
    riotClientExe: game.riotClientExe,
    riotProduct: game.riotProduct,
    executablePath: game.executablePath,
    customExecutablePath: game.customExecutablePath,
    launchArgs: game.launchArgs,
    action,
  };
  try {
    if (window.komaWindow?.launchGame) {
      return await window.komaWindow.launchGame(payload);
    }
    const res = await fetch('/api/launch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return await res.json();
  } catch {
    return { ok: false, message: 'Scanner service unavailable (demo mode).' };
  }
}

export async function pickLocalArtwork(
  gameId: string,
  slot: 'hero' | 'cover' | 'icon' | 'logo'
): Promise<{ ok: boolean; url?: string; canceled?: boolean; error?: string }> {
  if (!window.komaWindow?.pickArtwork) {
    return { ok: false, error: 'Import local disponible uniquement dans AXON.exe.' };
  }
  return window.komaWindow.pickArtwork({ gameId, slot });
}

export async function autoFetchArtworksForGame(payload: {
  gameId?: string;
  title: string;
  steamAppId?: string;
  steamGridDbApiKey?: string;
  downloadLocal?: boolean;
}): Promise<AutoFetchArtworksResult> {
  if (!window.komaWindow?.autoFetchArtworks) {
    return {
      ok: false,
      source: 'none',
      error: 'Disponible uniquement dans AXON.exe',
      coverUrl: '',
      heroUrl: '',
      iconUrl: '',
      logoUrl: '',
      options: { grids: [], heroes: [], icons: [], logos: [] },
    };
  }
  return window.komaWindow.autoFetchArtworks(payload);
}

export async function downloadArtworkUrlLocally(
  gameId: string,
  slot: 'hero' | 'cover' | 'icon' | 'logo',
  url: string
): Promise<string> {
  if (!window.komaWindow?.downloadArtworkUrl) return url;
  const res = await window.komaWindow.downloadArtworkUrl({ gameId, slot, url });
  return res.ok && res.url ? res.url : url;
}

const liveAchCache = new Map<
  string,
  { unlockedCount: number; totalCount: number; items: SteamAchievement[]; personalSynced?: boolean }
>();

export async function fetchLiveSteamAchievements(
  appId: string,
  opts?: { steamId64?: string; steamApiKey?: string; force?: boolean }
): Promise<{
  unlockedCount: number;
  totalCount: number;
  items: SteamAchievement[];
  personalSynced?: boolean;
}> {
  if (!appId || !/^\d+$/.test(appId)) {
    return { unlockedCount: 0, totalCount: 0, items: [] };
  }
  const cacheKey = `${appId}:${opts?.steamId64 || ''}:${opts?.steamApiKey ? 'api' : 'pub'}`;
  if (!opts?.force && liveAchCache.has(cacheKey)) return liveAchCache.get(cacheKey)!;

  try {
    let data: {
      unlockedCount?: number;
      totalCount: number;
      items: SteamAchievement[];
      personalSynced?: boolean;
    };
    if (window.komaWindow?.getSteamAchievements) {
      data = await window.komaWindow.getSteamAchievements(appId, opts);
    } else {
      const res = await fetch(`/api/steam-achievements/${appId}`);
      if (!res.ok) return { unlockedCount: 0, totalCount: 0, items: [] };
      data = await res.json();
    }
    const normalized = {
      unlockedCount: data.unlockedCount ?? 0,
      totalCount: data.totalCount ?? data.items.length,
      items: data.items ?? [],
      personalSynced: data.personalSynced,
    };
    if (normalized.items.length > 0) {
      liveAchCache.set(cacheKey, normalized);
    }
    return normalized;
  } catch {
    return { unlockedCount: 0, totalCount: 0, items: [] };
  }
}

export async function syncSteamStats(opts: {
  steamId64?: string;
  steamApiKey?: string;
  installedAppIds: string[];
  includeUninstalled?: boolean;
  fastMode?: boolean;
  force?: boolean;
}) {
  if (!window.komaWindow?.syncSteam) return null;
  try {
    return await window.komaWindow.syncSteam(opts);
  } catch {
    return null;
  }
}

const liveBackloggdCache = new Map<string, BackloggdInfo>();
const liveHltbCache = new Map<string, HltbInfo | null>();

export async function fetchLiveHltb(payload: {
  title: string;
  steamAppId?: string;
}): Promise<HltbInfo | null> {
  const key = payload.steamAppId
    ? `steam:${payload.steamAppId}`
    : `title:${payload.title.trim().toLowerCase()}`;
  if (!payload.title.trim()) return null;
  if (liveHltbCache.has(key)) return liveHltbCache.get(key) ?? null;
  if (!window.komaWindow?.getHltb) return null;

  try {
    const data = await window.komaWindow.getHltb(payload);
    liveHltbCache.set(key, data ?? null);
    return data ?? null;
  } catch {
    return null;
  }
}

export async function fetchLiveBackloggd(title: string): Promise<BackloggdInfo | null> {
  const key = title.trim().toLowerCase();
  if (!key) return null;
  if (liveBackloggdCache.has(key)) return liveBackloggdCache.get(key)!;
  if (!window.komaWindow?.getBackloggd) return null;

  try {
    const data = await window.komaWindow.getBackloggd(title);
    if (data) {
      liveBackloggdCache.set(key, data);
    }
    return data;
  } catch {
    return null;
  }
}

export async function openExternalUrl(url: string): Promise<void> {
  if (!url) return;
  if (window.komaWindow?.openExternal) {
    await window.komaWindow.openExternal(url);
  } else {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

export async function openGameFolder(folderPath?: string): Promise<boolean> {
  if (!folderPath || !window.komaWindow?.openFolder) return false;
  return window.komaWindow.openFolder(folderPath);
}

export async function pickLocalExecutable(opts?: { defaultPath?: string }) {
  if (!window.komaWindow?.pickExecutable) {
    return { ok: false as const, error: 'Disponible uniquement dans AXON.exe.' };
  }
  return window.komaWindow.pickExecutable(opts);
}

export function clearLibraryCache(): void {
  try {
    localStorage.removeItem(FAST_CACHE_KEY);
    localStorage.removeItem('axon_full_ach_synced_v2');
  } catch {
    // ignore
  }
}

export function loadFastSyncLibraryCache(): LibraryCachePayload | null {
  try {
    const raw = localStorage.getItem(FAST_CACHE_KEY);
    if (!raw) return null;
    return withoutRiotChannel(JSON.parse(raw) as LibraryCachePayload);
  } catch {
    return null;
  }
}

export async function loadCachedLibrary(): Promise<LibraryCachePayload | null> {
  if (window.komaWindow?.loadLibraryCache) {
    try {
      const disk = await window.komaWindow.loadLibraryCache();
      if (disk && Array.isArray(disk.games) && disk.games.length > 0) return withoutRiotChannel(disk);
    } catch {
      // fall back to localStorage
    }
  }
  return loadFastSyncLibraryCache();
}

export async function saveCachedLibrary(payload: LibraryCachePayload): Promise<void> {
  // 1. Save full cache to disk (%APPDATA%/koma-launcher/library-cache.json — unlimited size!)
  if (window.komaWindow?.saveLibraryCache) {
    try {
      await window.komaWindow.saveLibraryCache(payload);
    } catch {
      // ignore
    }
  }
  // 2. Also mirror a compact version in localStorage for synchronous 0ms first-paint startup!
  try {
    const compactGames = payload.games.map((g) => ({
      ...g,
      // Keep achievement counts for instant 100% trophy badge without bloating localStorage with 5000 achievement items
      steamAchievements: g.steamAchievements
        ? {
            unlockedCount: g.steamAchievements.unlockedCount,
            totalCount: g.steamAchievements.totalCount,
            items: g.steamAchievements.items.slice(0, 4),
          }
        : undefined,
    }));
    localStorage.setItem(
      FAST_CACHE_KEY,
      JSON.stringify({ savedAt: payload.savedAt, games: compactGames })
    );
  } catch {
    // ignore quota error — disk cache is authoritative
  }
}

export function formatBytesToGb(bytes?: number): string | null {
  if (!bytes || bytes <= 0) return null;
  const gb = bytes / (1024 * 1024 * 1024);
  return `${gb.toFixed(1).replace('.', ',')} GB`;
}

export function formatHours(hours: number): string {
  if (!Number.isFinite(hours) || hours <= 0) return '0 h';
  if (hours < 1) {
    const mins = Math.max(1, Math.round(hours * 60));
    return `${mins} min`;
  }
  return `${hours.toFixed(1).replace('.', ',')} h`;
}

export function formatLiveElapsed(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  if (mins < 1) return '< 1 min';
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${m.toString().padStart(2, '0')}m`;
}

export function formatDurationMinutes(minutes: number): string {
  if (minutes <= 0) return '—';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  return `${h}h ${m.toString().padStart(2, '0')}m`;
}
