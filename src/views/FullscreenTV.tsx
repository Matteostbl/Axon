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
}

const TV_TAB_IDS: TvTab[] = ['recent', 'library', 'favorites', 'achievements', 'playtime'];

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
}: FullscreenTVProps) {
  const [activeTab, setActiveTab] = useState<TvTab>('recent');
  const [focusedIndex, setFocusedIndex] = useState(0);
  const [logoOk, setLogoOk] = useState(true);
  const [detailOverlayOpen, setDetailOverlayOpen] = useState(false);
  const [overlayAch, setOverlayAch] = useState<Game['steamAchievements']>(undefined);
  const [overlayBackloggd, setOverlayBackloggd] = useState<Game['backloggd']>(undefined);
  const [overlayHltb, setOverlayHltb] = useState<Game['hltb']>(undefined);
  const trackRef = useRef<HTMLDivElement | null>(null);

  const tvTabs: { id: TvTab; label: string }[] = [
    { id: 'recent', label: t.tvRecent },
    { id: 'library', label: t.tvLibrary },
    { id: 'favorites', label: t.tvFavorites },
    { id: 'achievements', label: t.tvAchievements },
    { id: 'playtime', label: t.tvPlaytime },
  ];

  const filteredGames = useMemo(() => {
    const list = [...games];
    if (activeTab === 'favorites') {
      const favs = list.filter((g) => g.isFavorite);
      return favs.length > 0 ? favs : list;
    }
    if (activeTab === 'playtime') {
      return list.sort((a, b) => b.playtimeHours - a.playtimeHours);
    }
    if (activeTab === 'achievements') {
      const steamOnly = list.filter((g) => g.platform === 'steam');
      return steamOnly.length > 0 ? steamOnly : list;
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

  useEffect(() => {
    setLogoOk(Boolean(activeGame?.logoUrl));
  }, [activeGame?.id, activeGame?.logoUrl]);

  // Hydrate live HLTB, Backloggd & Steam achievements when the 10-foot detail overlay opens
  useEffect(() => {
    if (!detailOverlayOpen || !activeGame) return;
    setOverlayAch(activeGame.steamAchievements);
    setOverlayBackloggd(activeGame.backloggd);
    setOverlayHltb(activeGame.hltb);

    let cancelled = false;
    const isMultiOnly = isNonSoloGame(activeGame);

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
  }, [detailOverlayOpen, activeGame, hideHltbOnMultiplayer, steamId64, steamApiKey]);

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
      if (detailOverlayOpen) {
        if (action === 'BACK' || action === 'DETAILS') {
          komaSound.playBack();
          setDetailOverlayOpen(false);
        } else if (action === 'CONFIRM' && activeGame) {
          komaSound.playLaunch();
          if (activeGame.installed) onLaunchGame(activeGame);
          else onInstallGame(activeGame);
        } else if (action === 'FILTER' && activeGame) {
          komaSound.playConfirm();
          onToggleFavorite(activeGame.id);
        } else if (action === 'TOGGLE_MODE') {
          komaSound.playBack();
          setDetailOverlayOpen(false);
          onExitTvMode();
        }
        return;
      }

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
      } else if (action === 'TAB_PREV') {
        komaSound.playTabSwitch();
        setActiveTab((cur) => {
          const idx = TV_TAB_IDS.indexOf(cur);
          return TV_TAB_IDS[(idx - 1 + TV_TAB_IDS.length) % TV_TAB_IDS.length];
        });
      } else if (action === 'TAB_NEXT' || action === 'FILTER') {
        komaSound.playTabSwitch();
        setActiveTab((cur) => {
          const idx = TV_TAB_IDS.indexOf(cur);
          return TV_TAB_IDS[(idx + 1) % TV_TAB_IDS.length];
        });
      } else if (action === 'CONFIRM' && activeGame) {
        komaSound.playLaunch();
        if (activeGame.installed) onLaunchGame(activeGame);
        else onInstallGame(activeGame);
      } else if (action === 'DETAILS' && activeGame) {
        komaSound.playConfirm();
        setDetailOverlayOpen(true);
      } else if (action === 'BACK' || action === 'TOGGLE_MODE') {
        komaSound.playBack();
        onExitTvMode();
      }
    },
    [
      detailOverlayOpen,
      filteredGames.length,
      activeGame,
      onLaunchGame,
      onInstallGame,
      onToggleFavorite,
      onExitTvMode,
    ]
  );

  const gamepad = useGamepad(handleAction, true);

  // Full keyboard navigation mirror for couch / desktop testing
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleAction('LEFT');
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleAction('RIGHT');
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handleAction('CONFIRM');
      } else if (e.key === 'Escape') {
        e.preventDefault();
        handleAction('BACK');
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
  }, [handleAction]);

  if (!activeGame) return null;

  const activeSession = activeSessionsById[activeGame.id];
  const isRunning = Boolean(activeSession);
  const liveElapsedSeconds = activeSession?.elapsedSeconds ?? 0;
  const livePending = activeSession?.pendingLaunch ?? false;
  const steamAch = activeGame.platform === 'steam' ? activeGame.steamAchievements : undefined;

  return (
    <div className="relative flex h-full w-full flex-col justify-between overflow-hidden bg-[#07080B] select-none">
      {/* Full-Bleed Crossfading Official 4K Hero Backdrop — Snappy PS5 Cinematic Dissolve */}
      <AnimatePresence mode="sync">
        <motion.div
          key={activeGame.id}
          initial={{ opacity: 0, scale: 1.025 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0 }}
          transition={{
            opacity: { duration: 0.34, ease: [0.16, 1, 0.3, 1] },
            scale: { duration: 0.72, ease: [0.16, 1, 0.3, 1] },
          }}
          className="pointer-events-none absolute inset-0"
        >
          {(activeGame.heroUrl || activeGame.coverUrl) && (
            <img
              src={activeGame.heroUrl || activeGame.coverUrl}
              alt=""
              className="h-full w-full object-cover object-center"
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
        </motion.div>
      </AnimatePresence>

      {/* 1. TOP 10-FOOT TYPOGRAPHIC NAV BAR — sits above (z-20) so card glow bleeds seamlessly behind it */}
      <header className="relative z-20 flex items-center justify-between px-12 pt-9 xl:px-16 xl:pt-12">
        <nav className="flex items-center gap-12 xl:gap-16">
          {tvTabs.map((tab) => {
            const active = tab.id === activeTab;
            return (
              <button
                key={tab.id}
                onClick={() => {
                  komaSound.playTabSwitch();
                  setActiveTab(tab.id);
                }}
                className={`cursor-pointer transition-all duration-200 ${
                  active
                    ? 'text-[34px] font-semibold text-white/95 xl:text-[42px]'
                    : 'text-[28px] font-normal text-white/31 hover:text-white/65 xl:text-[34px]'
                }`}
              >
                {tab.label}
              </button>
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
          onToggleMode={onExitTvMode}
          onOpenSettings={onOpenSettings}
        />
      </header>

      {/* 2. PS5-STYLE TOP 2:3 HORIZONTAL CAROUSEL — generous top bleed (-mt-24 pt-28) behind z-20 header so Ambilight & PS5 halo never clip */}
      <div className="relative z-10">
        <div
          ref={trackRef}
          className="-mt-[96px] -mb-16 flex items-start gap-6 overflow-x-auto pt-[112px] pb-24 pl-12 pr-[65vw] [scrollbar-width:none] xl:-mt-[104px] xl:pt-[124px] xl:pl-16 [&::-webkit-scrollbar]:hidden"
        >
          {filteredGames.map((game, idx) => {
            const isFocused = idx === focusedIndex;
            return (
              <div key={game.id} className="relative shrink-0">
                <GameCoverCard
                  game={game}
                  focused={isFocused}
                  size={isFocused ? 'tv-focused' : 'tv-default'}
                  onClick={() => {
                    if (idx !== focusedIndex) komaSound.playNavTick();
                    setFocusedIndex(idx);
                  }}
                />
                {isFocused && (
                  <motion.div
                    key={`title-${activeGame.id}`}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                    className="pointer-events-none absolute bottom-[14px] left-[calc(100%+24px)] z-20 whitespace-nowrap text-[30px] leading-tight font-normal tracking-tight text-white/95 drop-shadow-[0_4px_18px_rgba(0,0,0,0.85)] xl:bottom-[18px] xl:text-[38px]"
                  >
                    {activeGame.title}
                  </motion.div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 3. LOWER HERO IDENTITY + LARGE 10-FOOT ACTION PILLS + RIGHT STATS */}
      <div className="relative z-10 mt-auto flex flex-col gap-6 px-12 pb-6 xl:px-16 xl:pb-8">
        <motion.div
          key={`tv-lower-${activeGame.id}`}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          className="flex flex-wrap items-end justify-between gap-8"
        >
            <div className="flex flex-col gap-7 xl:gap-8">
              {logoOk && activeGame.logoUrl ? (
                <img
                  src={activeGame.logoUrl}
                  alt={activeGame.title}
                  onError={() => setLogoOk(false)}
                  className="h-[128px] w-auto max-w-[580px] object-contain object-left drop-shadow-[0_12px_32px_rgba(0,0,0,0.75)] xl:h-[152px] xl:max-w-[680px] 2xl:h-[176px] 2xl:max-w-[780px]"
                />
              ) : (
                <h1 className="text-5xl font-extrabold tracking-tight text-white xl:text-6xl 2xl:text-7xl">
                  {activeGame.title}
                </h1>
              )}

              <div className="flex items-center gap-4 xl:gap-5">
                {activeGame.installed ? (
                  <button
                    type="button"
                    onClick={() => {
                      komaSound.playLaunch();
                      onLaunchGame(activeGame);
                    }}
                    className={`koma-ps5-btn flex h-[82px] min-w-[330px] cursor-pointer items-center justify-center rounded-full px-14 text-[30px] font-semibold backdrop-blur-2xl xl:h-[96px] xl:min-w-[400px] xl:text-[36px] ${
                      isRunning
                        ? 'bg-[#4ADE80] text-[#07080B]'
                        : 'bg-white/[0.06] text-white/95 hover:bg-white/[0.15]'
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
                    onClick={() => {
                      komaSound.playConfirm();
                      onInstallGame(activeGame);
                    }}
                    className="koma-ps5-btn flex h-[82px] min-w-[330px] cursor-pointer items-center justify-center gap-4 rounded-full bg-white/[0.06] px-14 text-[30px] font-semibold text-white/95 backdrop-blur-2xl hover:bg-white/[0.15] xl:h-[96px] xl:min-w-[400px] xl:text-[36px]"
                  >
                    <DownloadIcon size={28} />
                    <span>{t.install}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    komaSound.playConfirm();
                    setDetailOverlayOpen(true);
                  }}
                  title={t.promptDetails}
                  className="koma-ps5-btn flex h-[82px] w-[82px] cursor-pointer items-center justify-center rounded-full bg-white/[0.06] text-white/95 backdrop-blur-2xl hover:bg-white/[0.15] xl:h-[96px] xl:w-[96px]"
                >
                  <MoreIcon size={28} />
                </button>
              </div>
            </div>

            <div className="flex items-center gap-5 xl:gap-6">
              <div className="flex h-[74px] items-center gap-4 rounded-[20px] bg-white/[0.045] px-7 text-[21px] backdrop-blur-2xl xl:h-[84px] xl:px-8 xl:text-[24px]">
                <ClockFilledIcon size={26} className="text-white/95" />
                <span className="font-medium text-white/72">{t.played}</span>
                <span className="font-bold tracking-[-0.03em] text-white/95">
                  {formatHours(activeGame.playtimeHours)}
                </span>
              </div>

              {activeGame.platform === 'steam' && steamAch && steamAch.totalCount > 0 && (
                <div className="flex h-[74px] items-center gap-4 rounded-[20px] bg-white/[0.045] px-7 text-[21px] backdrop-blur-2xl xl:h-[84px] xl:px-8 xl:text-[24px]">
                  <AchievementIcon size={25} className="text-white/95" />
                  <span className="font-medium text-white/72">{t.progression}</span>
                  <span className="font-bold tracking-[-0.03em] text-white/95">
                    {`${steamAch.unlockedCount}/${steamAch.totalCount}`}
                  </span>
                </div>
              )}
            </div>
          </motion.div>
      </div>

      {/* 4. BOTTOM GAMEPAD PROMPTS BAR */}
      <footer className="relative z-10 flex h-[70px] items-center justify-between px-12 pb-2 xl:h-[78px] xl:px-16">
        <div className="flex items-center gap-9 text-[16px] font-semibold text-white/90 xl:gap-11 xl:text-[18px]">
          <div className="flex items-center gap-3">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#DFF7EE] text-sm font-bold text-[#07080B]">
              A
            </span>
            <span>{activeGame.installed ? t.promptLaunch : t.promptInstall}</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#222632] text-sm font-bold text-white/95">
              Y
            </span>
            <span>{t.promptDetails}</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#222632] px-3 text-sm font-bold text-white/95">
              LB/RB
            </span>
            <span>{t.promptSwitchView}</span>
          </div>
        </div>

        <button
          onClick={() => {
            komaSound.playBack();
            onExitTvMode();
          }}
          className="flex cursor-pointer items-center gap-3 text-[16px] font-semibold text-white/90 transition hover:text-white xl:text-[18px]"
        >
          <span className="rounded-full bg-[#222632] px-3.5 py-1 text-xs font-bold tracking-wider text-[#DFF7EE]">
            XBOX / ESC
          </span>
          <span>{t.promptToggleMode}</span>
        </button>
      </footer>

      {/* 5. AUTONOMOUS 10-FOOT PS5 DETAIL OVERLAY (Y / ...) */}
      <AnimatePresence>
        {detailOverlayOpen && (() => {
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
                setDetailOverlayOpen(false);
              }}
              className="fixed inset-0 z-40 flex items-end justify-center bg-[#07080B]/78 p-10 backdrop-blur-xl xl:p-14"
            >
              <motion.div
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
                        setDetailOverlayOpen(false);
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
                        setDetailOverlayOpen(false);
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
      </AnimatePresence>
    </div>
  );
}
