import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { Game } from '../types/game';
import type { TranslationDict } from '../i18n/translations';
import { isNonSoloGame } from '../data/mockGames';
import {
  fetchLiveBackloggd,
  fetchLiveHltb,
  fetchLiveSteamAchievements,
  formatHours,
  formatLiveElapsed,
} from '../services/scannerService';
import { BentoWidgets } from '../components/BentoWidgets';
import {
  AchievementIcon,
  ClockFilledIcon,
  DownloadIcon,
  MoreIcon,
  PlayIcon,
  StarIcon,
} from '../components/Icons';

interface DesktopGameDetailProps {
  t: TranslationDict;
  game: Game;
  isRunning: boolean;
  liveElapsedSeconds?: number;
  livePending?: boolean;
  hideHltbOnMultiplayer?: boolean;
  steamId64?: string;
  steamApiKey?: string;
  onLaunch: (game: Game) => void;
  onInstall: (game: Game) => void;
  onStopSession: () => void;
  onToggleFavorite: (gameId: string) => void;
  onOpenGameSettings: (game: Game) => void;
}

export function DesktopGameDetail({
  t,
  game,
  isRunning,
  liveElapsedSeconds = 0,
  livePending = false,
  hideHltbOnMultiplayer = true,
  steamId64,
  steamApiKey,
  onLaunch,
  onInstall,
  onStopSession,
  onToggleFavorite,
  onOpenGameSettings,
}: DesktopGameDetailProps) {
  const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({});
  const [liveAch, setLiveAch] = useState<Game['steamAchievements']>(game.steamAchievements);
  const [loadingAch, setLoadingAch] = useState(false);
  const [liveBackloggd, setLiveBackloggd] = useState<Game['backloggd']>(game.backloggd);
  const [loadingBackloggd, setLoadingBackloggd] = useState(false);
  const [liveHltb, setLiveHltb] = useState<Game['hltb']>(game.hltb);
  const [loadingHltb, setLoadingHltb] = useState(false);

  // Derive active Hero & Logo synchronously from current game (zero 1-frame stale flash!)
  const heroSrc =
    (game.heroUrl && !failedUrls[game.heroUrl] ? game.heroUrl : null) ||
    (game.heroFallbackUrl && !failedUrls[game.heroFallbackUrl] ? game.heroFallbackUrl : null) ||
    (game.coverFallbackUrl && !failedUrls[game.coverFallbackUrl] ? game.coverFallbackUrl : null) ||
    null;
  const logoOk = Boolean(game.logoUrl && !failedUrls[game.logoUrl]);

  const isMultiOnly = isNonSoloGame(game);

  useEffect(() => {
    setLiveAch(game.steamAchievements);
    setLiveBackloggd(game.backloggd);
    setLiveHltb(game.hltb);

    let cancelled = false;

    // 1. Live HowLongToBeat fetch for ALL solo/story games (skipped on multiplayer/endless titles like CS2, LoL, Apex!)
    if (!isMultiOnly || !hideHltbOnMultiplayer) {
      if (!game.hltb) {
        setLoadingHltb(true);
        fetchLiveHltb({ title: game.title, steamAppId: game.steamAppId }).then((hltb) => {
          if (cancelled) return;
          setLoadingHltb(false);
          if (hltb) setLiveHltb(hltb);
        });
      } else {
        setLoadingHltb(false);
      }
    } else {
      setLiveHltb(undefined);
      setLoadingHltb(false);
    }

    // 2. Always fetch 100% live Backloggd rating, 10-bar histogram & direct URL
    setLoadingBackloggd(true);
    fetchLiveBackloggd(game.title).then((bg) => {
      if (cancelled) return;
      setLoadingBackloggd(false);
      if (bg) setLiveBackloggd(bg);
    });

    if (
      game.platform !== 'steam' ||
      !game.steamAppId ||
      (game.steamAchievements?.items?.length ?? 0) > 0
    ) {
      setLoadingAch(false);
      return () => {
        cancelled = true;
      };
    }

    setLoadingAch(true);
    fetchLiveSteamAchievements(game.steamAppId, { steamId64, steamApiKey }).then((res) => {
      if (cancelled) return;
      setLoadingAch(false);
      if (res.items.length > 0) {
        setLiveAch({
          unlockedCount: res.personalSynced
            ? res.unlockedCount
            : (game.steamAchievements?.unlockedCount ?? res.unlockedCount),
          totalCount: res.totalCount || game.steamAchievements?.totalCount || res.items.length,
          items: res.items,
        });
      }
    });

    return () => {
      cancelled = true;
    };
  }, [
    game.id,
    game.title,
    game.heroUrl,
    game.heroFallbackUrl,
    game.logoUrl,
    game.platform,
    game.steamAppId,
    game.steamAchievements,
    game.backloggd,
    game.hltb,
    isMultiOnly,
    hideHltbOnMultiplayer,
    steamId64,
    steamApiKey,
  ]);

  const hydratedGame: Game = {
    ...game,
    hltb: isMultiOnly && hideHltbOnMultiplayer ? undefined : (liveHltb ?? game.hltb),
    backloggd: liveBackloggd ?? game.backloggd,
    steamAchievements: game.platform === 'steam' ? liveAch : undefined,
  };
  const steamAch = hydratedGame.platform === 'steam' ? hydratedGame.steamAchievements : undefined;

  return (
    <div className="relative z-10 flex h-full flex-1 flex-col overflow-y-auto bg-[#07080B]">
      {/* Seamless Crossfading 4K Hero Backdrop — dissolves smoothly without black flash */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[72%] min-h-[500px] overflow-hidden">
        <AnimatePresence mode="sync">
          <motion.div
            key={`hero-${game.id}`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="absolute inset-0"
          >
            {heroSrc && (
              <img
                src={heroSrc}
                alt=""
                decoding="sync"
                onError={() => {
                  setFailedUrls((prev) => ({ ...prev, [heroSrc]: true }));
                }}
                className="h-full w-full object-cover object-center"
              />
            )}
          </motion.div>
        </AnimatePresence>

        {/* Persistent Vignettes over the crossfading hero */}
        <div
          className="absolute inset-0 z-10"
          style={{
            background:
              'linear-gradient(90deg, rgba(7, 8, 11, 0.88) 0%, rgba(7, 8, 11, 0.42) 34%, rgba(7, 8, 11, 0.08) 72%, rgba(7, 8, 11, 0.35) 100%)',
          }}
        />
        <div
          className="absolute inset-0 z-10"
          style={{
            background:
              'linear-gradient(180deg, rgba(7, 8, 11, 0.43) 0%, rgba(7, 8, 11, 0.045) 24%, rgba(7, 8, 11, 0.82) 60%, rgba(7, 8, 11, 1) 100%)',
          }}
        />
      </div>

      {/* Foreground Content (starts below the persistent 92px Top Bar) — instant snappy PS5 glide */}
      <div className="relative z-10 flex min-h-full flex-col justify-end px-[36px] pt-[92px] pb-[32px] xl:px-[48px]">
        <motion.div
          key={`content-${game.id}`}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          className="mt-auto flex flex-col gap-[26px]"
        >
          {/* Official Game Logo + Action Strip */}
          <div className="flex flex-col gap-[18px]">
            <div>
              {logoOk && game.logoUrl ? (
                <img
                  src={game.logoUrl}
                  alt={game.title}
                  decoding="sync"
                  onError={() => {
                    if (game.logoUrl) {
                      const u = game.logoUrl;
                      setFailedUrls((prev) => ({ ...prev, [u]: true }));
                    }
                  }}
                  className="max-h-[82px] max-w-[440px] object-contain object-left drop-shadow-[0_8px_24px_rgba(0,0,0,0.65)]"
                />
              ) : (
                <h1 className="text-4xl font-extrabold tracking-tight text-white xl:text-5xl">
                  {game.title}
                </h1>
              )}
            </div>

            {/* Action Buttons Row */}
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-[20px]">
                  {game.installed ? (
                    <button
                      type="button"
                      title={isRunning ? (t.inGame === 'En jeu' ? 'Fermer le jeu et arrêter le compteur' : 'Close game and stop timer') : undefined}
                      onClick={() => (isRunning ? onStopSession() : onLaunch(game))}
                      className={`koma-ps5-pill-primary relative flex h-[54px] cursor-pointer items-center justify-center gap-[10px] rounded-full px-[52px] text-[18px] font-bold ${
                        isRunning
                          ? 'bg-[#4ADE80] text-[#07080B] shadow-[0_0_28px_rgba(74,222,128,0.28)] hover:bg-[#6EE7A0]'
                          : 'bg-white/95 text-[#07080B] shadow-[0_6px_28px_rgba(0,0,0,0.45)] hover:bg-white'
                      }`}
                    >
                      {isRunning ? <span className="h-3.5 w-3.5 rounded-[3px] bg-current" /> : <PlayIcon size={17} />}
                      <span>
                        {isRunning
                          ? livePending
                            ? t.launchingGame
                            : `${t.inGame} • ${formatLiveElapsed(liveElapsedSeconds)}`
                          : t.play}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onInstall(game)}
                      className="koma-ps5-btn flex h-[54px] cursor-pointer items-center justify-center gap-[10px] rounded-full bg-white/[0.06] px-[46px] text-[18px] font-semibold text-white/95 backdrop-blur-2xl hover:bg-white/[0.14]"
                    >
                      <DownloadIcon size={18} />
                      <span>{t.install}</span>
                    </button>
                  )}

                  {/* Played Pill */}
                  <motion.div
                    layout
                    transition={{ layout: { duration: 0.4, ease: [0.16, 1, 0.3, 1] } }}
                    className="flex h-[54px] items-center gap-[12px] rounded-[20px] bg-white/[0.04] px-[18px] text-[16px] backdrop-blur-[12px]"
                  >
                    <ClockFilledIcon size={20} className="text-white/90" />
                    <span className="font-medium text-white/72">{t.played}</span>
                    <span className="font-bold tracking-[-0.03em] text-white/95">
                      {formatHours(game.playtimeHours)}
                    </span>
                  </motion.div>

                  {/* Steam Progression Pill — smoothly glides in & out when Steam achievements resolve */}
                  <AnimatePresence mode="popLayout">
                    {game.platform === 'steam' && steamAch && steamAch.totalCount > 0 && (
                      <motion.div
                        key="progression-pill"
                        layout
                        initial={{ opacity: 0, x: -8 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: -8 }}
                        transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
                        className="flex h-[54px] items-center gap-[12px] rounded-[20px] bg-white/[0.04] px-[18px] text-[16px] backdrop-blur-[12px]"
                      >
                        <AchievementIcon size={19} className="text-white/90" />
                        <span className="font-medium text-white/72">{t.progression}</span>
                        <span className="font-bold tracking-[-0.03em] text-white/95">
                          {`${steamAch.unlockedCount}/${steamAch.totalCount}`}
                        </span>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                {/* Right Circular Glass Icon Buttons — PS5 luminous focus halo, zero rotation */}
                <div className="flex items-center gap-[14px]">
                  <button
                    type="button"
                    onClick={() => onOpenGameSettings(hydratedGame)}
                    title={t.gameOptions}
                    className="koma-ps5-btn flex h-[54px] w-[54px] cursor-pointer items-center justify-center rounded-full bg-white/[0.06] text-white/90 backdrop-blur-[12px] hover:bg-white/[0.15] hover:text-white"
                  >
                    <MoreIcon size={19} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleFavorite(game.id)}
                    title={game.isFavorite ? t.removeFav : t.addFav}
                    className={`koma-ps5-btn flex h-[54px] w-[54px] cursor-pointer items-center justify-center rounded-full bg-white/[0.06] backdrop-blur-[12px] hover:bg-white/[0.15] ${
                      game.isFavorite ? 'text-koma-accent' : 'text-white/90 hover:text-white'
                    }`}
                  >
                    <motion.span
                      key={game.isFavorite ? 'fav-on' : 'fav-off'}
                      initial={{ opacity: 0.5, scale: 0.88 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                      className="inline-flex"
                    >
                      <StarIcon size={19} filled={Boolean(game.isFavorite)} />
                    </motion.span>
                  </button>
                </div>
              </div>
            </div>

            {/* Obsidian Bento Dock */}
            <BentoWidgets
              t={t}
              game={hydratedGame}
              isRunning={isRunning}
              liveElapsedSeconds={liveElapsedSeconds}
              livePending={livePending}
              isMultiplayerOnly={isMultiOnly}
              loadingHltb={loadingHltb}
              loadingAchievements={loadingAch}
              loadingBackloggd={loadingBackloggd}
            />
          </motion.div>
      </div>
    </div>
  );
}
