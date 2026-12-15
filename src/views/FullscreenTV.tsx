import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { Game, TvTab } from '../types/game';
import type { TranslationDict } from '../i18n/translations';
import {
  fetchLiveBackloggd,
  fetchLiveHltb,
  fetchLiveSteamAchievements,
  formatDurationMinutes,
  formatHours,
  formatLiveElapsed,
} from '../services/scannerService';
import { isNonSoloGame } from '../data/mockGames';
import { komaSound } from '../services/soundService';
import { prefetchGameDetailMedia } from '../services/imagePreload';
import { useGamepad, type GamepadAction } from '../hooks/useGamepad';
import { GameCoverCard } from '../components/GameCoverCard';
import { TopRightCluster } from '../components/TopRightCluster';
import {
  AchievementIcon,
  ClockFilledIcon,
  DownloadIcon,
  MoreIcon,
  PlayIcon,
  StarIcon,
  WinCloseIcon,
} from '../components/Icons';

interface FullscreenTVProps {
  t: TranslationDict;
  games: Game[];
  initialGameId: string | null;
  activeSessionsById: Record<
    string,
    { startedAt: number; elapsedSeconds: number; pendingLaunch: boolean }
  >;
  avatarUrl: string;
  avatarPosition?: 'center' | 'top';
  displayName?: string;
  clock24h?: boolean;
  hideHltbOnMultiplayer?: boolean;
  steamId64?: string;
  steamApiKey?: string;
  onLaunchGame: (game: Game) => void;
  onInstallGame: (game: Game) => void;
  onToggleFavorite: (gameId: string) => void;
  onOpenDesktopDetail: (game: Game) => void;
  onExitTvMode: () => void;
  onOpenSettings: () => void;
  inputSuspended?: boolean;
  guideMenuToggleSeq?: number;
}

const TV_TAB_IDS: TvTab[] = ['recent', 'library', 'favorites'];

type TvFocusZone = 'header' | 'carousel' | 'actions';
type TvActionTarget = 'play' | 'more' | 'sessions' | 'achievements';
type TvOverlayMode = null | 'detail' | 'sessions' | 'achievements' | 'guide';

type GuideMenuActionId = 'resume' | 'windowed' | 'settings' | 'quit' | 'shutdown';

export function FullscreenTV({
  t,
  games,
  initialGameId,
  activeSessionsById,
  avatarUrl,
  avatarPosition,
  displayName,
  clock24h,
  hideHltbOnMultiplayer = true,
  steamId64,
  steamApiKey,
  onLaunchGame,
  onInstallGame,
  onToggleFavorite,
  onOpenDesktopDetail,
  onExitTvMode,
  onOpenSettings,
  inputSuspended = false,
  guideMenuToggleSeq = 0,
}: FullscreenTVProps) {
  const [activeTab, setActiveTab] = useState<TvTab>('recent');
  const [focusedIndex, setFocusedIndex] = useState(0);
  const [focusZone, setFocusZone] = useState<TvFocusZone>('carousel');
  const [headerFocusIndex, setHeaderFocusIndex] = useState(0); // 0 = Windowed mode pill, 1 = Profile avatar
  const [actionFocusIndex, setActionFocusIndex] = useState(0);
  const [guideFocusIndex, setGuideFocusIndex] = useState(0);
  const [confirmShutdown, setConfirmShutdown] = useState(false);
  const [logoOk, setLogoOk] = useState(true);
  const [heroCurrUrl, setHeroCurrUrl] = useState<string | null>(null);
  const [heroPrevUrl, setHeroPrevUrl] = useState<string | null>(null);
  const [heroCurrReady, setHeroCurrReady] = useState(false);
  const [activeOverlay, setActiveOverlay] = useState<TvOverlayMode>(null);
  const [overlayAch, setOverlayAch] = useState<Game['steamAchievements']>(undefined);
  const [overlayBackloggd, setOverlayBackloggd] = useState<Game['backloggd']>(undefined);
  const [overlayHltb, setOverlayHltb] = useState<Game['hltb']>(undefined);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const overlayScrollRef = useRef<HTMLDivElement | null>(null);
  const prevGuideSeqRef = useRef(guideMenuToggleSeq);

  const isFr = t.play === 'Jouer';

  const tvTabs: { id: TvTab; label: string }[] = [
    { id: 'recent', label: t.tvRecent },
    { id: 'library', label: t.tvLibrary },
    { id: 'favorites', label: t.tvFavorites },
  ];

  // Header D-pad items: ONLY right-side controls (tabs are switched via LB/RB!)
  // [0] = Retour au mode fenêtré, [1] = Profil / Paramètres
  const headerItemsCount = 2;

  const guideMenuItems = useMemo<{ id: GuideMenuActionId; label: string; danger?: boolean }[]>(
    () => [
      { id: 'resume', label: isFr ? 'Continuer' : 'Continue' },
      { id: 'windowed', label: isFr ? 'Fermer le mode plein écran' : 'Exit fullscreen mode' },
      { id: 'settings', label: isFr ? 'Paramètres' : 'Settings' },
      { id: 'quit', label: isFr ? 'Fermer AXON' : 'Quit AXON' },
      {
        id: 'shutdown',
        label: confirmShutdown
          ? isFr
            ? 'Confirmer l’extinction du PC'
            : 'Confirm PC shutdown'
          : isFr
            ? 'Éteindre l’ordinateur'
            : 'Shut down PC',
        danger: true,
      },
    ],
    [isFr, confirmShutdown]
  );

  // Toggle the 10-foot Guide / Power menu whenever Guide button is pressed while already in Console Mode
  useEffect(() => {
    if (guideMenuToggleSeq === prevGuideSeqRef.current) return;
    prevGuideSeqRef.current = guideMenuToggleSeq;
    setConfirmShutdown(false);
    setGuideFocusIndex(0);
    setActiveOverlay((cur) => {
      if (cur === 'guide') {
        komaSound.playBack();
        return null;
      }
      komaSound.playConfirm();
      return 'guide';
    });
  }, [guideMenuToggleSeq]);

  const executeGuideAction = useCallback(
    (id: GuideMenuActionId) => {
      if (id === 'resume') {
        komaSound.playBack();
        setConfirmShutdown(false);
        setActiveOverlay(null);
      } else if (id === 'windowed') {
        komaSound.playBack();
        setConfirmShutdown(false);
        setActiveOverlay(null);
        onExitTvMode();
      } else if (id === 'settings') {
        komaSound.playConfirm();
        setConfirmShutdown(false);
        setActiveOverlay(null);
        onOpenSettings();
      } else if (id === 'quit') {
        komaSound.playBack();
        setConfirmShutdown(false);
        setActiveOverlay(null);
        if (window.komaWindow?.quitApp) {
          void window.komaWindow.quitApp();
        } else {
          window.close();
        }
      } else if (id === 'shutdown') {
        if (!confirmShutdown) {
          komaSound.playConfirm();
          setConfirmShutdown(true);
          return;
        }
        komaSound.playBack();
        setConfirmShutdown(false);
        setActiveOverlay(null);
        void window.komaWindow?.shutdownPc?.();
      }
    },
    [confirmShutdown, onExitTvMode, onOpenSettings]
  );

  const filteredGames = useMemo(() => {
    const list = [...games];
    if (activeTab === 'favorites') {
      const favs = list.filter((g) => g.isFavorite);
      return favs.length > 0 ? favs : list;
    }
    if (activeTab === 'recent') {
      return list.sort((a, b) => (b.lastPlayedTimestamp ?? 0) - (a.lastPlayedTimestamp ?? 0));
    }
    return list.sort((a, b) => a.title.localeCompare(b.title));
  }, [games, activeTab]);

  // Sync initial selection
  useEffect(() => {
    if (!initialGameId) return;
    const idx = filteredGames.findIndex((g) => g.id === initialGameId);
    if (idx >= 0) setFocusedIndex(idx);
  }, [initialGameId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Clamp index when switching tabs
  useEffect(() => {
    setFocusedIndex((i) => Math.min(Math.max(0, i), Math.max(0, filteredGames.length - 1)));
  }, [filteredGames.length]);

  const activeGame = filteredGames[focusedIndex] ?? filteredGames[0];
  const activeSteamAch =
    activeGame?.platform === 'steam' ? activeGame.steamAchievements : undefined;
  const hasProgressCard = Boolean(
    activeGame?.platform === 'steam' && activeSteamAch && activeSteamAch.totalCount > 0
  );

  const actionTargets = useMemo<TvActionTarget[]>(() => {
    const items: TvActionTarget[] = ['play', 'more', 'sessions'];
    if (hasProgressCard) items.push('achievements');
    return items;
  }, [hasProgressCard]);

  // Clamp action focus when active game changes (e.g. from game with achievements to one without)
  useEffect(() => {
    setActionFocusIndex((idx) => Math.min(idx, Math.max(0, actionTargets.length - 1)));
  }, [actionTargets.length]);

  useEffect(() => {
    setLogoOk(Boolean(activeGame?.logoUrl));
  }, [activeGame?.id, activeGame?.logoUrl]);

  // Zero-artifact double-buffered 4K hero backdrop:
  // Keeps at most 2 GPU layers ever (never stacks AnimatePresence 4K textures during fast scrolling)
  // and only crossfades once the target image is decoded in memory!
  const targetHeroUrl = activeGame?.heroUrl || activeGame?.coverUrl || null;
  useEffect(() => {
    if (!targetHeroUrl) {
      setHeroPrevUrl(null);
      setHeroCurrUrl(null);
      setHeroCurrReady(false);
      return;
    }
    if (targetHeroUrl === heroCurrUrl) return;

    let cancelled = false;
    const img = new Image();
    img.decoding = 'async';
    img.src = targetHeroUrl;

    const commit = () => {
      if (cancelled) return;
      setHeroPrevUrl((prev) => heroCurrUrl || prev);
      setHeroCurrReady(false);
      setHeroCurrUrl(targetHeroUrl);
      requestAnimationFrame(() => {
        if (!cancelled) setHeroCurrReady(true);
      });
    };

    if (img.complete && img.naturalWidth > 0) {
      commit();
    } else if (typeof img.decode === 'function') {
      img.decode().then(commit).catch(commit);
    } else {
      img.onload = commit;
      img.onerror = commit;
    }

    return () => {
      cancelled = true;
    };
  }, [targetHeroUrl]); // eslint-disable-line react-hooks/exhaustive-deps

  // Hydrate live HLTB, Backloggd & Steam achievements when Detail or Achievements overlay opens
  useEffect(() => {
    if ((activeOverlay !== 'detail' && activeOverlay !== 'achievements') || !activeGame) return;
    setOverlayAch(activeGame.steamAchievements);
    setOverlayBackloggd(activeGame.backloggd);
    setOverlayHltb(activeGame.hltb);

    let cancelled = false;
    const isMultiOnly = isNonSoloGame(activeGame);

    if (activeOverlay === 'detail') {
      if ((!isMultiOnly || !hideHltbOnMultiplayer) && !activeGame.hltb) {
        fetchLiveHltb({ title: activeGame.title, steamAppId: activeGame.steamAppId }).then((res) => {
          if (!cancelled && res) setOverlayHltb(res);
        });
      }
      if (!activeGame.backloggd) {
        fetchLiveBackloggd(activeGame.title).then((bg) => {
          if (!cancelled && bg) setOverlayBackloggd(bg);
        });
      }
    }
    if (
      activeGame.platform === 'steam' &&
      activeGame.steamAppId &&
      !(activeGame.steamAchievements?.items?.length)
    ) {
      fetchLiveSteamAchievements(activeGame.steamAppId, { steamId64, steamApiKey }).then((res) => {
        if (!cancelled && res.items.length > 0) {
          setOverlayAch({
            unlockedCount: res.personalSynced
              ? res.unlockedCount
              : (activeGame.steamAchievements?.unlockedCount ?? res.unlockedCount),
            totalCount: res.totalCount || res.items.length,
            items: res.items,
          });
        }
      });
    }

    return () => {
      cancelled = true;
    };
  }, [activeOverlay, activeGame, hideHltbOnMultiplayer, steamId64, steamApiKey]);

  // Exact mathematical PS5 carousel anchoring:
  // Every card before focusedIndex has tv-default width, so target scrollLeft is ALWAYS
  // focusedIndex * (defaultCardWidth + gap) — zero drift or left-edge clipping during card resize!
  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    const vw = window.innerWidth;
    const defaultW = vw >= 1536 ? 240 : vw >= 1280 ? 208 : 180;
    const gap = 24; // gap-6
    const targetLeft = focusedIndex * (defaultW + gap);
    track.scrollTo({
      left: Math.max(0, targetLeft),
      behavior: 'smooth',
    });

    // Prefetch adjacent Heroes & Logos so controller Left/Right switches backgrounds in 0ms!
    for (let offset = -2; offset <= 4; offset++) {
      const neighbor = filteredGames[focusedIndex + offset];
      if (neighbor) prefetchGameDetailMedia(neighbor);
    }
  }, [focusedIndex, filteredGames]);

  const handleAction = useCallback(
    (action: GamepadAction) => {
      if (inputSuspended) return;

      // 1. Inside the 10-foot Guide / Power menu
      if (activeOverlay === 'guide') {
        if (action === 'BACK' || action === 'TOGGLE_MODE') {
          komaSound.playBack();
          setConfirmShutdown(false);
          setActiveOverlay(null);
        } else if (action === 'UP') {
          setConfirmShutdown(false);
          setGuideFocusIndex((i) => {
            const next = Math.max(0, i - 1);
            if (next !== i) komaSound.playNavTick();
            return next;
          });
        } else if (action === 'DOWN') {
          setConfirmShutdown(false);
          setGuideFocusIndex((i) => {
            const next = Math.min(guideMenuItems.length - 1, i + 1);
            if (next !== i) komaSound.playNavTick();
            return next;
          });
        } else if (action === 'CONFIRM') {
          const item = guideMenuItems[guideFocusIndex];
          if (item) executeGuideAction(item.id);
        }
        return;
      }

      // 1B. Inside any other 10-foot overlay (detail / sessions / achievements)
      if (activeOverlay) {
        if (action === 'BACK' || (action === 'DETAILS' && activeOverlay === 'detail')) {
          komaSound.playBack();
          setActiveOverlay(null);
        } else if (action === 'UP') {
          overlayScrollRef.current?.scrollBy({ top: -180, behavior: 'smooth' });
        } else if (action === 'DOWN') {
          overlayScrollRef.current?.scrollBy({ top: 180, behavior: 'smooth' });
        } else if (action === 'CONFIRM' && activeOverlay === 'detail' && activeGame) {
          komaSound.playLaunch();
          if (activeGame.installed) onLaunchGame(activeGame);
          else onInstallGame(activeGame);
        } else if (action === 'FILTER' && activeOverlay === 'detail' && activeGame) {
          komaSound.playConfirm();
          onToggleFavorite(activeGame.id);
        } else if (action === 'TOGGLE_MODE') {
          komaSound.playConfirm();
          setConfirmShutdown(false);
          setGuideFocusIndex(0);
          setActiveOverlay('guide');
        }
        return;
      }

      // Global shoulder tab switchers & Y details work from any zone
      if (action === 'TAB_PREV') {
        komaSound.playTabSwitch();
        setActiveTab((cur) => {
          const idx = TV_TAB_IDS.indexOf(cur);
          return TV_TAB_IDS[(idx - 1 + TV_TAB_IDS.length) % TV_TAB_IDS.length];
        });
        return;
      }
      if (action === 'TAB_NEXT' || action === 'FILTER') {
        komaSound.playTabSwitch();
        setActiveTab((cur) => {
          const idx = TV_TAB_IDS.indexOf(cur);
          return TV_TAB_IDS[(idx + 1) % TV_TAB_IDS.length];
        });
        return;
      }
      if (action === 'DETAILS' && activeGame) {
        komaSound.playConfirm();
        setActiveOverlay('detail');
        return;
      }
      if (action === 'TOGGLE_MODE') {
        komaSound.playConfirm();
        setConfirmShutdown(false);
        setGuideFocusIndex(0);
        setActiveOverlay('guide');
        return;
      }

      // 2. HEADER ZONE (Windowed Mode Pill + Profile/Settings Avatar — tabs are switched via LB/RB)
      if (focusZone === 'header') {
        if (action === 'LEFT') {
          setHeaderFocusIndex((i) => {
            const next = Math.max(0, i - 1);
            if (next !== i) komaSound.playNavTick();
            return next;
          });
        } else if (action === 'RIGHT') {
          setHeaderFocusIndex((i) => {
            const next = Math.min(headerItemsCount - 1, i + 1);
            if (next !== i) komaSound.playNavTick();
            return next;
          });
        } else if (action === 'DOWN' || action === 'BACK') {
          komaSound.playNavTick();
          setFocusZone('carousel');
        } else if (action === 'CONFIRM') {
          if (headerFocusIndex === 0) {
            komaSound.playBack();
            onExitTvMode();
          } else {
            komaSound.playConfirm();
            onOpenSettings();
          }
        }
        return;
      }

      // 3. ACTIONS ZONE (Play/Install -> More -> Sessions -> Achievements)
      if (focusZone === 'actions') {
        if (action === 'LEFT') {
          setActionFocusIndex((i) => {
            const next = Math.max(0, i - 1);
            if (next !== i) komaSound.playNavTick();
            return next;
          });
        } else if (action === 'RIGHT') {
          setActionFocusIndex((i) => {
            const next = Math.min(actionTargets.length - 1, i + 1);
            if (next !== i) komaSound.playNavTick();
            return next;
          });
        } else if (action === 'UP' || action === 'BACK') {
          komaSound.playNavTick();
          setFocusZone('carousel');
        } else if (action === 'CONFIRM' && activeGame) {
          const target = actionTargets[actionFocusIndex] ?? 'play';
          if (target === 'play') {
            if (activeGame.installed) {
              komaSound.playLaunch();
              onLaunchGame(activeGame);
            } else {
              komaSound.playConfirm();
              onInstallGame(activeGame);
            }
          } else if (target === 'more') {
            komaSound.playConfirm();
            setActiveOverlay('detail');
          } else if (target === 'sessions') {
            komaSound.playConfirm();
            setActiveOverlay('sessions');
          } else if (target === 'achievements') {
            komaSound.playConfirm();
            setActiveOverlay('achievements');
          }
        }
        return;
      }

      // 4. CAROUSEL ZONE (Default — Back button intentionally stays in Console Mode!)
      if (action === 'LEFT') {
        setFocusedIndex((i) => {
          const next = Math.max(0, i - 1);
          if (next !== i) komaSound.playNavTick();
          return next;
        });
      } else if (action === 'RIGHT') {
        setFocusedIndex((i) => {
          const next = Math.min(filteredGames.length - 1, i + 1);
          if (next !== i) komaSound.playNavTick();
          return next;
        });
      } else if (action === 'UP') {
        komaSound.playNavTick();
        setHeaderFocusIndex(0);
        setFocusZone('header');
      } else if (action === 'DOWN' || action === 'CONFIRM') {
        komaSound.playNavTick();
        setActionFocusIndex(0);
        setFocusZone('actions');
      }
    },
    [
      inputSuspended,
      activeOverlay,
      guideMenuItems,
      guideFocusIndex,
      executeGuideAction,
      focusZone,
      headerFocusIndex,
      headerItemsCount,
      actionFocusIndex,
      actionTargets,
      filteredGames.length,
      activeGame,
      onLaunchGame,
      onInstallGame,
      onToggleFavorite,
      onExitTvMode,
      onOpenSettings,
    ]
  );

  const gamepad = useGamepad(handleAction, !inputSuspended);

  // Full keyboard navigation mirror for couch / desktop testing
  useEffect(() => {
    if (inputSuspended) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleAction('LEFT');
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleAction('RIGHT');
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        handleAction('UP');
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        handleAction('DOWN');
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handleAction('CONFIRM');
      } else if (e.key === 'Escape') {
        e.preventDefault();
        if (activeOverlay) {
          handleAction('BACK');
        } else if (focusZone !== 'carousel') {
          handleAction('BACK');
        } else {
          handleAction('TOGGLE_MODE');
        }
      } else if (e.key === 'q' || e.key === 'Q') {
        handleAction('TAB_PREV');
      } else if (e.key === 'e' || e.key === 'E') {
        handleAction('TAB_NEXT');
      } else if (e.key === 'y' || e.key === 'Y') {
        handleAction('DETAILS');
      } else if (e.key === 'x' || e.key === 'X') {
        handleAction('FILTER');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleAction, inputSuspended]);

  if (!activeGame) return null;

  const activeSession = activeSessionsById[activeGame.id];
  const isRunning = Boolean(activeSession);
  const liveElapsedSeconds = activeSession?.elapsedSeconds ?? 0;
  const livePending = activeSession?.pendingLaunch ?? false;
  const steamAch = activeSteamAch;

  const focusedActionTarget: TvActionTarget | null =
    focusZone === 'actions' ? (actionTargets[actionFocusIndex] ?? 'play') : null;
  const topRightFocusedTarget: 'mode' | 'profile' | null =
    focusZone === 'header'
      ? headerFocusIndex === 0
        ? 'mode'
        : 'profile'
      : null;

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-[#07080B] select-none">
      {/* Double-Buffered 4K Hero Backdrop — max 2 GPU layers, decoded before reveal, ZERO black tile artifacts */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden bg-[#07080B]">
        {heroPrevUrl && (
          <img
            src={heroPrevUrl}
            alt=""
            decoding="async"
            className="absolute inset-0 h-full w-full object-cover object-center"
          />
        )}
        {heroCurrUrl && (
          <img
            key={heroCurrUrl}
            src={heroCurrUrl}
            alt=""
            decoding="async"
            className={`absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-220 ease-out ${
              heroCurrReady ? 'opacity-100' : 'opacity-0'
            }`}
          />
        )}
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(7,8,11,0.7) 0%, rgba(7,8,11,0.22) 32%, rgba(7,8,11,0.82) 78%, rgba(7,8,11,0.97) 100%)',
          }}
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(90deg, rgba(7,8,11,0.75) 0%, rgba(7,8,11,0.18) 55%, rgba(7,8,11,0.35) 100%)',
          }}
        />
      </div>

      {/* 1. TOP 10-FOOT TYPOGRAPHIC NAV BAR — tabs switched via LB/RB, fixed height so zero layout jump */}
      <header className="relative z-20 flex h-[96px] shrink-0 items-center justify-between px-12 pt-8 xl:h-[112px] xl:px-16 xl:pt-10">
        <nav className="flex items-center gap-10 xl:gap-14">
          {tvTabs.map((tab) => {
            const active = tab.id === activeTab;
            return (
              <span
                key={tab.id}
                onClick={() => {
                  komaSound.playTabSwitch();
                  setActiveTab(tab.id);
                  setFocusZone('carousel');
                }}
                className={`flex h-[52px] cursor-pointer items-center transition-colors duration-200 xl:h-[60px] ${
                  active
                    ? 'text-[32px] font-semibold text-white/95 xl:text-[38px]'
                    : 'text-[26px] font-normal text-white/35 hover:text-white/70 xl:text-[32px]'
                }`}
              >
                {tab.label}
              </span>
            );
          })}
        </nav>

        <TopRightCluster
          mode="tv"
          t={t}
          gamepadConnected={gamepad.connected}
          gamepadBattery={gamepad.battery}
          avatarUrl={avatarUrl}
          avatarPosition={avatarPosition}
          displayName={displayName}
          clock24h={clock24h}
          focusedTarget={topRightFocusedTarget}
          onToggleMode={onExitTvMode}
          onOpenSettings={onOpenSettings}
        />
      </header>

      {/* 2. PS5-STYLE TOP 2:3 HORIZONTAL CAROUSEL — generous breathing room below top nav bar, rock-solid Y position */}
      <div className="relative z-10 shrink-0">
        <div
          ref={trackRef}
          className="-mt-[68px] -mb-12 flex items-start gap-6 overflow-x-auto pt-[124px] pb-20 pl-12 pr-[65vw] [scrollbar-width:none] xl:-mt-[72px] xl:pt-[144px] xl:pl-16 [&::-webkit-scrollbar]:hidden"
        >
          {filteredGames.map((game, idx) => {
            const isFocused = idx === focusedIndex;
            const cardActive = isFocused && focusZone === 'carousel';
            return (
              <div key={game.id} className="relative shrink-0">
                <GameCoverCard
                  game={game}
                  focused={cardActive}
                  size={isFocused ? 'tv-focused' : 'tv-default'}
                  onClick={() => {
                    if (idx !== focusedIndex) komaSound.playNavTick();
                    setFocusedIndex(idx);
                    setFocusZone('carousel');
                  }}
                />
                {isFocused && (
                  <div
                    className={`pointer-events-none absolute bottom-[14px] left-[calc(100%+24px)] z-20 whitespace-nowrap text-[30px] leading-tight font-normal tracking-tight drop-shadow-[0_4px_18px_rgba(0,0,0,0.85)] transition-opacity duration-200 xl:bottom-[18px] xl:text-[38px] ${
                      focusZone === 'carousel' ? 'text-white/95 opacity-100' : 'text-white/65 opacity-80'
                    }`}
                  >
                    {activeGame.title}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 3. LOWER HERO IDENTITY + LARGE 10-FOOT ACTION PILLS + CLICKABLE RIGHT STATS */}
      <div className="relative z-10 mt-auto flex flex-col gap-6 px-12 pb-6 xl:px-16 xl:pb-8">
        <motion.div
          key={`tv-lower-${activeGame.id}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          className="flex flex-wrap items-end justify-between gap-8"
        >
            <div className="flex flex-col gap-7 xl:gap-8">
              <div className="flex h-[128px] items-end xl:h-[152px] 2xl:h-[176px]">
                {logoOk && activeGame.logoUrl ? (
                  <img
                    src={activeGame.logoUrl}
                    alt={activeGame.title}
                    onError={() => setLogoOk(false)}
                    className="max-h-full w-auto max-w-[580px] object-contain object-left drop-shadow-[0_12px_32px_rgba(0,0,0,0.75)] xl:max-w-[680px] 2xl:max-w-[780px]"
                  />
                ) : (
                  <h1 className="text-5xl font-extrabold tracking-tight text-white xl:text-6xl 2xl:text-7xl">
                    {activeGame.title}
                  </h1>
                )}
              </div>

              <div className="flex items-center gap-4 xl:gap-5">
                {activeGame.installed ? (
                  <button
                    type="button"
                    onMouseEnter={() => {
                      setFocusZone('actions');
                      setActionFocusIndex(0);
                    }}
                    onClick={() => {
                      komaSound.playLaunch();
                      onLaunchGame(activeGame);
                    }}
                    className={`flex h-[82px] min-w-[330px] cursor-pointer items-center justify-center rounded-full px-14 text-[30px] font-semibold backdrop-blur-2xl transition-colors duration-150 xl:h-[96px] xl:min-w-[400px] xl:text-[36px] ${
                      isRunning
                        ? focusedActionTarget === 'play'
                          ? 'bg-white text-[#07080B]'
                          : 'bg-[#4ADE80] text-[#07080B] hover:bg-white'
                        : focusedActionTarget === 'play'
                          ? 'bg-white text-[#07080B]'
                          : 'bg-white/[0.07] text-white/95 hover:bg-white hover:text-[#07080B]'
                    }`}
                  >
                    {isRunning
                      ? livePending
                        ? t.launchingGame
                        : `${t.inGame} • ${formatLiveElapsed(liveElapsedSeconds)}`
                      : t.play}
                  </button>
                ) : (
                  <button
                    type="button"
                    onMouseEnter={() => {
                      setFocusZone('actions');
                      setActionFocusIndex(0);
                    }}
                    onClick={() => {
                      komaSound.playConfirm();
                      onInstallGame(activeGame);
                    }}
                    className={`flex h-[82px] min-w-[330px] cursor-pointer items-center justify-center gap-4 rounded-full px-14 text-[30px] font-semibold backdrop-blur-2xl transition-colors duration-150 xl:h-[96px] xl:min-w-[400px] xl:text-[36px] ${
                      focusedActionTarget === 'play'
                        ? 'bg-white text-[#07080B]'
                        : 'bg-white/[0.07] text-white/95 hover:bg-white hover:text-[#07080B]'
                    }`}
                  >
                    <DownloadIcon size={28} />
                    <span>{t.install}</span>
                  </button>
                )}

                <button
                  type="button"
                  onMouseEnter={() => {
                    setFocusZone('actions');
                    setActionFocusIndex(1);
                  }}
                  onClick={() => {
                    komaSound.playConfirm();
                    setActiveOverlay('detail');
                  }}
                  title={t.promptDetails}
                  className={`flex h-[82px] w-[82px] cursor-pointer items-center justify-center rounded-full backdrop-blur-2xl transition-colors duration-150 xl:h-[96px] xl:w-[96px] ${
                    focusedActionTarget === 'more'
                      ? 'bg-white text-[#07080B]'
                      : 'bg-white/[0.07] text-white/95 hover:bg-white hover:text-[#07080B]'
                  }`}
                >
                  <MoreIcon size={28} />
                </button>
              </div>
            </div>

            <div className="flex items-center gap-5 xl:gap-6">
              <button
                type="button"
                onMouseEnter={() => {
                  setFocusZone('actions');
                  setActionFocusIndex(2);
                }}
                onClick={() => {
                  komaSound.playConfirm();
                  setActiveOverlay('sessions');
                }}
                className={`flex h-[74px] cursor-pointer items-center gap-4 rounded-[20px] px-7 text-[21px] backdrop-blur-2xl transition-colors duration-150 xl:h-[84px] xl:px-8 xl:text-[24px] ${
                  focusedActionTarget === 'sessions'
                    ? 'bg-white text-[#07080B]'
                    : 'bg-white/[0.05] text-white/95 hover:bg-white hover:text-[#07080B]'
                }`}
              >
                <ClockFilledIcon size={26} />
                <span className={focusedActionTarget === 'sessions' ? 'font-semibold text-[#07080B]/70' : 'font-medium opacity-72'}>
                  {t.played}
                </span>
                <span className="font-bold tracking-[-0.03em]">
                  {formatHours(activeGame.playtimeHours)}
                </span>
              </button>

              {hasProgressCard && steamAch && (
                <button
                  type="button"
                  onMouseEnter={() => {
                    setFocusZone('actions');
                    setActionFocusIndex(3);
                  }}
                  onClick={() => {
                    komaSound.playConfirm();
                    setActiveOverlay('achievements');
                  }}
                  className={`flex h-[74px] cursor-pointer items-center gap-4 rounded-[20px] px-7 text-[21px] backdrop-blur-2xl transition-colors duration-150 xl:h-[84px] xl:px-8 xl:text-[24px] ${
                    focusedActionTarget === 'achievements'
                      ? 'bg-white text-[#07080B]'
                      : 'bg-white/[0.05] text-white/95 hover:bg-white hover:text-[#07080B]'
                  }`}
                >
                  <AchievementIcon size={25} />
                  <span className={focusedActionTarget === 'achievements' ? 'font-semibold text-[#07080B]/70' : 'font-medium opacity-72'}>
                    {t.progression}
                  </span>
                  <span className="font-bold tracking-[-0.03em]">
                    {`${steamAch.unlockedCount}/${steamAch.totalCount}`}
                  </span>
                </button>
              )}
            </div>
          </motion.div>
      </div>

      {/* 4. BOTTOM GAMEPAD PROMPTS BAR */}
      <footer className="relative z-10 flex h-[70px] shrink-0 items-center justify-between px-12 pb-2 xl:h-[78px] xl:px-16">
        <div className="flex items-center gap-9 text-[16px] font-semibold text-white/90 xl:gap-11 xl:text-[18px]">
          <div className="flex items-center gap-3">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#DFF7EE] text-sm font-bold text-[#07080B]">
              A
            </span>
            <span>
              {focusZone === 'carousel'
                ? isFr
                  ? 'Sélectionner'
                  : 'Select'
                : focusZone === 'actions' && focusedActionTarget === 'play'
                  ? activeGame.installed
                    ? t.promptLaunch
                    : t.promptInstall
                  : isFr
                    ? 'Ouvrir'
                    : 'Open'}
            </span>
          </div>
          {focusZone !== 'carousel' && (
            <div className="flex items-center gap-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#222632] text-sm font-bold text-white/95">
                B
              </span>
              <span>{isFr ? 'Retour aux jeux' : 'Back to games'}</span>
            </div>
          )}
          <div className="flex items-center gap-3">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#222632] text-sm font-bold text-white/95">
              Y
            </span>
            <span>{t.promptDetails}</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="flex h-8 items-center justify-center rounded-full bg-[#222632] px-3 text-sm font-bold text-white/95">
              LB/RB
            </span>
            <span>{t.promptSwitchView}</span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            komaSound.playConfirm();
            setConfirmShutdown(false);
            setGuideFocusIndex(0);
            setActiveOverlay('guide');
          }}
          className="flex cursor-pointer items-center gap-3 text-[16px] font-semibold text-white/90 transition hover:text-white xl:text-[18px]"
        >
          <span className="rounded-full bg-[#222632] px-3.5 py-1 text-xs font-bold tracking-wider text-[#DFF7EE]">
            GUIDE / ESC
          </span>
          <span>{isFr ? 'Menu alimentation' : 'Power menu'}</span>
        </button>
      </footer>

      {/* 5. AUTONOMOUS 10-FOOT OVERLAYS (Detail / Recent Sessions / Achievements) */}
      <AnimatePresence>
        {activeOverlay === 'detail' && (() => {
          const effAch = activeGame.platform === 'steam' ? (overlayAch ?? steamAch) : undefined;
          const effBg = overlayBackloggd ?? activeGame.backloggd;
          const effHltb =
            isNonSoloGame(activeGame) && hideHltbOnMultiplayer
              ? undefined
              : (overlayHltb ?? activeGame.hltb);
          const hasSteamAch = Boolean(effAch && effAch.totalCount > 0);
          const achPct =
            effAch && effAch.totalCount > 0
              ? Math.round((effAch.unlockedCount / effAch.totalCount) * 100)
              : 0;
          const isPerfect100 = Boolean(
            effAch && effAch.totalCount > 0 && effAch.unlockedCount >= effAch.totalCount
          );
          const hltbAvg = effHltb?.averageHours ?? 0;
          const hltb100 = effHltb?.completionistHours ?? 0;
          const avgPct =
            hltbAvg > 0 ? Math.min(100, Math.round((activeGame.playtimeHours / hltbAvg) * 100)) : 0;
          const compPct =
            hltb100 > 0 ? Math.min(100, Math.round((activeGame.playtimeHours / hltb100) * 100)) : 0;

          return (
            <motion.div
              key="tv-detail-overlay"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
              onClick={() => {
                komaSound.playBack();
                setActiveOverlay(null);
              }}
              className="fixed inset-0 z-40 flex items-end justify-center bg-[#07080B]/78 p-10 backdrop-blur-xl xl:p-14"
            >
              <motion.div
                ref={overlayScrollRef}
                initial={{ opacity: 0, y: 28, scale: 0.985 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 18, scale: 0.985 }}
                transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
                onClick={(e) => e.stopPropagation()}
                className="flex max-h-[88vh] w-full max-w-[1440px] flex-col gap-7 overflow-y-auto rounded-[32px] bg-[#101218]/94 p-9 shadow-[0_36px_100px_rgba(0,0,0,0.9)] backdrop-blur-3xl xl:p-11"
              >
                {/* Top Header */}
                <div className="flex flex-wrap items-center justify-between gap-6">
                  <div className="flex items-center gap-6">
                    {activeGame.coverUrl && (
                      <img
                        src={activeGame.coverUrl}
                        alt=""
                        className="h-[118px] w-[78px] shrink-0 rounded-[14px] object-cover shadow-2xl"
                      />
                    )}
                    <div>
                      <div className="mb-1.5 flex items-center gap-3">
                        <span className="rounded-full bg-white/[0.07] px-3.5 py-1 text-xs font-bold tracking-[0.12em] text-white/70">
                          {activeGame.platform}
                        </span>
                        {activeGame.installed && (
                          <span className="rounded-full bg-[#4ADE80]/12 px-3 py-1 text-xs font-semibold text-[#4ADE80]">
                            {t.filterInstalled}
                          </span>
                        )}
                      </div>
                      <h2 className="text-4xl font-extrabold tracking-tight text-white/95 xl:text-5xl">
                        {activeGame.title}
                      </h2>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3.5">
                    {activeGame.installed ? (
                      <button
                        type="button"
                        onClick={() => {
                          komaSound.playLaunch();
                          onLaunchGame(activeGame);
                        }}
                        className="koma-ps5-pill-primary flex h-[56px] cursor-pointer items-center gap-2.5 rounded-full bg-white/95 px-9 text-lg font-bold text-[#07080B] hover:bg-white"
                      >
                        <PlayIcon size={18} />
                        <span>{isRunning ? t.inGame : t.play}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          komaSound.playConfirm();
                          onInstallGame(activeGame);
                        }}
                        className="koma-ps5-btn flex h-[56px] cursor-pointer items-center gap-2.5 rounded-full bg-white/[0.08] px-8 text-lg font-semibold text-white hover:bg-white/[0.16]"
                      >
                        <DownloadIcon size={18} />
                        <span>{t.install}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        komaSound.playConfirm();
                        onToggleFavorite(activeGame.id);
                      }}
                      className={`koma-ps5-btn flex h-[56px] w-[56px] cursor-pointer items-center justify-center rounded-full bg-white/[0.07] hover:bg-white/[0.15] ${
                        activeGame.isFavorite ? 'text-koma-accent' : 'text-white/90'
                      }`}
                    >
                      <StarIcon size={22} filled={Boolean(activeGame.isFavorite)} />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        komaSound.playConfirm();
                        setActiveOverlay(null);
                        onOpenDesktopDetail(activeGame);
                      }}
                      className="koma-ps5-btn flex h-[56px] cursor-pointer items-center rounded-full bg-white/[0.07] px-6 text-sm font-semibold text-white/85 hover:bg-white/[0.15] hover:text-white"
                    >
                      {t.tvOpenDesktop}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        komaSound.playBack();
                        setActiveOverlay(null);
                      }}
                      title={t.tvCloseOverlay}
                      className="koma-ps5-btn flex h-[56px] w-[56px] cursor-pointer items-center justify-center rounded-full bg-white/[0.07] text-white/80 hover:bg-white/[0.15] hover:text-white"
                    >
                      <WinCloseIcon />
                    </button>
                  </div>
                </div>

                {/* 10-Foot Bento Grid */}
                <div className={`grid gap-5 ${hasSteamAch ? 'grid-cols-3' : 'grid-cols-2'}`}>
                  {/* Col 1: Playtime + HLTB */}
                  <div className="flex flex-col justify-between gap-5 rounded-[24px] bg-white/[0.04] p-7">
                    <div>
                      <div className="text-xs font-semibold tracking-[0.14em] text-white/45">
                        {t.played}
                      </div>
                      <div className="mt-2 text-5xl font-bold tracking-tight text-white/95">
                        {formatHours(activeGame.playtimeHours)}
                      </div>
                      {activeGame.avgSessionMinutes > 0 && (
                        <div className="mt-1 text-sm text-white/50">
                          {t.avgSession} : {formatDurationMinutes(activeGame.avgSessionMinutes)}
                        </div>
                      )}
                    </div>

                    {effHltb ? (
                      <div className="space-y-4">
                        <div>
                          <div className="mb-1.5 flex items-center justify-between text-sm">
                            <span className="font-semibold text-white/75">{t.hltbMainExtras}</span>
                            <span className="font-bold text-white/95">
                              {hltbAvg} h · {avgPct}%
                            </span>
                          </div>
                          <div className="h-[6px] overflow-hidden rounded-full bg-white/[0.09]">
                            <div
                              className="h-full rounded-full bg-white/95"
                              style={{ width: `${avgPct}%` }}
                            />
                          </div>
                        </div>
                        <div>
                          <div className="mb-1.5 flex items-center justify-between text-sm">
                            <span className="font-semibold text-koma-accent">100%</span>
                            <span className="font-bold text-white/95">
                              {hltb100} h · {compPct}%
                            </span>
                          </div>
                          <div className="h-[6px] overflow-hidden rounded-full bg-white/[0.09]">
                            <div
                              className="h-full rounded-full"
                              style={{ width: `${compPct}%`, background: 'var(--koma-gradient)' }}
                            />
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-[14px] bg-white/[0.03] px-4 py-3 text-sm text-white/45">
                        {isNonSoloGame(activeGame) ? t.multiplayer : 'HowLongToBeat —'}
                      </div>
                    )}
                  </div>

                  {/* Col 2: Backloggd + Recent Sessions */}
                  <div className="flex flex-col justify-between gap-5 rounded-[24px] bg-white/[0.04] p-7">
                    <div>
                      <div className="mb-2 text-xs font-semibold tracking-[0.14em] text-white/45">
                        {t.backloggdRating}
                      </div>
                      {effBg ? (
                        <div className="flex items-end justify-between gap-4">
                          <div>
                            <div className="text-4xl font-bold text-white/95">
                              {effBg.rating.toFixed(1)}
                              <span className="ml-1 text-lg font-medium text-white/40">/5</span>
                            </div>
                            <div className="mt-0.5 text-xs text-white/45">
                              {effBg.ratingsCountLabel}
                            </div>
                          </div>
                          <div className="flex h-[54px] flex-1 items-end gap-1">
                            {effBg.distribution.map((v, i) => (
                              <div
                                key={i}
                                className={`flex-1 rounded-[3px] ${
                                  i >= 8 ? 'bg-koma-accent' : 'bg-white/22'
                                }`}
                                style={{ height: `${Math.max(12, v)}%` }}
                              />
                            ))}
                          </div>
                        </div>
                      ) : (
                        <div className="text-sm text-white/40">—</div>
                      )}
                    </div>

                    <div className="space-y-2">
                      <div className="text-xs font-semibold tracking-[0.14em] text-white/45">
                        {t.activitySessions}
                      </div>
                      {activeGame.sessions.length > 0 ? (
                        activeGame.sessions.slice(0, 3).map((s) => (
                          <div
                            key={s.id}
                            className="flex items-center justify-between rounded-[12px] bg-white/[0.035] px-4 py-2.5 text-sm"
                          >
                            <span className="text-white/65">
                              {s.dateLabel} • {s.timeRange}
                            </span>
                            <span className="font-semibold text-white/95">
                              {formatDurationMinutes(s.durationMinutes)}
                            </span>
                          </div>
                        ))
                      ) : (
                        <div className="rounded-[12px] bg-white/[0.03] px-4 py-4 text-sm text-white/40">
                          {t.noSessionsYet}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Col 3: Steam Achievements (ONLY for Steam games with achievements) */}
                  {hasSteamAch && effAch && (
                    <div
                      style={
                        isPerfect100
                          ? {
                              background:
                                'linear-gradient(155deg, rgba(var(--koma-accent-rgb), 0.11) 0%, rgba(var(--koma-gold-deep-rgb), 0.045) 48%, rgba(255, 255, 255, 0.032) 100%)',
                            }
                          : undefined
                      }
                      className={`flex flex-col justify-between gap-4 rounded-[24px] p-7 ${
                        isPerfect100 ? '' : 'bg-white/[0.04]'
                      }`}
                    >
                      <div>
                        <div className="mb-2 flex items-center justify-between text-sm font-semibold">
                          <span className={isPerfect100 ? 'text-koma-gold' : 'text-white/75'}>
                            {t.achievements} ({effAch.unlockedCount}/{effAch.totalCount})
                          </span>
                          <span className={isPerfect100 ? 'text-koma-gold' : 'text-koma-accent'}>
                            {achPct}%
                          </span>
                        </div>
                        <div className="mb-4 h-[6px] overflow-hidden rounded-full bg-white/[0.09]">
                          <div
                            className="h-full rounded-full"
                            style={{ width: `${achPct}%`, background: 'var(--koma-gradient)' }}
                          />
                        </div>

                        <div className="space-y-2">
                          {effAch.items.slice(0, 4).map((ach) => (
                            <div
                              key={ach.id}
                              className={`flex items-center gap-3 rounded-[14px] bg-[#07080B]/55 px-3 py-2 ${
                                ach.unlocked ? 'opacity-100' : 'opacity-45'
                              }`}
                            >
                              <img
                                src={ach.unlocked ? ach.iconUrl : (ach.lockedIconUrl || ach.iconUrl)}
                                alt=""
                                className="h-9 w-9 shrink-0 rounded-[8px] object-cover"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="truncate text-sm font-semibold text-white/95">
                                  {ach.name}
                                </div>
                                <div className="truncate text-xs text-white/45">
                                  {ach.unlocked ? (ach.unlockedAt ?? t.steamAchievement) : t.lockedAchievement}
                                </div>
                              </div>
                              <span className="shrink-0 text-xs font-semibold text-koma-accent">
                                {ach.globalRarityPercent}%
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Couch Prompt Footer */}
                <div className="flex items-center justify-between pt-1 text-sm font-semibold text-white/65">
                  <div className="flex items-center gap-7">
                    <span className="flex items-center gap-2">
                      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#DFF7EE] text-xs font-bold text-[#07080B]">
                        A
                      </span>
                      {activeGame.installed ? t.promptLaunch : t.promptInstall}
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/[0.1] text-xs font-bold text-white">
                        X
                      </span>
                      {activeGame.isFavorite ? t.removeFav : t.addFav}
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/[0.1] text-xs font-bold text-white">
                        B
                      </span>
                      {t.tvCloseOverlay}
                    </span>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          );
        })()}

        {/* 5B. 10-FOOT RECENT SESSIONS OVERLAY (from "Joué X h" card) */}
        {activeOverlay === 'sessions' && (
          <motion.div
            key="tv-sessions-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            onClick={() => {
              komaSound.playBack();
              setActiveOverlay(null);
            }}
            className="fixed inset-0 z-40 flex items-center justify-center bg-[#07080B]/80 p-10 backdrop-blur-xl xl:p-14"
          >
            <motion.div
              ref={overlayScrollRef}
              initial={{ opacity: 0, y: 24, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.985 }}
              transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="flex max-h-[82vh] w-full max-w-[920px] flex-col gap-6 overflow-y-auto rounded-[32px] bg-[#101218]/95 p-9 shadow-[0_36px_100px_rgba(0,0,0,0.9)] backdrop-blur-3xl xl:p-11"
            >
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div className="flex h-14 w-14 items-center justify-center rounded-full bg-white/[0.07] text-white/95">
                    <ClockFilledIcon size={26} />
                  </div>
                  <div>
                    <h2 className="text-3xl font-extrabold tracking-tight text-white/95 xl:text-4xl">
                      {isFr ? 'Dernières sessions' : 'Recent sessions'}
                    </h2>
                    <div className="mt-1 text-base text-white/55">{activeGame.title}</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    komaSound.playBack();
                    setActiveOverlay(null);
                  }}
                  title={t.tvCloseOverlay}
                  className="flex h-12 w-12 cursor-pointer items-center justify-center rounded-full bg-white/[0.07] text-white/80 transition hover:bg-white hover:text-[#07080B]"
                >
                  <WinCloseIcon />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-4">
                <div className="rounded-[20px] bg-white/[0.04] p-5">
                  <div className="text-xs font-semibold text-white/45">
                    {isFr ? 'Temps total' : 'Total time'}
                  </div>
                  <div className="mt-1.5 text-3xl font-bold text-white/95">
                    {formatHours(activeGame.playtimeHours)}
                  </div>
                </div>
                <div className="rounded-[20px] bg-white/[0.04] p-5">
                  <div className="text-xs font-semibold text-white/45">{t.avgSession}</div>
                  <div className="mt-1.5 text-3xl font-bold text-white/95">
                    {activeGame.avgSessionMinutes > 0
                      ? formatDurationMinutes(activeGame.avgSessionMinutes)
                      : '—'}
                  </div>
                </div>
                <div className="rounded-[20px] bg-white/[0.04] p-5">
                  <div className="text-xs font-semibold text-white/45">
                    {isFr ? 'Sessions enregistrées' : 'Recorded sessions'}
                  </div>
                  <div className="mt-1.5 text-3xl font-bold text-white/95">
                    {activeGame.sessions.length}
                  </div>
                </div>
              </div>

              <div className="space-y-2.5">
                {activeGame.sessions.length > 0 ? (
                  activeGame.sessions.map((s) => (
                    <div
                      key={s.id}
                      className="flex items-center justify-between rounded-[16px] bg-white/[0.045] px-5 py-4 text-base"
                    >
                      <span className="font-medium text-white/80">
                        {s.dateLabel} • {s.timeRange}
                      </span>
                      <span className="font-bold text-white/95">
                        {formatDurationMinutes(s.durationMinutes)}
                      </span>
                    </div>
                  ))
                ) : (
                  <div className="rounded-[18px] bg-white/[0.035] px-6 py-10 text-center text-base text-white/45">
                    {t.noSessionsYet}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-6 pt-1 text-sm font-semibold text-white/60">
                <span className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/[0.1] text-xs font-bold text-white">
                    B
                  </span>
                  {t.tvCloseOverlay}
                </span>
              </div>
            </motion.div>
          </motion.div>
        )}

        {/* 5C. 10-FOOT ACHIEVEMENTS OVERLAY (from "Progression X/Y" card) */}
        {activeOverlay === 'achievements' && (() => {
          const effAch = overlayAch ?? steamAch;
          const pct =
            effAch && effAch.totalCount > 0
              ? Math.round((effAch.unlockedCount / effAch.totalCount) * 100)
              : 0;
          const is100 = Boolean(
            effAch && effAch.totalCount > 0 && effAch.unlockedCount >= effAch.totalCount
          );

          return (
            <motion.div
              key="tv-achievements-overlay"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              onClick={() => {
                komaSound.playBack();
                setActiveOverlay(null);
              }}
              className="fixed inset-0 z-40 flex items-center justify-center bg-[#07080B]/80 p-10 backdrop-blur-xl xl:p-14"
            >
              <motion.div
                ref={overlayScrollRef}
                initial={{ opacity: 0, y: 24, scale: 0.985 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 16, scale: 0.985 }}
                transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                onClick={(e) => e.stopPropagation()}
                className="flex max-h-[84vh] w-full max-w-[1080px] flex-col gap-6 overflow-y-auto rounded-[32px] bg-[#101218]/95 p-9 shadow-[0_36px_100px_rgba(0,0,0,0.9)] backdrop-blur-3xl xl:p-11"
              >
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <div className="flex h-14 w-14 items-center justify-center rounded-full bg-white/[0.07] text-white/95">
                      <AchievementIcon size={26} />
                    </div>
                    <div>
                      <h2 className="text-3xl font-extrabold tracking-tight text-white/95 xl:text-4xl">
                        {t.achievements}
                      </h2>
                      <div className="mt-1 text-base text-white/55">{activeGame.title}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      komaSound.playBack();
                      setActiveOverlay(null);
                    }}
                    title={t.tvCloseOverlay}
                    className="flex h-12 w-12 cursor-pointer items-center justify-center rounded-full bg-white/[0.07] text-white/80 transition hover:bg-white hover:text-[#07080B]"
                  >
                    <WinCloseIcon />
                  </button>
                </div>

                {effAch && (
                  <div className="rounded-[22px] bg-white/[0.04] p-6">
                    <div className="mb-3 flex items-center justify-between text-base font-semibold">
                      <span className={is100 ? 'text-koma-gold' : 'text-white/80'}>
                        {effAch.unlockedCount} / {effAch.totalCount} {isFr ? 'débloqués' : 'unlocked'}
                      </span>
                      <span className={is100 ? 'text-koma-gold' : 'text-koma-accent'}>
                        {pct}%
                      </span>
                    </div>
                    <div className="h-[8px] overflow-hidden rounded-full bg-white/[0.09]">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${pct}%`, background: 'var(--koma-gradient)' }}
                      />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {effAch && effAch.items.length > 0 ? (
                    effAch.items.map((ach) => (
                      <div
                        key={ach.id}
                        className={`flex items-center gap-4 rounded-[18px] bg-white/[0.04] p-4 ${
                          ach.unlocked ? 'opacity-100' : 'opacity-45'
                        }`}
                      >
                        <img
                          src={ach.unlocked ? ach.iconUrl : (ach.lockedIconUrl || ach.iconUrl)}
                          alt=""
                          className="h-12 w-12 shrink-0 rounded-[10px] object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-base font-semibold text-white/95">
                            {ach.name}
                          </div>
                          <div className="truncate text-xs text-white/50">
                            {ach.description ||
                              (ach.unlocked ? (ach.unlockedAt ?? t.steamAchievement) : t.lockedAchievement)}
                          </div>
                        </div>
                        <span className="shrink-0 text-xs font-semibold text-koma-accent">
                          {ach.globalRarityPercent}%
                        </span>
                      </div>
                    ))
                  ) : (
                    <div className="col-span-full rounded-[18px] bg-white/[0.035] px-6 py-10 text-center text-base text-white/45">
                      {isFr ? 'Chargement des succès Steam…' : 'Loading Steam achievements…'}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-6 pt-1 text-sm font-semibold text-white/60">
                  <span className="flex items-center gap-2">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/[0.1] text-xs font-bold text-white">
                      B
                    </span>
                    {t.tvCloseOverlay}
                  </span>
                </div>
              </motion.div>
            </motion.div>
          );
        })()}
        {/* 5D. 10-FOOT GUIDE / POWER MENU OVERLAY (Xbox / PS Guide button while in Console Mode) */}
        {activeOverlay === 'guide' && (
          <motion.div
            key="tv-guide-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            onClick={() => {
              komaSound.playBack();
              setConfirmShutdown(false);
              setActiveOverlay(null);
            }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#07080B]/72 p-10 backdrop-blur-md"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 14 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="flex w-full max-w-[540px] flex-col gap-3.5 rounded-[32px] bg-[#11131B]/95 p-8 shadow-[0_32px_90px_rgba(0,0,0,0.85)] backdrop-blur-2xl"
            >
              <div className="mb-2 px-2">
                <div className="text-2xl font-bold tracking-tight text-white/95 xl:text-3xl">
                  AXON
                </div>
                <div className="mt-1 text-sm text-white/50">
                  {isFr ? 'Menu rapide et alimentation' : 'Quick menu and power'}
                </div>
              </div>

              {guideMenuItems.map((item, idx) => {
                const focused = guideFocusIndex === idx;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onMouseEnter={() => {
                      setGuideFocusIndex(idx);
                      if (item.id !== 'shutdown') setConfirmShutdown(false);
                    }}
                    onClick={() => executeGuideAction(item.id)}
                    className={`flex h-[68px] w-full cursor-pointer items-center justify-between rounded-full px-7 text-left text-[20px] font-semibold transition-colors duration-150 xl:h-[74px] xl:text-[22px] ${
                      focused
                        ? item.danger && confirmShutdown
                          ? 'bg-rose-500 text-white'
                          : 'bg-white text-[#07080B]'
                        : item.danger
                          ? 'bg-white/[0.05] text-rose-300 hover:bg-white hover:text-[#07080B]'
                          : 'bg-white/[0.06] text-white/90 hover:bg-white hover:text-[#07080B]'
                    }`}
                  >
                    <span>{item.label}</span>
                  </button>
                );
              })}

              <div className="mt-2 flex items-center justify-between px-2 text-sm font-semibold text-white/55">
                <span className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/[0.12] text-xs font-bold text-white">
                    A
                  </span>
                  {isFr ? 'Valider' : 'Confirm'}
                </span>
                <span className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/[0.12] text-xs font-bold text-white">
                    B
                  </span>
                  {isFr ? 'Fermer' : 'Close'}
                </span>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
