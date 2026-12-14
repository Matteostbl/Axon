import { useState } from 'react';
import { AnimatePresence, LayoutGroup, motion } from 'framer-motion';
import type { Game, SteamAchievement } from '../types/game';
import type { TranslationDict } from '../i18n/translations';
import {
  formatDurationMinutes,
  formatHours,
  formatLiveElapsed,
  openExternalUrl,
} from '../services/scannerService';
import { AchievementIcon, ClockIcon, StarIcon, WinCloseIcon } from './Icons';
import { SteamAchievementsModal } from './SteamAchievementsModal';

interface BentoWidgetsProps {
  t: TranslationDict;
  game: Game;
  isRunning?: boolean;
  liveElapsedSeconds?: number;
  livePending?: boolean;
  isMultiplayerOnly?: boolean;
  loadingHltb?: boolean;
  loadingAchievements?: boolean;
  loadingBackloggd?: boolean;
}

function AchievementThumb({ ach }: { ach: SteamAchievement }) {
  const [failed, setFailed] = useState(false);
  const src = ach.unlocked ? ach.iconUrl : ach.lockedIconUrl || ach.iconUrl;

  if (!src || failed) {
    return (
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[9px] bg-white/[0.06] text-white/40">
        <AchievementIcon size={16} />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={ach.name}
      loading="lazy"
      onError={() => setFailed(true)}
      className={`h-9 w-9 shrink-0 rounded-[9px] object-cover ${
        ach.unlocked ? '' : 'grayscale brightness-75'
      }`}
    />
  );
}

export function BentoWidgets({
  t,
  game,
  isRunning = false,
  liveElapsedSeconds = 0,
  livePending = false,
  isMultiplayerOnly = false,
  loadingHltb = false,
  loadingAchievements = false,
  loadingBackloggd = false,
}: BentoWidgetsProps) {
  const [historyOpen, setHistoryOpen] = useState(false);
  const [achievementsOpen, setAchievementsOpen] = useState(false);
  const hasHltb = Boolean(game.hltb);
  const hltbAvg = game.hltb?.averageHours ?? 0;
  const hltb100 = game.hltb?.completionistHours ?? 0;
  const avgPct = hltbAvg > 0 ? Math.min(100, Math.round((game.playtimeHours / hltbAvg) * 100)) : 0;
  const compPct = hltb100 > 0 ? Math.min(100, Math.round((game.playtimeHours / hltb100) * 100)) : 0;

  const backloggd = game.backloggd;
  const steamAch = game.platform === 'steam' ? game.steamAchievements : undefined;
  const showAchievementsCard =
    game.platform === 'steam' && (loadingAchievements || Boolean(steamAch && steamAch.totalCount > 0));
  const achPct =
    steamAch && steamAch.totalCount > 0
      ? Math.round((steamAch.unlockedCount / steamAch.totalCount) * 100)
      : 0;
  const isPerfect100 = Boolean(
    steamAch && steamAch.totalCount > 0 && steamAch.unlockedCount >= steamAch.totalCount
  );

  return (
    <>
    <LayoutGroup>
    <div className="flex flex-col gap-6 lg:flex-row lg:items-stretch">
      {/* COLUMN 1: HLTB + Backloggd (Solo games) OR Pure Backloggd Rating (Multiplayer / Endless games) */}
      <motion.div
        layout
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{
          opacity: { duration: 0.32, delay: 0.04, ease: [0.22, 1, 0.36, 1] },
          y: { duration: 0.36, delay: 0.04, ease: [0.22, 1, 0.36, 1] },
          layout: { duration: 0.44, ease: [0.22, 1, 0.36, 1] },
        }}
        className="flex min-w-0 flex-1 flex-col justify-between rounded-[24px] p-5"
      >
        {hasHltb ? (
          /* Top: HowLongToBeat 2-up — ONLY for solo/story games with an ending */
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col justify-between px-1 py-1">
              <div className="mb-3 flex items-center justify-between gap-2 text-[11px]">
                <span className="flex items-center gap-1.5 whitespace-nowrap font-semibold tracking-[0.1em] text-white/45">
                  <ClockIcon size={13} />
                  {t.hltbAverage}
                </span>
                <span className="whitespace-nowrap text-white/40">{t.hltbMainExtras}</span>
              </div>
              <div className="mb-2.5 flex items-baseline justify-between">
                <span className="text-3xl font-semibold text-white/95">{hltbAvg} h</span>
                <span className="text-[11px] font-medium text-white/45">
                  {avgPct}% {t.hltbReached}
                </span>
              </div>
              <div className="h-[5px] w-full overflow-hidden rounded-full bg-white/[0.09]">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${avgPct}%` }}
                  transition={{ duration: 0.72, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
                  className="h-full rounded-full bg-white/95"
                />
              </div>
            </div>

            <div className="flex flex-col justify-between px-1 py-1">
              <div className="mb-3 flex items-center justify-between text-[11px]">
                <span className="flex items-center gap-1.5 font-semibold tracking-[0.1em] text-koma-accent">
                  <AchievementIcon size={13} />
                  100%
                </span>
                <span className="text-white/40">{t.hltbCompletionist}</span>
              </div>
              <div className="mb-2.5 flex items-baseline justify-between">
                <span className="text-3xl font-semibold text-white/95">{hltb100} h</span>
                <span className="text-[11px] font-medium text-white/45">
                  {compPct}% {t.hltbReached}
                </span>
              </div>
              <div className="h-[5px] w-full overflow-hidden rounded-full bg-white/[0.09]">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${compPct}%` }}
                  transition={{ duration: 0.78, delay: 0.18, ease: [0.22, 1, 0.36, 1] }}
                  className="h-full rounded-full"
                  style={{ background: 'var(--koma-gradient)' }}
                />
              </div>
            </div>
          </div>
        ) : loadingHltb && !isMultiplayerOnly ? (
          /* Subtle loading skeleton while live HowLongToBeat loads for a solo game */
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2.5 px-1 py-1">
              <div className="h-3 w-20 animate-pulse rounded bg-white/[0.07]" />
              <div className="h-7 w-16 animate-pulse rounded bg-white/[0.09]" />
              <div className="h-[5px] w-full rounded-full bg-white/[0.07]" />
            </div>
            <div className="space-y-2.5 px-1 py-1">
              <div className="h-3 w-16 animate-pulse rounded bg-white/[0.07]" />
              <div className="h-7 w-16 animate-pulse rounded bg-white/[0.09]" />
              <div className="h-[5px] w-full rounded-full bg-white/[0.07]" />
            </div>
          </div>
        ) : (
          /* Multiplayer / Endless games (or solo game with no HLTB entry yet): clean header */
          <div className="flex items-center justify-between px-1 pt-1">
            <span className="text-[11px] font-semibold tracking-[0.12em] text-white/45">
              {t.backloggdRating}
            </span>
            {isMultiplayerOnly && (
              <span className="text-[11px] font-medium text-white/35">{t.multiplayer}</span>
            )}
          </div>
        )}

        {/* Middle: Backloggd Score + 10-Bar Distribution */}
        <div className={`${hasHltb ? 'my-5' : 'my-8'} flex items-end justify-between gap-5`}>
          <div>
            <div className="mb-1 text-[11px] font-medium text-white/45">
              {backloggd?.ratingsCountLabel ?? (loadingBackloggd ? 'Chargement…' : 'Backloggd')}
            </div>
            <div className="flex items-baseline gap-1.5">
              <span
                className={`${hasHltb ? 'text-4xl' : 'text-5xl'} font-bold tracking-tight text-white`}
              >
                {backloggd && backloggd.rating > 0 ? backloggd.rating.toFixed(1) : '—'}
              </span>
              <span className="text-base font-medium text-white/35">/ 5</span>
            </div>
            <div className="mt-2 flex items-center gap-1 text-koma-accent">
              {[1, 2, 3, 4, 5].map((n) => (
                <StarIcon
                  key={n}
                  size={14}
                  filled={backloggd && backloggd.rating > 0 ? backloggd.rating >= n - 0.3 : false}
                  className={
                    backloggd && backloggd.rating > 0 && backloggd.rating >= n - 0.3
                      ? 'text-koma-accent'
                      : 'text-white/15'
                  }
                />
              ))}
            </div>
          </div>

          <div className="flex flex-1 flex-col gap-1.5">
            <div
              className={`flex ${hasHltb ? 'h-[74px]' : 'h-[112px]'} items-end justify-between gap-1.5 px-1`}
            >
              {(backloggd?.distribution ?? [8, 12, 16, 24, 34, 48, 66, 84, 92, 76]).map(
                (val, i) => (
                  <motion.div
                    key={`${game.id}-bar-${i}`}
                    initial={{ scaleY: 0, opacity: 0.35 }}
                    animate={{ scaleY: 1, opacity: 1 }}
                    transition={{
                      duration: 0.46,
                      delay: 0.08 + i * 0.024,
                      ease: [0.22, 1, 0.36, 1],
                    }}
                    className="flex-1 origin-bottom rounded-[4px]"
                    style={{
                      height: `${Math.max(8, val)}%`,
                      backgroundColor:
                        i >= 8 ? 'var(--koma-accent)' : `rgba(255,255,255,${0.12 + i * 0.035})`,
                    }}
                  />
                )
              )}
            </div>
            <div className="flex justify-between px-1 text-[10px] font-medium text-white/35">
              <span>1★</span>
              <span className="text-koma-accent">5★</span>
            </div>
          </div>
        </div>

        {/* Footer: Opens exact Backloggd game page in default browser */}
        <button
          type="button"
          onClick={() => {
            const clean = game.title.replace(/[™®©]/g, '').trim();
            const targetUrl =
              backloggd?.url ||
              `https://backloggd.com/search/games/${encodeURIComponent(clean)}/`;
            void openExternalUrl(targetUrl);
          }}
          className="flex h-10 w-full cursor-pointer items-center justify-center rounded-[14px] bg-[#1B1B1C]/75 text-xs font-semibold text-white/75 transition hover:bg-white/[0.1] hover:text-white active:scale-[0.99]"
        >
          {t.backloggdPage}
        </button>
      </motion.div>

      {/* COLUMN 2: Playtime & Local Sessions */}
      <motion.div
        layout
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{
          opacity: { duration: 0.32, delay: 0.09, ease: [0.22, 1, 0.36, 1] },
          y: { duration: 0.36, delay: 0.09, ease: [0.22, 1, 0.36, 1] },
          layout: { duration: 0.44, ease: [0.22, 1, 0.36, 1] },
        }}
        className="flex min-w-0 flex-1 flex-col justify-between rounded-[24px] p-5"
      >
        <div className="grid grid-cols-2 gap-3.5">
          <div className="flex flex-col items-center justify-center rounded-[16px] py-4">
            <span className="text-2xl font-semibold text-white/95">
              {formatHours(game.playtimeHours)}
            </span>
            <span className="mt-1 text-[10px] font-semibold tracking-[0.12em] text-white/40">
              {t.totalPlaytime}
            </span>
          </div>
          <div className="flex flex-col items-center justify-center rounded-[16px] py-4">
            <span className="text-2xl font-semibold text-white/95">
              {formatDurationMinutes(game.avgSessionMinutes)}
            </span>
            <span className="mt-1 text-[10px] font-semibold tracking-[0.12em] text-white/40">
              {t.avgSession}
            </span>
          </div>
        </div>

        <div className="my-4 space-y-2">
          {isRunning && (
            <div className="flex items-center justify-between rounded-[12px] bg-[#4ADE80]/12 px-4 py-2.5 text-xs">
              <span className="flex items-center gap-2 font-semibold text-[#4ADE80]">
                <span className="h-2 w-2 animate-pulse rounded-full bg-[#4ADE80]" />
                {livePending ? t.launchingGame : t.liveSessionLabel}
              </span>
              <span className="font-bold text-[#4ADE80]">
                {livePending ? '…' : formatLiveElapsed(liveElapsedSeconds)}
              </span>
            </div>
          )}
          {game.sessions.length > 0 ? (
            game.sessions.slice(0, isRunning ? 2 : 3).map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between rounded-[12px] bg-white/[0.03] px-4 py-2.5 text-xs transition-colors duration-250 ease-[cubic-bezier(0.16,1,0.3,1)] hover:bg-white/[0.065]"
              >
                <span className="text-white/60">
                  {s.dateLabel} • {s.timeRange}
                </span>
                <span className="font-semibold text-white/90">
                  {formatDurationMinutes(s.durationMinutes)}
                </span>
              </div>
            ))
          ) : !isRunning ? (
            <div className="rounded-[12px] bg-white/[0.025] px-4 py-7 text-center text-xs text-white/38">
              {t.noSessionsYet}
              <br />
              {t.noSessionsCta}
            </div>
          ) : null}
        </div>

        <button
          type="button"
          onClick={() => setHistoryOpen(true)}
          className="flex h-10 w-full cursor-pointer items-center justify-center rounded-[14px] bg-[#1B1B1C]/75 text-xs font-semibold tracking-[0.08em] text-white/75 transition hover:bg-white/[0.1] hover:text-white active:scale-[0.99]"
        >
          {t.sessionHistory}
        </button>
      </motion.div>

      {/* COLUMN 3: Steam Achievements ONLY — smoothly fades & slides out when a game has 0 achievements while cols 1-2 glide to fill! */}
      <AnimatePresence mode="popLayout">
      {showAchievementsCard && (
        <motion.div
          key="steam-achievements-bento"
          layout
          initial={{ opacity: 0, y: 16, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, scale: 0.93, x: 24 }}
          transition={{
            opacity: { duration: 0.28, ease: [0.22, 1, 0.36, 1] },
            y: { duration: 0.34, delay: 0.13, ease: [0.22, 1, 0.36, 1] },
            scale: { duration: 0.3, ease: [0.22, 1, 0.36, 1] },
            x: { duration: 0.28, ease: [0.22, 1, 0.36, 1] },
            layout: { duration: 0.44, ease: [0.22, 1, 0.36, 1] },
          }}
          style={
            isPerfect100
              ? {
                  background:
                    'linear-gradient(155deg, rgba(var(--koma-accent-rgb), 0.105) 0%, rgba(var(--koma-gold-deep-rgb), 0.045) 48%, rgba(255, 255, 255, 0.032) 100%)',
                  boxShadow: '0 0 36px -14px rgba(var(--koma-accent-rgb), 0.18)',
                }
              : undefined
          }
          className={`flex min-w-0 flex-1 flex-col justify-between rounded-[24px] p-5 ${
            isPerfect100 ? 'backdrop-blur-2xl' : ''
          }`}
        >
          <div>
            <div className="mb-2 flex items-center justify-between text-xs">
              <span
                className={`flex items-center gap-1.5 font-semibold ${
                  isPerfect100 ? 'text-koma-gold' : 'text-white/55'
                }`}
              >
                {isPerfect100 && <AchievementIcon size={13} className="text-koma-gold" />}
                <span>{achPct}%</span>
              </span>
            </div>
            <div
              className={`mb-4 h-[5px] w-full overflow-hidden rounded-full ${
                isPerfect100 ? 'bg-koma-accent/[0.16]' : 'bg-white/[0.09]'
              }`}
            >
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${achPct}%` }}
                transition={{ duration: 0.72, delay: 0.16, ease: [0.22, 1, 0.36, 1] }}
                className="h-full rounded-full"
                style={{
                  background: 'var(--koma-gradient)',
                  boxShadow: isPerfect100
                    ? '0 0 14px rgba(var(--koma-accent-rgb), 0.5)'
                    : undefined,
                }}
              />
            </div>

            <div className="space-y-2">
              {steamAch && steamAch.items.length > 0 ? (
                steamAch.items.slice(0, 4).map((ach, idx) => (
                  <motion.div
                    key={ach.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: ach.unlocked ? 1 : 0.45, y: 0 }}
                    transition={{
                      opacity: { duration: 0.3, delay: idx * 0.04, ease: [0.16, 1, 0.3, 1] },
                      y: { duration: 0.34, delay: idx * 0.04, ease: [0.16, 1, 0.3, 1] },
                    }}
                    onClick={() => setAchievementsOpen(true)}
                    className={`flex cursor-pointer items-center gap-3 rounded-[14px] px-3 py-2 transition-colors duration-250 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                      isPerfect100
                        ? 'bg-[#07080B]/45 hover:bg-[#07080B]/70'
                        : 'bg-transparent hover:bg-white/[0.05]'
                    }`}
                  >
                    <AchievementThumb ach={ach} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-semibold text-white/95">
                        {ach.name}
                      </div>
                      <div className="truncate text-[11px] text-white/40">
                        {ach.unlocked ? (ach.unlockedAt ?? t.steamAchievement) : t.lockedAchievement}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium ${
                        isPerfect100
                          ? 'bg-koma-accent/[0.09] text-koma-gold'
                          : ach.unlocked
                            ? 'bg-white/[0.05] text-koma-accent'
                            : 'bg-white/[0.05] text-white/45'
                      }`}
                    >
                      {ach.globalRarityPercent}%
                      {ach.globalRarityPercent > 0 && ach.globalRarityPercent < 10 && ach.unlocked
                        ? ` ${t.rare}`
                        : ''}
                    </span>
                  </motion.div>
                ))
              ) : (
                <div className="space-y-2">
                  {[0, 1, 2, 3].map((idx) => (
                    <div
                      key={idx}
                      className="flex h-[52px] animate-pulse items-center gap-3 rounded-[14px] bg-[#07080B]/40 px-3"
                    >
                      <div className="h-9 w-9 rounded-[9px] bg-white/[0.06]" />
                      <div className="flex-1 space-y-1.5">
                        <div className="h-2.5 w-2/3 rounded bg-white/[0.07]" />
                        <div className="h-2 w-1/3 rounded bg-white/[0.04]" />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setAchievementsOpen(true)}
            className={`mt-4 flex h-10 w-full cursor-pointer items-center justify-center rounded-[14px] text-xs font-semibold tracking-[0.08em] transition active:scale-[0.99] ${ isPerfect100 ? 'bg-koma-accent/[0.11] text-koma-accent-light/95 hover:bg-koma-accent/[0.18] hover:text-koma-accent-light' : 'bg-[#1B1B1C]/75 text-white/75 hover:bg-white/[0.1] hover:text-white' }`}
          >
            {t.achievements}
          </button>
        </motion.div>
      )}
      </AnimatePresence>
    </div>
    </LayoutGroup>

    <AnimatePresence>
      {historyOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={() => setHistoryOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/72 p-6 backdrop-blur-md"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[82vh] w-full max-w-[520px] flex-col overflow-hidden rounded-[24px] bg-[#121318]/96 shadow-[0_32px_90px_rgba(0,0,0,0.85)] backdrop-blur-2xl"
          >
            <div className="flex shrink-0 items-center justify-between px-6 pt-6 pb-4">
              <div className="min-w-0">
                <h3 className="truncate text-base font-bold text-white/95">
                  {t.sessionHistoryTitle} — {game.title}
                </h3>
                <p className="mt-0.5 text-xs text-white/45">
                  {formatHours(game.playtimeHours)} · {game.sessions.length} {t.sessionCountLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryOpen(false)}
                className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-[12px] bg-white/[0.05] text-white/70 transition hover:bg-white/[0.11] hover:text-white"
              >
                <WinCloseIcon />
              </button>
            </div>

            <div className="flex-1 space-y-2 overflow-y-auto px-6 pb-6">
              {isRunning && (
                <div className="flex items-center justify-between rounded-[14px] bg-[#4ADE80]/12 px-4 py-3 text-xs">
                  <span className="flex items-center gap-2 font-semibold text-[#4ADE80]">
                    <span className="h-2 w-2 animate-pulse rounded-full bg-[#4ADE80]" />
                    {livePending ? t.launchingGame : t.liveSessionLabel}
                  </span>
                  <span className="font-bold text-[#4ADE80]">
                    {livePending ? '…' : formatLiveElapsed(liveElapsedSeconds)}
                  </span>
                </div>
              )}

              {game.sessions.length > 0 ? (
                game.sessions.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between rounded-[14px] bg-white/[0.035] px-4 py-3 text-xs"
                  >
                    <span className="text-white/70">
                      {s.dateLabel} • {s.timeRange}
                    </span>
                    <span className="font-semibold text-white/95">
                      {formatDurationMinutes(s.durationMinutes)}
                    </span>
                  </div>
                ))
              ) : !isRunning ? (
                <div className="rounded-[14px] bg-white/[0.025] px-4 py-10 text-center text-xs text-white/40">
                  {t.noSessionsYet}
                  <br />
                  {t.noSessionsCta}
                </div>
              ) : null}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>

    {steamAch && (
      <SteamAchievementsModal
        open={achievementsOpen}
        t={t}
        game={game}
        steamAch={steamAch}
        onClose={() => setAchievementsOpen(false)}
      />
    )}
    </>
  );
}
