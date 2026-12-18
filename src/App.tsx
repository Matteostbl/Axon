import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import type {
  AdvancedFilters,
  AppMode,
  DesktopView,
  Game,
  Platform,
  SortOption,
} from './types/game';
import type {
  KomaDataDocument,
  KomaUpdaterState,
  PlaytimeSessionRecord,
  PlaytimeTrackerState,
  SteamSyncResult,
} from './types/electron';
import { isNonSoloGame } from './data/mockGames';
import {
  DEFAULT_SETTINGS,
  isValidCustomAvatarUrl,
  loadAppSettings,
  saveAppSettings,
  type AppSettings,
} from './data/avatars';
import { applyKomaTheme } from './data/themes';
import { getTranslations } from './i18n/translations';
import {
  addManualGame,
  applyImportedKomaData,
  autoFetchArtworksForGame,
  clearLibraryCache,
  enrichGameWithMeta,
  formatDurationMinutes,
  hydrateUnifiedDiskData,
  launchGameOnPc,
  loadCachedLibrary,
  loadFastSyncLibraryCache,
  loadPersistedUiPrefs,
  loadUserMetaMap,
  openExternalUrl,
  openGameFolder,
  removeManualGame,
  saveCachedLibrary,
  savePersistedUiPrefs,
  saveUserMeta,
  scanPcLibrary,
  scheduleUnifiedDiskSave,
  syncSteamStats,
  type PersistedUiPrefs,
} from './services/scannerService';
import { useGamepad } from './hooks/useGamepad';
import { purgePreloadedImages } from './services/imagePreload';
import { komaSound } from './services/soundService';
import { Sidebar, type SidebarScope } from './components/Sidebar';
import { TopRightCluster } from './components/TopRightCluster';
import { BarChartIcon, CalendarListIcon, ChevronIcon, GridIcon } from './components/Icons';
import { StartupSplash } from './components/StartupSplash';
import { ConsoleBootTransition } from './components/ConsoleBootTransition';
import type { CustomArtworkPatch } from './components/GameSettingsModal';
import type { SettingsTab } from './components/SettingsModal';
import type { FeedbackSubTab } from './components/FeedbackPanel';
import { GameContextMenu, type ContextMenuState } from './components/GameContextMenu';
import { DesktopLibrary } from './views/DesktopLibrary';

// Code-split secondary views & modals so cold startup stays instantaneous and lightweight
const AddGameModal = lazy(() =>
  import('./components/AddGameModal').then((m) => ({ default: m.AddGameModal }))
);
const ActivityModal = lazy(() =>
  import('./components/ActivityModal').then((m) => ({ default: m.ActivityModal }))
);
const SettingsModal = lazy(() =>
  import('./components/SettingsModal').then((m) => ({ default: m.SettingsModal }))
);
const GameSettingsModal = lazy(() =>
  import('./components/GameSettingsModal').then((m) => ({ default: m.GameSettingsModal }))
);
const OnboardingModal = lazy(() =>
  import('./components/OnboardingModal').then((m) => ({ default: m.OnboardingModal }))
);
const DesktopGameDetail = lazy(() =>
  import('./views/DesktopGameDetail').then((m) => ({ default: m.DesktopGameDetail }))
);
const DesktopPlanner = lazy(() =>
  import('./views/DesktopPlanner').then((m) => ({ default: m.DesktopPlanner }))
);
const DesktopStats = lazy(() =>
  import('./views/DesktopStats').then((m) => ({ default: m.DesktopStats }))
);
const FullscreenTV = lazy(() =>
  import('./views/FullscreenTV').then((m) => ({ default: m.FullscreenTV }))
);

export function App() {
  const initialFastCache = useMemo(() => {
    const c = loadFastSyncLibraryCache();
    if (!c || !Array.isArray(c.games) || c.games.length === 0) return null;
    const metaMap = loadUserMetaMap();
    return {
      savedAt: c.savedAt,
      games: c.games.map((g) => enrichGameWithMeta(g, metaMap)),
    };
  }, []);

  const [initialSettings] = useState<AppSettings>(() => loadAppSettings());
  const [games, setGames] = useState<Game[]>(() => initialFastCache?.games ?? []);
  const [initialReady, setInitialReady] = useState<boolean>(() => Boolean(initialFastCache));
  const [splashMinDone, setSplashMinDone] = useState(() => !initialSettings.showStartupSplash);
  const [splashDismissed, setSplashDismissed] = useState(() => !initialSettings.showStartupSplash);
  const [scanning, setScanning] = useState<boolean>(() => !initialFastCache);

  useEffect(() => {
    if (!initialSettings.showStartupSplash) return;
    const timer = setTimeout(() => setSplashMinDone(true), 1650);
    return () => clearTimeout(timer);
  }, [initialSettings.showStartupSplash]);

  const [settings, setSettings] = useState<AppSettings>(initialSettings);
  const [uiPrefs, setUiPrefs] = useState<PersistedUiPrefs>(() => loadPersistedUiPrefs());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [guideMenuToggleSeq, setGuideMenuToggleSeq] = useState(0);
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTab>('profile');
  const [settingsFeedbackSubTab, setSettingsFeedbackSubTab] = useState<FeedbackSubTab>('features');
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);

  const openSettingsAt = useCallback(
    (tab: SettingsTab = 'profile', feedbackSubTab: FeedbackSubTab = 'features') => {
      setSettingsInitialTab(tab);
      setSettingsFeedbackSubTab(feedbackSubTab);
      setSettingsOpen(true);
    },
    []
  );

  // Trigger first-launch welcome guide once for brand-new installations
  useEffect(() => {
    if (initialReady && !settings.onboardingCompleted) {
      setOnboardingOpen(true);
    }
  }, [initialReady, settings.onboardingCompleted]);

  // Preload secondary view chunks quietly after initial paint so first click to Stats / Planning / Detail is 0ms instant
  useEffect(() => {
    if (!initialReady) return;
    const timer = setTimeout(() => {
      void import('./views/DesktopStats');
      void import('./views/DesktopPlanner');
      void import('./views/DesktopGameDetail');
      void import('./components/SettingsModal');
    }, 350);
    return () => clearTimeout(timer);
  }, [initialReady]);

  useEffect(() => {
    komaSound.setEnabled(settings.uiSounds);
  }, [settings.uiSounds]);

  useEffect(() => {
    komaSound.setVolume(settings.uiSoundVolume);
  }, [settings.uiSoundVolume]);

  useEffect(() => {
    applyKomaTheme();
  }, []);

  useEffect(() => {
    if (settings.reducedMotion) {
      document.documentElement.dataset.reducedMotion = 'true';
    } else {
      delete document.documentElement.dataset.reducedMotion;
    }
  }, [settings.reducedMotion]);
  const [steamSyncing, setSteamSyncing] = useState(false);
  const [steamSyncInfo, setSteamSyncInfo] = useState<SteamSyncResult | null>(null);
  const [mode, setMode] = useState<AppMode>(() => initialSettings.startupMode);
  const [consoleBootVisible, setConsoleBootVisible] = useState(false);
  const consoleBootTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const enterTvMode = useCallback(() => {
    setMode('tv');
    setConsoleBootVisible(true);
    komaSound.playConsoleBoot();
    if (consoleBootTimerRef.current) clearTimeout(consoleBootTimerRef.current);
    consoleBootTimerRef.current = setTimeout(() => {
      setConsoleBootVisible(false);
    }, 920);
  }, []);

  useEffect(() => {
    return () => {
      if (consoleBootTimerRef.current) clearTimeout(consoleBootTimerRef.current);
    };
  }, []);
  const [desktopView, setDesktopView] = useState<DesktopView>('library');
  const [lastMainView, setLastMainView] = useState<'library' | 'planner' | 'stats'>('library');
  const [selectedGameId, setSelectedGameId] = useState<string | null>(null);
  const [activeSessionsById, setActiveSessionsById] = useState<
    Record<string, { startedAt: number; elapsedSeconds: number; pendingLaunch: boolean }>
  >({});
  const [updaterState, setUpdaterState] = useState<KomaUpdaterState | null>(null);
  const [updaterDismissed, setUpdaterDismissed] = useState(false);

  useEffect(() => {
    const unsub = window.komaWindow?.onUpdaterStatus?.((st) => {
      setUpdaterState(st);
      if (st.status === 'available' || st.status === 'downloaded') {
        setUpdaterDismissed(false);
      }
    });
    return () => unsub?.();
  }, []);

  const [searchQuery, setSearchQuery] = useState('');
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [gameSettingsTarget, setGameSettingsTarget] = useState<{
    id: string;
    tab: 'launch' | 'playtime' | 'artworks';
  } | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [isResizingSidebar, setIsResizingSidebar] = useState(false);

  const t = useMemo(() => getTranslations(settings.language), [settings.language]);

  const updateUiPrefs = useCallback((patch: Partial<PersistedUiPrefs>) => {
    setUiPrefs((prev) => {
      const next = { ...prev, ...patch };
      savePersistedUiPrefs(next);
      return next;
    });
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3200);
  }, []);

  // Merge Steam sync results cleanly onto a scanned game list (atomic — returns complete array)
  const buildMergedLibrary = useCallback(
    (
      baseGames: Game[],
      sync: SteamSyncResult | null,
      importFull: boolean
    ): Game[] => {
      const metaMap = loadUserMetaMap();
      const installedOrManual = baseGames.filter((g) => g.installed || g.source === 'manual');

      const updatedBase = installedOrManual.map((g) => {
        if (!sync || g.platform !== 'steam' || !g.steamAppId) {
          return enrichGameWithMeta(g, metaMap);
        }
        const pt = sync.playtimeByAppId[g.steamAppId];
        const ach = sync.achievementsByAppId[g.steamAppId];
        const userMeta = metaMap[g.id];

        return enrichGameWithMeta(
          {
            ...g,
            iconUrl: userMeta?.customIconUrl || pt?.iconUrl || g.iconUrl,
            playtimeHours:
              userMeta?.playtimeSeconds !== undefined
                ? Math.max(
                    Number((userMeta.playtimeSeconds / 3600).toFixed(3)),
                    pt?.playtimeHours ?? 0
                  )
                : userMeta?.playtimeHours !== undefined
                  ? Math.max(userMeta.playtimeHours, pt?.playtimeHours ?? 0)
                  : pt && pt.playtimeHours > 0
                    ? Math.max(g.playtimeHours, pt.playtimeHours)
                    : g.playtimeHours,
            lastPlayedTimestamp: pt?.lastPlayedTimestamp ?? g.lastPlayedTimestamp,
            steamAchievements: ach
              ? {
                  unlockedCount: ach.unlockedCount,
                  totalCount: ach.totalCount,
                  items: ach.items?.length ? ach.items : (g.steamAchievements?.items ?? []),
                }
              : g.steamAchievements,
          },
          metaMap
        );
      });

      if (!sync || !importFull || !sync.ownedGames?.length) {
        return updatedBase.sort((a, b) =>
          a.title.localeCompare(b.title, undefined, { sensitivity: 'base' })
        );
      }

      const existingAppIds = new Set(updatedBase.map((g) => g.steamAppId).filter(Boolean));
      const ownedExtras = sync.ownedGames
        .filter((og) => !og.steamAppId || !existingAppIds.has(og.steamAppId))
        .map((og) => {
          const ach = og.steamAppId ? sync.achievementsByAppId[og.steamAppId] : undefined;
          return enrichGameWithMeta(
            {
              ...og,
              steamAchievements: ach
                ? {
                    unlockedCount: ach.unlockedCount,
                    totalCount: ach.totalCount,
                    items: ach.items?.length ? ach.items : (og.steamAchievements?.items ?? []),
                  }
                : og.steamAchievements,
            },
            metaMap
          );
        });

      return [...updatedBase, ...ownedExtras].sort((a, b) =>
        a.title.localeCompare(b.title, undefined, { sensitivity: 'base' })
      );
    },
    []
  );

  // Two-phase atomic refresh:
  // Phase 1 (~1s): local PC scan + 1 single fast Steam GetOwnedGames call -> renders ALL games at once & saves cache!
  // Phase 2 (silent background): enriches 2026 hashed artworks + 100% Steam achievements & updates cache without blocking UI!
  const runFullRefresh = useCallback(
    async (opts?: { forceSteam?: boolean; notify?: boolean }) => {
      setScanning(true);
      setSteamSyncing(true);
      const currentSettings = loadAppSettings();
      const scanRes = await scanPcLibrary();

      const steamAppIds = scanRes.games
        .filter((g) => g.platform === 'steam' && g.installed && g.steamAppId)
        .map((g) => g.steamAppId!);

      let fastSync: SteamSyncResult | null = null;
      fastSync = await syncSteamStats({
        steamId64: currentSettings.steamId64,
        steamApiKey: currentSettings.steamApiKey,
        installedAppIds: steamAppIds,
        includeUninstalled: currentSettings.importFullSteamLibrary,
        fastMode: true,
        force: Boolean(opts?.forceSteam),
      });

      if (fastSync) {
        setSteamSyncInfo(fastSync);
        if (!currentSettings.steamId64 && fastSync.localUsers.length > 0) {
          const primary = fastSync.localUsers[0];
          setSettings((prev) => {
            const next = {
              ...prev,
              steamId64: prev.steamId64 || primary.steamId64,
              displayName: prev.displayName === 'Player' ? primary.personaName : prev.displayName,
            };
            saveAppSettings(next);
            return next;
          });
        }
      }

      // Immediately show ALL games at once while preserving already-cached Steam achievements
      const fastLibrary = buildMergedLibrary(
        scanRes.games,
        fastSync,
        currentSettings.importFullSteamLibrary
      );

      let mergedFastLibrary = fastLibrary;
      setGames((prev) => {
        const prevMap = new Map(prev.map((g) => [g.id, g]));
        mergedFastLibrary = fastLibrary.map((g) => {
          const old = prevMap.get(g.id);
          if (!old) return g;
          return {
            ...g,
            steamAchievements: g.steamAchievements ?? old.steamAchievements,
          };
        });
        return mergedFastLibrary;
      });
      setInitialReady(true);
      setScanning(false);

      if (mergedFastLibrary.length > 0) {
        void saveCachedLibrary({
          savedAt: new Date().toISOString(),
          games: mergedFastLibrary,
          steamSyncInfo: fastSync,
        });
      }

      if (opts?.notify) {
        if (fastSync && !fastSync.ok && fastSync.error) {
          showToast(fastSync.error);
        } else {
          showToast(
            currentSettings.language === 'fr'
              ? `Bibliothèque synchronisée (${fastLibrary.length} jeux)`
              : `Library synced (${fastLibrary.length} games)`
          );
        }
      }

      // Phase 2: Silent non-blocking background enrichment (2026 hashed covers + ALL 100% Platinum counts)
      const fullSync = await syncSteamStats({
        steamId64: currentSettings.steamId64,
        steamApiKey: currentSettings.steamApiKey,
        installedAppIds: steamAppIds,
        includeUninstalled: currentSettings.importFullSteamLibrary,
        fastMode: false,
        force: Boolean(opts?.forceSteam),
      });
      if (fullSync) {
        setSteamSyncInfo(fullSync);
        const enrichedLibrary = buildMergedLibrary(
          scanRes.games,
          fullSync,
          currentSettings.importFullSteamLibrary
        );
        setGames(enrichedLibrary);
        if (enrichedLibrary.length > 0) {
          try {
            localStorage.setItem('axon_full_ach_synced_v2', '1');
          } catch {
            // ignore
          }
          void saveCachedLibrary({
            savedAt: new Date().toISOString(),
            games: enrichedLibrary,
            steamSyncInfo: fullSync,
          });
        }
      }

      setSteamSyncing(false);
    },
    [buildMergedLibrary, showToast]
  );

  // Instant 0ms Cache Startup + Unified Single-File Disk Data Hydration (%APPDATA%/koma-launcher/koma-data.json):
  useEffect(() => {
    let active = true;
    (async () => {
      const hydrated = await hydrateUnifiedDiskData();
      if (active && hydrated.profile) {
        const p = { ...DEFAULT_SETTINGS, ...hydrated.profile, accentTheme: 'axon' as const };
        if (!isValidCustomAvatarUrl(p.avatarUrl)) {
          p.avatarId = 'none';
          p.avatarUrl = '';
          p.avatarPosition = 'center';
        }
        setSettings(p);
      }
      if (active && hydrated.uiPrefs) setUiPrefs(hydrated.uiPrefs);

      const diskCache = await loadCachedLibrary();
      if (active && diskCache && Array.isArray(diskCache.games) && diskCache.games.length > 0) {
        const metaMap = loadUserMetaMap();
        const cleanedCachedGames = diskCache.games
          .filter((g) => g.source !== 'mock')
          .map((g) => enrichGameWithMeta(g, metaMap));
        setGames(cleanedCachedGames);
        if (diskCache.steamSyncInfo) setSteamSyncInfo(diskCache.steamSyncInfo);
        setInitialReady(true);
        setScanning(false);

        // Re-save sanitized cache so purged legacy fake sessions never reappear
        void saveCachedLibrary({
          savedAt: diskCache.savedAt,
          games: cleanedCachedGames,
          steamSyncInfo: diskCache.steamSyncInfo,
        });

        const ageMs = Date.now() - new Date(diskCache.savedAt || 0).getTime();
        const sixHoursMs = 6 * 60 * 60 * 1000;
        let hasFullAchSync = false;
        try {
          hasFullAchSync = localStorage.getItem('axon_full_ach_synced_v2') === '1';
        } catch {
          hasFullAchSync = false;
        }
        if (ageMs < sixHoursMs && hasFullAchSync) {
          return; // Cache is fresh AND has full Steam platinum coverage -> instant launch!
        }
        const autoScanEnabled =
          hydrated.profile && typeof hydrated.profile.autoScanOnStartup === 'boolean'
            ? hydrated.profile.autoScanOnStartup
            : loadAppSettings().autoScanOnStartup;
        if (!autoScanEnabled) {
          return;
        }
      }
      if (active) {
        void runFullRefresh({ forceSteam: false, notify: false });
      }
    })();
    return () => {
      active = false;
    };
  }, [runFullRefresh]);

  // Sync background Xbox/PS Guide, System Tray, Eco-Mode, Console Display & post-game reopen preferences to Electron main process
  useEffect(() => {
    if (window.komaWindow?.setBackgroundPrefs) {
      void window.komaWindow.setBackgroundPrefs({
        keepInTray: settings.keepInTray,
        xboxGuideGlobal: settings.xboxGuideGlobal,
        hideOnGameLaunch: settings.hideOnGameLaunch,
        reopenAfterGameExit: settings.reopenAfterGameExit,
        consoleDisplayId: settings.consoleDisplayId,
        launchGamesOnConsoleDisplay: settings.launchGamesOnConsoleDisplay,
        consoleAudioDeviceId: settings.consoleAudioDeviceId,
      });
    }
  }, [
    settings.keepInTray,
    settings.xboxGuideGlobal,
    settings.hideOnGameLaunch,
    settings.reopenAfterGameExit,
    settings.consoleDisplayId,
    settings.launchGamesOnConsoleDisplay,
    settings.consoleAudioDeviceId,
  ]);

  // Listen to Electron automatic Power/Eco mode: pause CSS animations & purge decoded image cache while in-game or hidden!
  useEffect(() => {
    const applyPowerSave = (lowPower: boolean) => {
      if (lowPower) {
        document.documentElement.dataset.powerSave = 'true';
        purgePreloadedImages();
      } else {
        delete document.documentElement.dataset.powerSave;
      }
    };

    const unsub = window.komaWindow?.onPowerMode?.((st) => {
      applyPowerSave(Boolean(st?.lowPower));
    });

    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        applyPowerSave(true);
      } else {
        applyPowerSave(false);
      }
    };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      unsub?.();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  // Sync automatic playtime tracking preference & installed games list to native Windows process watcher
  useEffect(() => {
    if (window.komaWindow?.trackerSetEnabled) {
      void window.komaWindow.trackerSetEnabled(settings.autoTrackPlaytime);
    }
  }, [settings.autoTrackPlaytime]);

  useEffect(() => {
    if (!window.komaWindow?.trackerSyncGames || games.length === 0) return;
    const payload = games
      .filter((g) => g.installed)
      .map((g) => ({
        id: g.id,
        title: g.title,
        platform: g.platform,
        installed: g.installed,
        source: g.source,
        installPath: g.installPath,
        executablePath: g.customExecutablePath || g.executablePath,
        customProcessName: g.customProcessName,
      }));
    void window.komaWindow.trackerSyncGames(payload);
  }, [games]);

  // Reconcile any crash/quit-flushed sessions from disk playtime-db.json once library is ready
  const dbReconciledRef = useRef(false);
  useEffect(() => {
    if (dbReconciledRef.current || !initialReady || games.length === 0) return;
    if (!window.komaWindow?.trackerGetDb) return;
    dbReconciledRef.current = true;

    void window.komaWindow.trackerGetDb().then((db) => {
      if (!db?.games) return;
      const metaMap = loadUserMetaMap();
      let changed = false;

      setGames((prev) =>
        prev.map((g) => {
          const rec = db.games[g.id];
          if (!rec || !Array.isArray(rec.sessions) || rec.sessions.length === 0) return g;

          const existingMeta = metaMap[g.id];
          const existingSessions = existingMeta?.sessions ?? g.sessions ?? [];
          const existingIds = new Set(existingSessions.map((s) => s.id));
          const missingSessions = rec.sessions.filter((s) => !existingIds.has(s.id));

          if (missingSessions.length === 0) return g;
          changed = true;

          const extraSeconds = missingSessions.reduce(
            (acc, s) => acc + Math.max(60, s.durationMinutes * 60),
            0
          );
          const baseSeconds =
            existingMeta?.playtimeSeconds !== undefined
              ? existingMeta.playtimeSeconds
              : Math.round(g.playtimeHours * 3600);
          const nextSeconds = Math.max(baseSeconds + extraSeconds, rec.trackedSeconds || 0);
          const nextHours = Number((nextSeconds / 3600).toFixed(3));
          const mergedSessions = [...missingSessions, ...existingSessions].slice(0, 80);
          const avgSessionMinutes = Math.round(
            mergedSessions.reduce((acc, s) => acc + s.durationMinutes, 0) /
              Math.max(1, mergedSessions.length)
          );
          const nextLastPlayed = Math.max(
            g.lastPlayedTimestamp ?? 0,
            rec.lastPlayedTimestamp ?? 0
          );

          saveUserMeta(g.id, {
            playtimeSeconds: nextSeconds,
            playtimeHours: nextHours,
            lastPlayedTimestamp: nextLastPlayed || undefined,
            sessions: mergedSessions,
          });

          return {
            ...g,
            playtimeHours: nextHours,
            avgSessionMinutes,
            lastPlayedTimestamp: nextLastPlayed || g.lastPlayedTimestamp,
            sessions: mergedSessions,
          };
        })
      );

      if (changed) {
        // state updated cleanly
      }
    });
  }, [initialReady, games.length]);

  // Automatic background artwork downloader for ALL non-Steam games (Riot, Epic, GOG, Ubisoft, Rockstar, Xbox, Local)
  // and any installed/manual game missing cover, hero, icon, or logo.
  // Uses a persistent non-canceling worker queue so setGames() updates never abort remaining downloads!
  const autoArtAttemptedRef = useRef<Set<string>>(new Set());
  const autoArtQueueRef = useRef<Game[]>([]);
  const autoArtRunningRef = useRef<boolean>(false);
  const sgdbKeyRef = useRef<string>(settings.steamGridDbApiKey);
  sgdbKeyRef.current = settings.steamGridDbApiKey;

  useEffect(() => {
    if (!initialReady || games.length === 0 || !window.komaWindow?.autoFetchArtworks) return;

    const keyTag = settings.steamGridDbApiKey ? 'sgdb' : 'free';
    const isPlaceholderArt = (u?: string) =>
      !u || u.includes('ddragon.leagueoflegends.com/cdn/img/champion/');

    const userMetaMap = loadUserMetaMap();
    const candidates = games.filter((g) => {
      const attemptKey = `${g.id}::${keyTag}`;
      if (autoArtAttemptedRef.current.has(attemptKey)) return false;

      const isNonSteam = g.platform !== 'steam';
      if (!isNonSteam && !g.installed) return false;

      const meta = userMetaMap[g.id];
      const hasUserCover = Boolean(meta?.customCoverUrl && !isPlaceholderArt(meta.customCoverUrl));
      const hasUserHero = Boolean(meta?.customHeroUrl && !isPlaceholderArt(meta.customHeroUrl));
      const hasUserLogo = Boolean(meta?.customLogoUrl);

      const needsCover = !hasUserCover && isPlaceholderArt(g.coverUrl);
      const needsHero = !hasUserHero && isPlaceholderArt(g.heroUrl);
      const needsLogo = isNonSteam && !hasUserLogo && !g.logoUrl && Boolean(settings.steamGridDbApiKey);
      const needsIcon =
        isNonSteam &&
        !meta?.customIconUrl &&
        (!g.iconUrl || g.iconUrl.startsWith('data:image/png'));

      return needsCover || needsHero || needsLogo || needsIcon;
    });

    if (candidates.length === 0) return;

    for (const g of candidates) {
      autoArtAttemptedRef.current.add(`${g.id}::${keyTag}`);
      autoArtQueueRef.current.push(g);
    }

    if (autoArtRunningRef.current) return;
    autoArtRunningRef.current = true;

    const runWorker = async () => {
      while (autoArtQueueRef.current.length > 0) {
        const g = autoArtQueueRef.current.shift();
        if (!g) break;
        try {
          const res = await autoFetchArtworksForGame({
            gameId: g.id,
            title: g.title,
            steamAppId: g.steamAppId,
            steamGridDbApiKey: sgdbKeyRef.current,
            downloadLocal: true,
          });
          if (!res.ok) continue;

          const latestMeta = loadUserMetaMap()[g.id];
          const patch: CustomArtworkPatch = {};
          if (
            (!latestMeta?.customHeroUrl || isPlaceholderArt(latestMeta.customHeroUrl)) &&
            isPlaceholderArt(g.heroUrl) &&
            res.heroUrl
          ) {
            patch.customHeroUrl = res.heroUrl;
          }
          if (
            (!latestMeta?.customCoverUrl || isPlaceholderArt(latestMeta.customCoverUrl)) &&
            isPlaceholderArt(g.coverUrl) &&
            res.coverUrl
          ) {
            patch.customCoverUrl = res.coverUrl;
          }
          if (
            !latestMeta?.customIconUrl &&
            (!g.iconUrl || g.iconUrl.startsWith('data:image/png')) &&
            res.iconUrl
          ) {
            patch.customIconUrl = res.iconUrl;
          }
          if (!latestMeta?.customLogoUrl && !g.logoUrl && res.logoUrl) {
            patch.customLogoUrl = res.logoUrl;
          }

          if (Object.keys(patch).length > 0) {
            saveUserMeta(g.id, patch);
            setGames((prev) =>
              prev.map((item) =>
                item.id === g.id
                  ? {
                      ...item,
                      heroUrl: patch.customHeroUrl || item.heroUrl,
                      coverUrl: patch.customCoverUrl || item.coverUrl,
                      iconUrl: patch.customIconUrl || item.iconUrl,
                      logoUrl: patch.customLogoUrl || item.logoUrl,
                    }
                  : item
              )
            );
          }
        } catch {
          // continue cleanly to next game
        }
      }
    };

    // Run 2 concurrent workers for snappy background hydration without overloading network/UI
    void Promise.all([runWorker(), runWorker()]).finally(() => {
      autoArtRunningRef.current = false;
    });
  }, [initialReady, games, settings.steamGridDbApiKey]);

  // Real-time native Windows playtime tracking events (works for Steam & non-Steam, even launched outside KOMA!)
  useEffect(() => {
    if (!window.komaWindow?.onPlaytimeUpdate || !window.komaWindow?.onSessionRecorded) return;

    const applyState = (st: PlaytimeTrackerState | null) => {
      if (!st) return;
      const nextMap: Record<
        string,
        { startedAt: number; elapsedSeconds: number; pendingLaunch: boolean }
      > = {};
      if (Array.isArray(st.sessions) && st.sessions.length > 0) {
        for (const sess of st.sessions) {
          nextMap[sess.gameId] = {
            startedAt: sess.startedAt,
            elapsedSeconds: sess.elapsedSeconds,
            pendingLaunch: sess.pendingLaunch,
          };
        }
      } else if (st.activeGameId && st.startedAt) {
        nextMap[st.activeGameId] = {
          startedAt: st.startedAt,
          elapsedSeconds: st.elapsedSeconds,
          pendingLaunch: st.pendingLaunch,
        };
      }
      setActiveSessionsById(nextMap);
    };

    void window.komaWindow.trackerGetState().then(applyState);

    const offUpdate = window.komaWindow.onPlaytimeUpdate(applyState);
    const offRecorded = window.komaWindow.onSessionRecorded((rec: PlaytimeSessionRecord) => {
      const metaMap = loadUserMetaMap();
      setGames((prev) =>
        prev.map((g) => {
          if (g.id !== rec.gameId) return g;
          const existingMeta = metaMap[g.id];
          const baseSeconds =
            existingMeta?.playtimeSeconds !== undefined
              ? existingMeta.playtimeSeconds
              : Math.round(g.playtimeHours * 3600);
          const nextSeconds = baseSeconds + Math.max(0, rec.addedSeconds);
          const nextHours = Number((nextSeconds / 3600).toFixed(3));

          const existingSessions = existingMeta?.sessions ?? g.sessions ?? [];
          const idx = existingSessions.findIndex((s) => s.id === rec.session.id);
          const nextSessions =
            idx >= 0
              ? existingSessions.map((s, i) => (i === idx ? rec.session : s))
              : [rec.session, ...existingSessions].slice(0, 80);

          const avgSessionMinutes =
            nextSessions.length > 0
              ? Math.round(
                  nextSessions.reduce((acc, s) => acc + s.durationMinutes, 0) / nextSessions.length
                )
              : g.avgSessionMinutes;

          saveUserMeta(g.id, {
            playtimeSeconds: nextSeconds,
            playtimeHours: nextHours,
            lastPlayedTimestamp: rec.lastPlayedTimestamp,
            sessions: nextSessions,
          });

          return {
            ...g,
            playtimeHours: nextHours,
            avgSessionMinutes,
            lastPlayedLabel: 'À l’instant',
            lastPlayedTimestamp: rec.lastPlayedTimestamp,
            sessions: nextSessions,
          };
        })
      );

      if (rec.finalized) {
        const dur = formatDurationMinutes(rec.addedMinutes);
        showToast(
          settings.language === 'fr'
            ? `Session enregistrée : ${rec.title} (+${dur})`
            : `Session recorded: ${rec.title} (+${dur})`
        );
      }
    });

    return () => {
      offUpdate();
      offRecorded();
    };
  }, [settings.language, showToast]);

  // Global Xbox / Guide button IPC listener (works even when AXON was in background!)
  useEffect(() => {
    if (!window.komaWindow?.onXboxGuide) return;
    return window.komaWindow.onXboxGuide(({ forceTv, toggleGuideMenu }) => {
      if (toggleGuideMenu) {
        setSettingsOpen(false);
        setGuideMenuToggleSeq((n) => n + 1);
        return;
      }
      setMode((cur) => {
        const next: AppMode = forceTv ? 'tv' : cur === 'tv' ? 'desktop' : 'tv';
        if (next === 'tv' && cur !== 'tv') {
          setConsoleBootVisible(true);
          komaSound.playConsoleBoot();
          if (consoleBootTimerRef.current) clearTimeout(consoleBootTimerRef.current);
          consoleBootTimerRef.current = setTimeout(() => {
            setConsoleBootVisible(false);
          }, 920);
        }
        return next;
      });
    });
  }, []);

  // Sync native OS Fullscreen when switching between Desktop and Fullscreen TV (10-foot UI)
  useEffect(() => {
    if (window.komaWindow?.isNativeApp) {
      void window.komaWindow.setFullscreen(mode === 'tv');
    }
  }, [mode]);

  // Resizable Sidebar drag listener
  const resizingRef = useRef(false);
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!resizingRef.current) return;
      const clamped = Math.min(440, Math.max(220, Math.round(e.clientX)));
      setUiPrefs((prev) => ({ ...prev, sidebarWidth: clamped }));
    };
    const onUp = () => {
      if (!resizingRef.current) return;
      resizingRef.current = false;
      setIsResizingSidebar(false);
      setUiPrefs((cur) => {
        savePersistedUiPrefs(cur);
        return cur;
      });
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, []);

  // Global Gamepad listener in Desktop mode
  const desktopGamepad = useGamepad(
    useCallback(
      (action) => {
        if (action === 'TOGGLE_MODE') enterTvMode();
      },
      [enterTvMode]
    ),
    mode === 'desktop'
  );

  // Real library games only (zero mock/demo games)
  const libraryGames = useMemo(
    () => games.filter((g) => g.source !== 'mock'),
    [games]
  );

  const hiddenCount = useMemo(
    () => libraryGames.filter((g) => g.isHidden).length,
    [libraryGames]
  );

  const collectionCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const c of uiPrefs.collections || []) {
      counts[c.id] = 0;
    }
    for (const g of libraryGames) {
      if (g.isHidden || !g.collectionIds?.length) continue;
      for (const cid of g.collectionIds) {
        if (counts[cid] !== undefined) counts[cid] += 1;
      }
    }
    return counts;
  }, [libraryGames, uiPrefs.collections]);

  // Shared filter matcher (Scope + Search + Persistent Advanced Filters)
  const matchesFilters = useCallback(
    (g: Game) => {
      const { scope, advancedFilters: f } = uiPrefs;
      const q = searchQuery.trim().toLowerCase();

      // Hidden games handling
      if (scope === 'hidden') {
        if (!g.isHidden) return false;
      } else {
        if (g.isHidden) return false;
      }

      if (scope === 'installed' && !g.installed) return false;
      if (scope === 'favorites' && !g.isFavorite) return false;
      if (scope.startsWith('col:')) {
        const colId = scope.slice(4);
        if (!(g.collectionIds || []).includes(colId)) return false;
      }

      if (f.installStatus === 'installed' && !g.installed) return false;
      if (f.installStatus === 'uninstalled' && g.installed) return false;
      if (f.platforms.length > 0 && !f.platforms.includes(g.platform)) return false;

      if (f.playtime === 'never' && g.playtimeHours > 0) return false;
      if (f.playtime === 'played' && g.playtimeHours <= 0) return false;
      if (f.playtime === '10h' && g.playtimeHours < 10) return false;
      if (f.playtime === '50h' && g.playtimeHours < 50) return false;

      if (f.onlyFavorites && !g.isFavorite) return false;
      if (f.onlyWithSteamAch && !(g.platform === 'steam' && (g.steamAchievements?.totalCount ?? 0) > 0)) {
        return false;
      }
      if (
        f.onlyPerfect100 &&
        !(
          g.platform === 'steam' &&
          g.steamAchievements &&
          g.steamAchievements.totalCount > 0 &&
          g.steamAchievements.unlockedCount >= g.steamAchievements.totalCount
        )
      ) {
        return false;
      }

      if (f.gameType === 'solo' && isNonSoloGame(g)) return false;
      if (f.gameType === 'multiplayer' && !isNonSoloGame(g)) return false;

      if (q && !g.title.toLowerCase().includes(q)) return false;
      return true;
    },
    [uiPrefs, searchQuery]
  );

  // Unified filtered + sorted list shared by BOTH the left Sidebar and right Desktop Library grid!
  const visibleGames = useMemo(() => {
    const { sortBy, pinInstalledTop, sortRecentSidebar } = uiPrefs;
    const effectiveSort: SortOption = sortRecentSidebar ? 'recent' : sortBy;
    return libraryGames.filter(matchesFilters).sort((a, b) => {
      if (pinInstalledTop && a.installed !== b.installed) {
        return a.installed ? -1 : 1;
      }
      if (effectiveSort === 'recent') {
        const diff = (b.lastPlayedTimestamp ?? 0) - (a.lastPlayedTimestamp ?? 0);
        if (diff !== 0) return diff;
        return a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
      }
      if (effectiveSort === 'playtime') {
        const diff = b.playtimeHours - a.playtimeHours;
        if (diff !== 0) return diff;
        return a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
      }
      if (effectiveSort === 'achievements') {
        const pa = a.steamAchievements
          ? a.steamAchievements.unlockedCount / Math.max(1, a.steamAchievements.totalCount)
          : -1;
        const pb = b.steamAchievements
          ? b.steamAchievements.unlockedCount / Math.max(1, b.steamAchievements.totalCount)
          : -1;
        if (pb !== pa) return pb - pa;
        return a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
      }
      return a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
    });
  }, [libraryGames, matchesFilters, uiPrefs]);

  // Left sidebar mirrors the exact same filtered & sorted list as the right Library grid
  const sidebarGames = visibleGames;

  // TV mode hides hidden games cleanly
  const tvGames = useMemo(() => libraryGames.filter((g) => !g.isHidden), [libraryGames]);

  const selectedGame = useMemo(
    () => libraryGames.find((g) => g.id === selectedGameId) ?? null,
    [libraryGames, selectedGameId]
  );

  const handleSelectGame = useCallback(
    (game: Game) => {
      if (desktopView === 'library' || desktopView === 'planner' || desktopView === 'stats') {
        setLastMainView(desktopView);
      }
      setSelectedGameId(game.id);
      setDesktopView('detail');
    },
    [desktopView]
  );

  const handleTogglePlannerGame = useCallback(
    (game: Game) => {
      const current = uiPrefs.plannerItems || [];
      const exists = current.some((i) => i.gameId === game.id);
      if (exists) {
        updateUiPrefs({ plannerItems: current.filter((i) => i.gameId !== game.id) });
        showToast(
          settings.language === 'fr'
            ? `« ${game.title} » retiré du planning`
            : `"${game.title}" removed from planner`
        );
      } else {
        updateUiPrefs({
          plannerItems: [
            ...current,
            {
              id: `plan-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              gameId: game.id,
              title: game.title,
              coverUrl: game.coverUrl,
              platform: game.platform,
              status: 'planned',
              estimatedHours: game.hltb?.averageHours,
              addedAt: new Date().toISOString(),
            },
          ],
        });
        showToast(
          settings.language === 'fr'
            ? `« ${game.title} » ajouté au planning`
            : `"${game.title}" added to planner`
        );
      }
    },
    [uiPrefs.plannerItems, updateUiPrefs, showToast, settings.language]
  );

  const handleLaunchGame = useCallback(
    async (game: Game) => {
      const res = await launchGameOnPc(game, 'launch');
      if (res.ok) {
        komaSound.playLaunch();
        if (window.komaWindow?.trackerNotifyLaunch) {
          void window.komaWindow.trackerNotifyLaunch({ gameId: game.id, title: game.title });
        } else {
          setActiveSessionsById((prev) => ({
            ...prev,
            [game.id]: {
              startedAt: Date.now(),
              elapsedSeconds: 0,
              pendingLaunch: false,
            },
          }));
        }
      }
      showToast(res.ok ? `Lancement de ${game.title}…` : `${game.title} — ${res.message}`);
    },
    [showToast]
  );

  const handleInstallGame = useCallback(
    async (game: Game) => {
      const res = await launchGameOnPc(game, 'install');
      showToast(res.ok ? `Ouverture de Steam pour installer ${game.title}…` : res.message);
    },
    [showToast]
  );

  const handleStopSession = useCallback(
    (gameId: string) => {
      if (window.komaWindow?.trackerStop) {
        const fr = settings.language === 'fr';
        void window.komaWindow.trackerStop(gameId).then(result => {
          if (!result) throw new Error('Tracker unavailable');
          showToast(result.closeRequested
            ? (fr ? 'Fermeture demandée. Compteur arrêté.' : 'Close requested. Timer stopped.')
            : (fr ? 'Compteur arrêté. Aucune fenêtre de jeu fermée.' : 'Timer stopped. No game window closed.'));
        }).catch(() => showToast(fr ? 'Impossible d’arrêter la session.' : 'Could not stop the session.'));
        return;
      }
      const active = activeSessionsById[gameId];
      if (!active) return;
      const elapsedMin = Math.max(1, Math.round((Date.now() - active.startedAt) / 60000));
      const endDate = new Date();
      const startDate = new Date(active.startedAt);
      const fmt = (d: Date) =>
        d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

      setGames((prev) =>
        prev.map((g) => {
          if (g.id !== gameId) return g;
          const nextSeconds = Math.round(g.playtimeHours * 3600) + elapsedMin * 60;
          const nextHours = Number((nextSeconds / 3600).toFixed(3));
          const nextSessions = [
            {
              id: `sess-${gameId}-${Date.now()}`,
              dateLabel: 'Aujourd’hui',
              timeRange: `${fmt(startDate)} – ${fmt(endDate)}`,
              durationMinutes: elapsedMin,
            },
            ...g.sessions,
          ];
          saveUserMeta(g.id, {
            playtimeSeconds: nextSeconds,
            playtimeHours: nextHours,
            lastPlayedTimestamp: Math.floor(Date.now() / 1000),
            sessions: nextSessions,
          });
          return {
            ...g,
            playtimeHours: nextHours,
            lastPlayedLabel: 'À l’instant',
            lastPlayedTimestamp: Math.floor(Date.now() / 1000),
            sessions: nextSessions,
          };
        })
      );

      showToast(`Session enregistrée (+${elapsedMin}m)`);
      setActiveSessionsById((prev) => {
        const next = { ...prev };
        delete next[gameId];
        return next;
      });
    },
    [activeSessionsById, showToast, settings.language]
  );

  const handleToggleFavorite = useCallback((gameId: string) => {
    setGames((prev) =>
      prev.map((g) => {
        if (g.id !== gameId) return g;
        const nextFav = !g.isFavorite;
        saveUserMeta(g.id, { isFavorite: nextFav });
        return { ...g, isFavorite: nextFav };
      })
    );
  }, []);

  const handleCreateCollection = useCallback(
    (name: string) => {
      const clean = name.trim();
      if (!clean) return;
      const id = `col-${Date.now()}`;
      updateUiPrefs({
        collections: [...(uiPrefs.collections || []), { id, name: clean }],
      });
      showToast(`Collection « ${clean} » créée`);
    },
    [uiPrefs.collections, updateUiPrefs, showToast]
  );

  const handleDeleteCollection = useCallback(
    (collectionId: string) => {
      const nextCollections = (uiPrefs.collections || []).filter((c) => c.id !== collectionId);
      updateUiPrefs({
        collections: nextCollections,
        scope: uiPrefs.scope === `col:${collectionId}` ? 'all' : uiPrefs.scope,
      });
      setGames((prev) =>
        prev.map((g) => {
          if (!g.collectionIds?.includes(collectionId)) return g;
          const nextIds = g.collectionIds.filter((id) => id !== collectionId);
          saveUserMeta(g.id, { collectionIds: nextIds });
          return { ...g, collectionIds: nextIds };
        })
      );
    },
    [uiPrefs.collections, uiPrefs.scope, updateUiPrefs]
  );

  const handleToggleCollection = useCallback((gameId: string, collectionId: string) => {
    setGames((prev) =>
      prev.map((g) => {
        if (g.id !== gameId) return g;
        const cur = g.collectionIds || [];
        const nextIds = cur.includes(collectionId)
          ? cur.filter((id) => id !== collectionId)
          : [...cur, collectionId];
        saveUserMeta(g.id, { collectionIds: nextIds });
        return { ...g, collectionIds: nextIds };
      })
    );
    setContextMenu((prev) => {
      if (!prev || prev.game.id !== gameId) return prev;
      const cur = prev.game.collectionIds || [];
      const nextIds = cur.includes(collectionId)
        ? cur.filter((id) => id !== collectionId)
        : [...cur, collectionId];
      return { ...prev, game: { ...prev.game, collectionIds: nextIds } };
    });
  }, []);

  const handleToggleHidden = useCallback(
    (gameId: string) => {
      let nowHidden = false;
      setGames((prev) =>
        prev.map((g) => {
          if (g.id !== gameId) return g;
          nowHidden = !g.isHidden;
          saveUserMeta(g.id, { isHidden: nowHidden });
          return { ...g, isHidden: nowHidden };
        })
      );
      if (nowHidden && selectedGameId === gameId) {
        setDesktopView('library');
        setSelectedGameId(null);
      }
      showToast(nowHidden ? 'Jeu masqué' : 'Jeu réaffiché');
    },
    [selectedGameId, showToast]
  );

  const handleRemoveManual = useCallback(
    (gameId: string) => {
      removeManualGame(gameId);
      setGames((prev) => prev.filter((g) => g.id !== gameId));
      if (selectedGameId === gameId) {
        setDesktopView('library');
        setSelectedGameId(null);
      }
      showToast('Jeu retiré d’AXON');
    },
    [selectedGameId, showToast]
  );

  const handleAddHours = useCallback(
    (gameId: string, deltaHours: number) => {
      if (!Number.isFinite(deltaHours) || deltaHours <= 0) return;
      const metaMap = loadUserMetaMap();
      setGames((prev) =>
        prev.map((g) => {
          if (g.id !== gameId) return g;
          const prevSeconds =
            metaMap[g.id]?.playtimeSeconds !== undefined
              ? metaMap[g.id].playtimeSeconds!
              : Math.round(g.playtimeHours * 3600);
          const nextSeconds = Math.max(0, prevSeconds + Math.round(deltaHours * 3600));
          const nextHours = Number((nextSeconds / 3600).toFixed(3));
          saveUserMeta(g.id, { playtimeSeconds: nextSeconds, playtimeHours: nextHours });
          return { ...g, playtimeHours: nextHours };
        })
      );
      showToast(`+${String(deltaHours).replace('.', ',')} h ajoutées`);
    },
    [showToast]
  );

  const handleSetTotalHours = useCallback(
    (gameId: string, totalHours: number) => {
      if (!Number.isFinite(totalHours) || totalHours < 0) return;
      const nextSeconds = Math.max(0, Math.round(totalHours * 3600));
      const clamped = Number((nextSeconds / 3600).toFixed(3));
      setGames((prev) =>
        prev.map((g) => {
          if (g.id !== gameId) return g;
          saveUserMeta(g.id, { playtimeSeconds: nextSeconds, playtimeHours: clamped });
          return { ...g, playtimeHours: clamped };
        })
      );
      showToast(`Temps de jeu défini à ${String(Number(totalHours.toFixed(1))).replace('.', ',')} h`);
    },
    [showToast]
  );

  const handleSetLaunchOptions = useCallback(
    (gameId: string, patch: { customExecutablePath?: string; launchArgs?: string }) => {
      const cleanedExe = patch.customExecutablePath?.trim() || undefined;
      const cleanedArgs = patch.launchArgs?.trim() || undefined;
      saveUserMeta(gameId, {
        customExecutablePath: cleanedExe,
        launchArgs: cleanedArgs,
      });
      setGames((prev) =>
        prev.map((g) =>
          g.id === gameId
            ? { ...g, customExecutablePath: cleanedExe, launchArgs: cleanedArgs }
            : g
        )
      );
      showToast(
        cleanedExe
          ? `Exécutable mis à jour : ${cleanedExe.split(/[\\/]/).pop()}`
          : 'Options de lancement enregistrées'
      );
    },
    [showToast]
  );

  const handleSetCustomProcessName = useCallback(
    (gameId: string, processName: string) => {
      const cleaned = processName.trim();
      saveUserMeta(gameId, { customProcessName: cleaned || undefined });
      setGames((prev) =>
        prev.map((g) =>
          g.id === gameId ? { ...g, customProcessName: cleaned || undefined } : g
        )
      );
      showToast(
        cleaned
          ? `Processus surveillé : ${cleaned}`
          : 'Détection automatique du processus rétablie'
      );
    },
    [showToast]
  );

  const handleUpdateArtworks = useCallback(
    (gameId: string, patch: CustomArtworkPatch) => {
      saveUserMeta(gameId, patch);
      setGames((prev) =>
        prev.map((g) => {
          if (g.id !== gameId) return g;
          return {
            ...g,
            heroUrl: patch.customHeroUrl !== undefined ? patch.customHeroUrl : g.heroUrl,
            coverUrl: patch.customCoverUrl !== undefined ? patch.customCoverUrl : g.coverUrl,
            iconUrl: patch.customIconUrl !== undefined ? patch.customIconUrl : g.iconUrl,
            logoUrl: patch.customLogoUrl !== undefined ? patch.customLogoUrl : g.logoUrl,
          };
        })
      );
      showToast('Artwork mis à jour');
    },
    [showToast]
  );

  const handleAddManualGame = useCallback(
    (input: {
      title: string;
      platform: Platform;
      executablePath: string;
      iconUrl?: string;
      coverUrl?: string;
      heroUrl?: string;
    }) => {
      const created = addManualGame(input);
      setGames((prev) =>
        [...prev, created].sort((a, b) =>
          a.title.localeCompare(b.title, undefined, { sensitivity: 'base' })
        )
      );
      setSelectedGameId(created.id);
      setDesktopView('detail');
      showToast(`« ${created.title} » ajouté à AXON`);

      // Automatically fetch & download missing artworks (SteamGridDB / Steam / IGDB) for newly added local games!
      if (!created.coverUrl || !created.heroUrl) {
        autoArtAttemptedRef.current.add(created.id);
        void autoFetchArtworksForGame({
          gameId: created.id,
          title: created.title,
          steamGridDbApiKey: settings.steamGridDbApiKey,
          downloadLocal: true,
        }).then((res) => {
          if (!res.ok) return;
          const patch: CustomArtworkPatch = {};
          if (!created.heroUrl && res.heroUrl) patch.customHeroUrl = res.heroUrl;
          if (!created.coverUrl && res.coverUrl) patch.customCoverUrl = res.coverUrl;
          if ((!created.iconUrl || created.iconUrl.startsWith('data:image/png')) && res.iconUrl) {
            patch.customIconUrl = res.iconUrl;
          }
          if (!created.logoUrl && res.logoUrl) patch.customLogoUrl = res.logoUrl;
          if (Object.keys(patch).length > 0) {
            saveUserMeta(created.id, patch);
            setGames((prev) =>
              prev.map((item) =>
                item.id === created.id
                  ? {
                      ...item,
                      heroUrl: patch.customHeroUrl || item.heroUrl,
                      coverUrl: patch.customCoverUrl || item.coverUrl,
                      iconUrl: patch.customIconUrl || item.iconUrl,
                      logoUrl: patch.customLogoUrl || item.logoUrl,
                    }
                  : item
              )
            );
            showToast(`Artworks téléchargés pour « ${created.title} »`);
          }
        });
      }
    },
    [settings.steamGridDbApiKey, showToast]
  );

  const handleUpdateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveAppSettings(next);
      scheduleUnifiedDiskSave();
      return next;
    });
  }, []);

  const handleImportBackupDoc = useCallback(
    (doc: KomaDataDocument, summary: { restoredArtworks: number; restoredGamesCount: number }) => {
      const restored = applyImportedKomaData(doc);
      setSettings(restored.profile);
      setUiPrefs(restored.uiPrefs);

      // Re-enrich current library + merge restored manual games immediately!
      setGames((prev) => {
        const nonManual = prev.filter((g) => g.source !== 'manual');
        const merged = [...nonManual, ...restored.manualGames]
          .map((g) => enrichGameWithMeta(g, restored.gamesMeta))
          .sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }));
        return merged;
      });

      showToast(
        restored.profile.language === 'fr'
          ? `Sauvegarde restaurée (${summary.restoredGamesCount} jeux, ${summary.restoredArtworks} artworks)`
          : `Backup restored (${summary.restoredGamesCount} games, ${summary.restoredArtworks} artworks)`
      );
    },
    [showToast]
  );

  const handleContextMenuGame = useCallback((e: React.MouseEvent, game: Game) => {
    e.preventDefault();
    e.stopPropagation();
    setContextMenu({ game, x: e.clientX, y: e.clientY });
  }, []);

  const handleHeaderDoubleClick = () => {
    if (window.komaWindow?.isNativeApp) {
      void window.komaWindow.toggleMaximize();
    }
  };

  const showStartupSplash = !splashDismissed && (!splashMinDone || !initialReady);

  return (
    <MotionConfig reducedMotion={settings.reducedMotion ? 'always' : 'user'}>
    <div
      className={`relative flex h-screen w-screen flex-col overflow-hidden bg-[#07080B] text-white ${
        isResizingSidebar ? 'cursor-col-resize select-none' : ''
      }`}
    >
      {/* Signature Cinematic Startup Intro (dissolves cleanly once intro + library are ready) */}
      <StartupSplash
        visible={showStartupSplash}
        isStillLoading={!initialReady}
        loadingLabel={t.loadingLibraryTitle}
        loadingSub={t.loadingLibrarySub}
        onDismiss={() => setSplashDismissed(true)}
      />

      {/* PS5-Inspired Console Boot Transition when entering Fullscreen TV mode */}
      <ConsoleBootTransition
        visible={consoleBootVisible}
        language={settings.language}
        onDismiss={() => setConsoleBootVisible(false)}
      />

      {initialReady && (
        <AnimatePresence mode="wait">
          {mode === 'tv' ? (
            <motion.div
              key="tv-mode"
              initial={{ opacity: 0, scale: 1.02 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.985 }}
              transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
              className="h-full w-full"
            >
              <Suspense fallback={null}>
              <FullscreenTV
                t={t}
                games={tvGames}
                initialGameId={selectedGameId}
                activeSessionsById={activeSessionsById}
                avatarUrl={settings.avatarUrl}
                avatarPosition={settings.avatarPosition}
                displayName={settings.displayName}
                clock24h={settings.clock24h}
                hideHltbOnMultiplayer={settings.hideHltbOnMultiplayer}
                steamId64={settings.steamId64}
                steamApiKey={settings.steamApiKey}
                onLaunchGame={(game) => activeSessionsById[game.id]
                  ? handleStopSession(game.id)
                  : handleLaunchGame(game)}
                onInstallGame={handleInstallGame}
                onToggleFavorite={handleToggleFavorite}
                onOpenDesktopDetail={(g) => {
                  setSelectedGameId(g.id);
                  setDesktopView('detail');
                  setMode('desktop');
                }}
                onExitTvMode={() => setMode('desktop')}
                onOpenSettings={() => openSettingsAt('profile')}
                inputSuspended={settingsOpen}
                guideMenuToggleSeq={guideMenuToggleSeq}
              />
              </Suspense>
            </motion.div>
          ) : (
            <motion.div
              key="desktop-mode"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              className="relative flex h-full w-full overflow-hidden bg-[#07080B]"
            >
              {/* Exact Figma 96:44 + 96:45 AXON Violet Atmospheric Canvas (#6847D9 @ 50% + Obsidian Vignette) */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-0 transition-colors duration-500"
                style={{
                  backgroundColor: 'rgba(var(--koma-ambient-rgb), 0.50)',
                }}
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-0"
                style={{
                  background:
                    'linear-gradient(180deg, rgba(7, 8, 11, 0.54) 0%, rgba(7, 8, 11, 0.86) 36%, rgba(7, 8, 11, 0.99) 100%)',
                }}
              />

              <Sidebar
                width={uiPrefs.sidebarWidth}
                t={t}
                games={sidebarGames}
                hiddenCount={hiddenCount}
                collections={uiPrefs.collections || []}
                collectionCounts={collectionCounts}
                selectedGameId={desktopView === 'detail' ? selectedGameId : null}
                runningGameIds={Object.keys(activeSessionsById).filter(
                  (id) => !activeSessionsById[id].pendingLaunch
                )}
                searchQuery={searchQuery}
                scope={uiPrefs.scope}
                pinInstalledTop={uiPrefs.pinInstalledTop}
                sortRecentSidebar={uiPrefs.sortRecentSidebar || uiPrefs.sortBy === 'recent'}
                advancedFilters={uiPrefs.advancedFilters}
                scanning={scanning}
                onSearchChange={setSearchQuery}
                onScopeChange={(scope: SidebarScope) => {
                  updateUiPrefs({ scope });
                  if (scope === 'all' || scope.startsWith('col:')) setDesktopView('library');
                }}
                onCreateCollection={handleCreateCollection}
                onDeleteCollection={handleDeleteCollection}
                onTogglePinInstalled={() =>
                  updateUiPrefs({ pinInstalledTop: !uiPrefs.pinInstalledTop })
                }
                onToggleSortRecent={() => {
                  const nextRecent = !(uiPrefs.sortRecentSidebar || uiPrefs.sortBy === 'recent');
                  updateUiPrefs({
                    sortRecentSidebar: nextRecent,
                    sortBy: nextRecent ? 'recent' : 'alphabetical',
                  });
                }}
                onUpdateFilters={(advancedFilters: AdvancedFilters) =>
                  updateUiPrefs({ advancedFilters })
                }
                onRescan={() => void runFullRefresh({ forceSteam: true, notify: true })}
                onSelectGame={handleSelectGame}
                onContextMenuGame={handleContextMenuGame}
                onOpenAddModal={() => setAddModalOpen(true)}
              />

              {/* Resizable Vertical Sidebar Divider Handle */}
              <div
                onMouseDown={() => {
                  resizingRef.current = true;
                  setIsResizingSidebar(true);
                }}
                title="Redimensionner le menu"
                className="group relative z-30 h-full w-[5px] -mx-[2px] shrink-0 cursor-col-resize"
              >
                <div
                  className={`mx-auto h-full w-px transition-colors ${
                    isResizingSidebar
                      ? 'bg-koma-accent/70'
                      : 'bg-transparent group-hover:bg-white/[0.14]'
                  }`}
                />
              </div>

              {/* Right Pane: Persistent Rock-Solid Top Bar + Fluid Transitioning Content Below */}
              <div className="relative z-10 flex h-full flex-1 flex-col overflow-hidden">
                <header
                  onDoubleClick={handleHeaderDoubleClick}
                  className="koma-drag-region pointer-events-auto absolute inset-x-0 top-0 z-30 flex h-[92px] items-start justify-between px-[36px] pt-[24px] select-none xl:px-[48px]"
                >
                  <div className="flex h-[44px] items-center">
                    <AnimatePresence mode="wait">
                      {desktopView === 'detail' ? (
                        <motion.button
                          key="back-to-library"
                          type="button"
                          onClick={() => setDesktopView(lastMainView)}
                          initial={{ opacity: 0, x: -10 }}
                          animate={{ opacity: 1, x: 0 }}
                          exit={{ opacity: 0, x: -10 }}
                          whileTap={{ scale: 0.96 }}
                          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                          className="koma-no-drag flex h-[40px] cursor-pointer items-center gap-[8px] rounded-full bg-white/[0.06] pr-[20px] pl-[14px] text-[15px] font-semibold text-white/95 backdrop-blur-[12px] transition-colors hover:bg-white/[0.12]"
                        >
                          <ChevronIcon size={16} direction="left" />
                          <span>
                            {lastMainView === 'stats'
                              ? t.navStats
                              : lastMainView === 'planner'
                                ? t.navPlanner
                                : t.backLibrary}
                          </span>
                        </motion.button>
                      ) : (
                        <motion.div
                          key="top-view-tabs"
                          initial={{ opacity: 0, x: -6 }}
                          animate={{ opacity: 1, x: 0 }}
                          exit={{ opacity: 0, x: -6 }}
                          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                          className="koma-no-drag flex items-center gap-1 rounded-full bg-white/[0.05] p-1 backdrop-blur-[12px]"
                        >
                          <button
                            type="button"
                            title={t.navLibrary}
                            onClick={() => {
                              setDesktopView('library');
                              setLastMainView('library');
                            }}
                            className={`relative flex h-[34px] cursor-pointer items-center gap-2 rounded-full text-[13.5px] font-semibold transition-colors ${
                              desktopView === 'library'
                                ? 'px-4 text-white'
                                : 'px-3 text-white/60 hover:text-white/90 xl:px-4'
                            }`}
                          >
                            {desktopView === 'library' && (
                              <motion.span
                                layoutId="axon-top-nav-pill"
                                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                                className="pointer-events-none absolute inset-0 rounded-full bg-white/[0.12]"
                              />
                            )}
                            <GridIcon size={14} className="relative z-10 shrink-0" />
                            <span
                              className={`relative z-10 ${
                                desktopView === 'library' ? 'inline' : 'hidden xl:inline'
                              }`}
                            >
                              {t.navLibrary}
                            </span>
                          </button>

                          <button
                            type="button"
                            title={t.navStats}
                            onClick={() => {
                              setDesktopView('stats');
                              setLastMainView('stats');
                            }}
                            className={`relative flex h-[34px] cursor-pointer items-center gap-2 rounded-full text-[13.5px] font-semibold transition-colors ${
                              desktopView === 'stats'
                                ? 'px-4 text-white'
                                : 'px-3 text-white/60 hover:text-white/90 xl:px-4'
                            }`}
                          >
                            {desktopView === 'stats' && (
                              <motion.span
                                layoutId="axon-top-nav-pill"
                                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                                className="pointer-events-none absolute inset-0 rounded-full bg-white/[0.12]"
                              />
                            )}
                            <BarChartIcon size={14} className="relative z-10 shrink-0" />
                            <span
                              className={`relative z-10 ${
                                desktopView === 'stats' ? 'inline' : 'hidden xl:inline'
                              }`}
                            >
                              {t.navStats}
                            </span>
                          </button>

                          <button
                            type="button"
                            title={t.navPlanner}
                            onClick={() => {
                              setDesktopView('planner');
                              setLastMainView('planner');
                            }}
                            className={`relative flex h-[34px] cursor-pointer items-center gap-2 rounded-full text-[13.5px] font-semibold transition-colors ${
                              desktopView === 'planner'
                                ? 'px-4 text-white'
                                : 'px-3 text-white/60 hover:text-white/90 xl:px-4'
                            }`}
                          >
                            {desktopView === 'planner' && (
                              <motion.span
                                layoutId="axon-top-nav-pill"
                                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                                className="pointer-events-none absolute inset-0 rounded-full bg-white/[0.12]"
                              />
                            )}
                            <CalendarListIcon size={14} className="relative z-10 shrink-0" />
                            <span
                              className={`relative z-10 ${
                                desktopView === 'planner' ? 'inline' : 'hidden xl:inline'
                              }`}
                            >
                              {t.navPlanner}
                            </span>
                          </button>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>

                  <TopRightCluster
                    mode="desktop"
                    t={t}
                    gamepadConnected={desktopGamepad.connected}
                    gamepadBattery={desktopGamepad.battery}
                    avatarUrl={settings.avatarUrl}
                    avatarPosition={settings.avatarPosition}
                    displayName={settings.displayName}
                    clock24h={settings.clock24h}
                    onToggleMode={enterTvMode}
                    onOpenSettings={() => openSettingsAt('profile')}
                  />
                </header>

                {/* Keep DesktopLibrary persistently mounted so cover images stay decoded in GPU memory (0ms instant tab return!) */}
                <div
                  className={
                    desktopView === 'library'
                      ? 'flex h-full w-full flex-1 overflow-hidden'
                      : 'hidden'
                  }
                >
                  <DesktopLibrary
                    t={t}
                    games={visibleGames}
                    totalLibraryCount={libraryGames.length}
                    sortBy={uiPrefs.sortRecentSidebar ? 'recent' : uiPrefs.sortBy}
                    onlyPerfect100={uiPrefs.advancedFilters.onlyPerfect100}
                    onSortChange={(sortBy: SortOption) =>
                      updateUiPrefs({
                        sortBy,
                        sortRecentSidebar: sortBy === 'recent',
                      })
                    }
                    onSelectGame={handleSelectGame}
                    onContextMenuGame={handleContextMenuGame}
                    onOpenActivity={() => {
                      setDesktopView('stats');
                      setLastMainView('stats');
                    }}
                    onTogglePerfect100={() =>
                      updateUiPrefs({
                        advancedFilters: {
                          ...uiPrefs.advancedFilters,
                          onlyPerfect100: !uiPrefs.advancedFilters.onlyPerfect100,
                        },
                      })
                    }
                    onAddGame={() => setAddModalOpen(true)}
                    onRescan={() => void runFullRefresh({ forceSteam: true, notify: true })}
                    onOpenSettings={() => openSettingsAt('integrations')}
                  />
                </div>

                <Suspense fallback={null}>
                {desktopView === 'detail' && selectedGame ? (
                  <motion.div
                    key="view-detail"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                    className="flex h-full w-full flex-1 overflow-hidden"
                  >
                    <DesktopGameDetail
                      t={t}
                      game={selectedGame}
                      isRunning={Boolean(activeSessionsById[selectedGame.id])}
                      liveElapsedSeconds={
                        activeSessionsById[selectedGame.id]?.elapsedSeconds ?? 0
                      }
                      livePending={activeSessionsById[selectedGame.id]?.pendingLaunch ?? false}
                      hideHltbOnMultiplayer={settings.hideHltbOnMultiplayer}
                      steamId64={settings.steamId64}
                      steamApiKey={settings.steamApiKey}
                      onLaunch={handleLaunchGame}
                      onInstall={handleInstallGame}
                      onStopSession={() => handleStopSession(selectedGame.id)}
                      onToggleFavorite={handleToggleFavorite}
                      onOpenGameSettings={(g) =>
                        setGameSettingsTarget({ id: g.id, tab: 'launch' })
                      }
                    />
                  </motion.div>
                ) : desktopView === 'planner' ? (
                  <motion.div
                    key="view-planner"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                    className="flex h-full w-full flex-1 overflow-hidden"
                  >
                    <DesktopPlanner
                      t={t}
                      language={settings.language}
                      games={libraryGames}
                      items={uiPrefs.plannerItems || []}
                      steamGridDbApiKey={settings.steamGridDbApiKey}
                      onChangeItems={(plannerItems) => updateUiPrefs({ plannerItems })}
                      onSelectGame={handleSelectGame}
                      onLaunchGame={handleLaunchGame}
                      onShowToast={showToast}
                    />
                  </motion.div>
                ) : desktopView === 'stats' ? (
                  <motion.div
                    key="view-stats"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                    className="flex h-full w-full flex-1 overflow-hidden"
                  >
                    <DesktopStats
                      t={t}
                      language={settings.language}
                      games={libraryGames}
                      onSelectGame={handleSelectGame}
                    />
                  </motion.div>
                ) : null}
                </Suspense>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      )}

      <Suspense fallback={null}>
      {addModalOpen && (
        <AddGameModal
          open={addModalOpen}
          t={t}
          onClose={() => setAddModalOpen(false)}
          onAdd={handleAddManualGame}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          open={settingsOpen}
          initialTab={settingsInitialTab}
          initialFeedbackSubTab={settingsFeedbackSubTab}
          currentMode={mode}
          t={t}
          settings={settings}
          games={games}
          scanning={scanning}
          steamSyncing={steamSyncing}
          steamSyncInfo={steamSyncInfo}
          onUpdateSettings={handleUpdateSettings}
          onAddHours={handleAddHours}
          onSetTotalHours={handleSetTotalHours}
          onToggleHidden={handleToggleHidden}
          onClearLibraryCache={() => {
            clearLibraryCache();
            showToast(
              settings.language === 'fr'
                ? 'Cache vidé — nouveau scan lancé'
                : 'Cache cleared — running fresh scan'
            );
            void runFullRefresh({ forceSteam: true, notify: true });
          }}
          onOpenOnboarding={() => {
            setSettingsOpen(false);
            setOnboardingOpen(true);
          }}
          onRescan={() => void runFullRefresh({ forceSteam: true, notify: true })}
          onSyncSteam={() => void runFullRefresh({ forceSteam: true, notify: true })}
          onImportBackup={handleImportBackupDoc}
          onShowToast={showToast}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {onboardingOpen && (
        <OnboardingModal
          open={onboardingOpen}
          settings={settings}
          gamesCount={libraryGames.length}
          steamSyncInfo={steamSyncInfo}
          onUpdateSettings={handleUpdateSettings}
          onShowToast={showToast}
          onComplete={() => setOnboardingOpen(false)}
        />
      )}

      {gameSettingsTarget && (
        <GameSettingsModal
          t={t}
          game={
            gameSettingsTarget
              ? (libraryGames.find((g) => g.id === gameSettingsTarget.id) ?? null)
              : null
          }
          initialTab={gameSettingsTarget?.tab}
          steamGridDbApiKey={settings.steamGridDbApiKey}
          onClose={() => setGameSettingsTarget(null)}
          onAddHours={handleAddHours}
          onSetTotalHours={handleSetTotalHours}
          onSetLaunchOptions={handleSetLaunchOptions}
          onSetCustomProcessName={handleSetCustomProcessName}
          onUpdateArtworks={handleUpdateArtworks}
          onUpdateSteamGridDbKey={(steamGridDbApiKey) =>
            handleUpdateSettings({ steamGridDbApiKey })
          }
          onToggleHidden={handleToggleHidden}
        />
      )}
      </Suspense>

      <GameContextMenu
        menu={contextMenu}
        t={t}
        collections={uiPrefs.collections || []}
        isInPlanner={Boolean(
          contextMenu && (uiPrefs.plannerItems || []).some((i) => i.gameId === contextMenu.game.id)
        )}
        onClose={() => setContextMenu(null)}
        onPlay={handleLaunchGame}
        onInstall={handleInstallGame}
        onOpenDetail={handleSelectGame}
        onToggleFavorite={handleToggleFavorite}
        onTogglePlanner={handleTogglePlannerGame}
        onToggleCollection={handleToggleCollection}
        onOpenProperties={(g, tab) => setGameSettingsTarget({ id: g.id, tab })}
        onOpenFolder={(g) => void openGameFolder(g.installPath)}
        onOpenBackloggd={(g) => {
          const clean = g.title.replace(/[™®©]/g, '').trim();
          const url =
            g.backloggd?.url ||
            `https://backloggd.com/search/games/${encodeURIComponent(clean)}/`;
          void openExternalUrl(url);
        }}
        onToggleHidden={handleToggleHidden}
        onRemoveManual={handleRemoveManual}
      />

      {activityOpen && (
        <Suspense fallback={null}>
          <ActivityModal
            open={activityOpen}
            t={t}
            language={settings.language}
            games={libraryGames}
            onSelectGame={handleSelectGame}
            onClose={() => setActivityOpen(false)}
          />
        </Suspense>
      )}

      {/* Discreet PS5-style In-App Update Banner (only appears when a new GitHub Release is available/downloaded) */}
      <AnimatePresence>
        {!updaterDismissed &&
          updaterState &&
          (updaterState.status === 'available' ||
            updaterState.status === 'downloading' ||
            updaterState.status === 'downloaded') && (
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
              className="fixed right-6 bottom-6 z-50 flex items-center gap-3 rounded-[18px] bg-[#14161D]/95 px-4 py-3 text-xs text-white/90 shadow-[0_20px_54px_rgba(0,0,0,0.75)] backdrop-blur-2xl"
            >
              <div className="min-w-0">
                <div className="font-semibold text-white/95">
                  {updaterState.status === 'downloaded'
                    ? `AXON v${updaterState.availableVersion} prêt à installer`
                    : updaterState.status === 'downloading'
                      ? `Téléchargement d’AXON v${updaterState.availableVersion} (${Math.round(updaterState.percent)}%)`
                      : `Mise à jour AXON v${updaterState.availableVersion} disponible`}
                </div>
                {updaterState.status === 'downloading' && (
                  <div className="mt-1.5 h-[3px] w-44 overflow-hidden rounded-full bg-white/[0.08]">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${Math.min(100, Math.max(3, updaterState.percent))}%`,
                        background: 'var(--koma-gradient)',
                      }}
                    />
                  </div>
                )}
              </div>

              {updaterState.status === 'available' && (
                <button
                  type="button"
                  onClick={() => void window.komaWindow?.updaterDownload?.()}
                  className="koma-ps5-btn cursor-pointer rounded-full bg-koma-accent px-3.5 py-1.5 text-[11px] font-bold text-[#07080B]"
                >
                  {t.updatesDownloadBtn}
                </button>
              )}
              {updaterState.status === 'downloaded' && (
                <button
                  type="button"
                  onClick={() => void window.komaWindow?.updaterInstall?.()}
                  className="koma-ps5-btn cursor-pointer rounded-full bg-[#4ADE80] px-3.5 py-1.5 text-[11px] font-bold text-[#07080B]"
                >
                  {t.updatesInstallBtn}
                </button>
              )}
              {updaterState.status !== 'downloading' && (
                <button
                  type="button"
                  onClick={() => setUpdaterDismissed(true)}
                  className="cursor-pointer rounded-full px-2 py-1 text-[11px] text-white/45 transition hover:text-white/85"
                >
                  ✕
                </button>
              )}
            </motion.div>
          )}
      </AnimatePresence>

      {/* Minimal Obsidian Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.97 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="pointer-events-none fixed right-6 bottom-6 z-50 rounded-full bg-[#15171F]/95 px-5 py-2.5 text-xs font-semibold text-white/90 shadow-2xl backdrop-blur-2xl"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
    </MotionConfig>
  );
}

export default App;
