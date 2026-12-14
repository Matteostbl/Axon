import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { Game, SteamAchievement } from '../types/game';
import type { TranslationDict } from '../i18n/translations';
import { formatHours } from '../services/scannerService';
import { AchievementIcon, ChevronIcon, SearchIcon, WinCloseIcon } from './Icons';

interface SteamAchievementsModalProps {
  open: boolean;
  t: TranslationDict;
  game: Game;
  steamAch: NonNullable<Game['steamAchievements']>;
  onClose: () => void;
}

type AchFilter = 'all' | 'unlocked' | 'locked';
type AchSort = 'date' | 'rarest' | 'common' | 'alpha';

function parseFallbackDateTs(unlockedAt?: string): number {
  if (!unlockedAt) return 0;
  const m = unlockedAt.match(/^(\d{2})\.(\d{2})\.(\d{2})$/);
  if (!m) return 0;
  const day = Number(m[1]);
  const month = Number(m[2]) - 1;
  const year = 2000 + Number(m[3]);
  return Math.floor(new Date(year, month, day).getTime() / 1000);
}

function getEffectiveUnlockTs(ach: SteamAchievement): number {
  if (ach.unlockTimestamp && ach.unlockTimestamp > 0) return ach.unlockTimestamp;
  return parseFallbackDateTs(ach.unlockedAt);
}

function formatSteamUnlockDate(ach: SteamAchievement, isFr: boolean): string {
  if (ach.unlockTimestamp && ach.unlockTimestamp > 0) {
    const d = new Date(ach.unlockTimestamp * 1000);
    const datePart = d.toLocaleDateString(isFr ? 'fr-FR' : 'en-US', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
    const timePart = d.toLocaleTimeString(isFr ? 'fr-FR' : 'en-US', {
      hour: '2-digit',
      minute: '2-digit',
    });
    return `${datePart}, ${timePart}`;
  }
  const fallbackTs = parseFallbackDateTs(ach.unlockedAt);
  if (fallbackTs > 0) {
    return new Date(fallbackTs * 1000).toLocaleDateString(isFr ? 'fr-FR' : 'en-US', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  }
  return ach.unlockedAt || '';
}

function ModalAchievementIcon({ ach, isRare }: { ach: SteamAchievement; isRare: boolean }) {
  const [failed, setFailed] = useState(false);
  const src = ach.unlocked ? ach.iconUrl : ach.lockedIconUrl || ach.iconUrl;

  if (!src || failed) {
    return (
      <div className="flex h-[54px] w-[54px] shrink-0 items-center justify-center rounded-[12px] bg-white/[0.06] text-white/40">
        <AchievementIcon size={22} />
      </div>
    );
  }

  return (
    <div
      className={`relative h-[54px] w-[54px] shrink-0 overflow-hidden rounded-[12px] bg-[#07080B]/70 ${
        isRare && ach.unlocked ? 'shadow-[0_0_20px_-2px_rgba(var(--koma-accent-rgb),0.45)]' : ''
      }`}
    >
      <img
        src={src}
        alt={ach.name}
        loading="lazy"
        onError={() => setFailed(true)}
        className={`h-full w-full object-cover ${ach.unlocked ? '' : 'grayscale brightness-75'}`}
      />
    </div>
  );
}

export function SteamAchievementsModal({
  open,
  t,
  game,
  steamAch,
  onClose,
}: SteamAchievementsModalProps) {
  const [showGlobalStats, setShowGlobalStats] = useState(true);
  const [onlyRare, setOnlyRare] = useState(false);
  const [filter, setFilter] = useState<AchFilter>('all');
  const [sortBy, setSortBy] = useState<AchSort>('date');
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const isFr = t.achievements === 'Succès';
  const achPct =
    steamAch.totalCount > 0
      ? Math.round((steamAch.unlockedCount / steamAch.totalCount) * 100)
      : 0;
  const isPerfect100 =
    steamAch.totalCount > 0 && steamAch.unlockedCount >= steamAch.totalCount;

  const { unlockedItems, lockedItems } = useMemo(() => {
    const q = query.trim().toLowerCase();

    const filtered = steamAch.items.filter((ach) => {
      if (filter === 'unlocked' && !ach.unlocked) return false;
      if (filter === 'locked' && ach.unlocked) return false;
      if (onlyRare && !(ach.globalRarityPercent > 0 && ach.globalRarityPercent < 10)) {
        return false;
      }
      if (
        q &&
        !ach.name.toLowerCase().includes(q) &&
        !(ach.description || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });

    const sortItems = (arr: SteamAchievement[]) =>
      [...arr].sort((a, b) => {
        if (sortBy === 'date') {
          const diff = getEffectiveUnlockTs(b) - getEffectiveUnlockTs(a);
          if (diff !== 0) return diff;
          return (a.globalRarityPercent || 999) - (b.globalRarityPercent || 999);
        }
        if (sortBy === 'rarest') {
          const ra = a.globalRarityPercent > 0 ? a.globalRarityPercent : 999;
          const rb = b.globalRarityPercent > 0 ? b.globalRarityPercent : 999;
          return ra - rb;
        }
        if (sortBy === 'common') {
          return (b.globalRarityPercent || 0) - (a.globalRarityPercent || 0);
        }
        return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
      });

    return {
      unlockedItems: sortItems(filtered.filter((x) => x.unlocked)),
      lockedItems: sortItems(filtered.filter((x) => !x.unlocked)),
    };
  }, [steamAch.items, filter, onlyRare, query, sortBy]);

  const backdropSrc = game.heroUrl || game.heroFallbackUrl || game.coverUrl || '';
  const coverSrc = game.coverUrl || game.coverFallbackUrl || '';

  const renderRow = (ach: SteamAchievement) => {
    const isRare = ach.globalRarityPercent > 0 && ach.globalRarityPercent < 10;
    const pctClamped = Math.max(0, Math.min(100, ach.globalRarityPercent || 0));
    const dateStr = ach.unlocked ? formatSteamUnlockDate(ach, isFr) : '';

    return (
      <div
        key={ach.id}
        className={`relative flex items-center gap-4 overflow-hidden rounded-[16px] px-4 py-3.5 transition-colors ${
          ach.unlocked
            ? 'bg-white/[0.032] hover:bg-white/[0.055]'
            : 'bg-white/[0.02] opacity-65 hover:bg-white/[0.04]'
        }`}
      >
        {/* Steam-style subtle global rarity background bar */}
        {showGlobalStats && pctClamped > 0 && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 transition-all duration-500"
            style={{
              width: `${pctClamped}%`,
              background:
                isPerfect100 || (isRare && ach.unlocked)
                  ? 'linear-gradient(90deg, rgba(var(--koma-accent-rgb), 0.085) 0%, rgba(var(--koma-accent-rgb), 0.02) 100%)'
                  : 'linear-gradient(90deg, rgba(255, 255, 255, 0.045) 0%, rgba(255, 255, 255, 0.01) 100%)',
            }}
          />
        )}

        <div className="relative z-10 flex min-w-0 flex-1 items-center gap-4">
          <ModalAchievementIcon ach={ach} isRare={isRare} />

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[15px] font-bold text-white/95">{ach.name}</span>
              {isRare && ach.unlocked && (
                <span className="rounded-full bg-koma-accent/15 px-2 py-0.5 text-[10px] font-bold tracking-wide text-koma-gold">
                  {t.rare}
                </span>
              )}
            </div>
            {ach.description && (
              <p className="mt-0.5 text-[13px] leading-snug text-white/55">{ach.description}</p>
            )}
          </div>

          <div className="shrink-0 text-right">
            {ach.unlocked ? (
              <div className="text-xs font-medium text-white/55">
                {dateStr
                  ? `${t.achUnlockedPrefix} : ${dateStr}`
                  : t.steamAchievement}
              </div>
            ) : (
              <div className="text-xs font-medium text-white/35">{t.lockedAchievement}</div>
            )}

            {showGlobalStats && ach.globalRarityPercent > 0 && (
              <div
                className={`mt-1 text-[11.5px] font-semibold ${
                  isPerfect100 || (isRare && ach.unlocked)
                    ? 'text-koma-gold'
                    : ach.unlocked
                      ? 'text-koma-accent'
                      : 'text-white/40'
                }`}
              >
                {String(ach.globalRarityPercent).replace('.', ',')}% {t.achPlayersHave}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/78 p-5 backdrop-blur-md xl:p-8"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.965, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.975, y: 8 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="relative flex h-[86vh] w-full max-w-[960px] flex-col overflow-hidden rounded-[28px] bg-[#0D0E14] shadow-[0_36px_110px_rgba(0,0,0,0.9)]"
          >
            {/* 1. STEAM-INSPIRED ATMOSPHERIC HERO HEADER */}
            <div className="relative shrink-0 overflow-hidden px-7 pt-7 pb-6 xl:px-9">
              {backdropSrc && (
                <img
                  src={backdropSrc}
                  alt=""
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-32 blur-[32px] saturate-125"
                />
              )}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={{
                  background: isPerfect100
                    ? 'linear-gradient(180deg, rgba(32, 26, 18, 0.45) 0%, rgba(13, 14, 20, 0.96) 100%)'
                    : 'linear-gradient(180deg, rgba(13, 14, 20, 0.38) 0%, rgba(13, 14, 20, 0.96) 100%)',
                }}
              />

              {/* Top-right circular Close button */}
              <button
                type="button"
                onClick={onClose}
                className="absolute top-5 right-5 z-20 flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-white/[0.08] text-white/80 backdrop-blur-xl transition hover:bg-white/[0.16] hover:text-white"
              >
                <WinCloseIcon />
              </button>

              <div className="relative z-10 flex items-center gap-6 pr-12">
                {/* 2:3 Game Cover */}
                <div className="h-[136px] w-[91px] shrink-0 overflow-hidden rounded-[14px] bg-[#14161F] shadow-[0_18px_40px_rgba(0,0,0,0.65)]">
                  {coverSrc && (
                    <img
                      src={coverSrc}
                      alt={game.title}
                      className="h-full w-full object-cover"
                    />
                  )}
                </div>

                {/* Title, Meta & Steam Progress Bar */}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2.5">
                    {isPerfect100 && (
                      <AchievementIcon size={24} className="shrink-0 text-koma-gold" />
                    )}
                    <h2 className="truncate text-2xl font-extrabold tracking-tight text-white/95 xl:text-[28px]">
                      {game.title}
                    </h2>
                  </div>

                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-white/55">
                    <span>
                      {t.achievements} :{' '}
                      <strong className={isPerfect100 ? 'text-koma-gold' : 'text-white/90'}>
                        {steamAch.unlockedCount}/{steamAch.totalCount}
                      </strong>
                    </span>
                    <span className="text-white/25">·</span>
                    <span>
                      {t.totalPlaytime} :{' '}
                      <strong className="text-white/85">{formatHours(game.playtimeHours)}</strong>
                    </span>
                  </div>

                  {/* Steam-style Progress Container */}
                  <div className="mt-4 rounded-[16px] bg-[#07080B]/58 px-5 py-3.5 backdrop-blur-xl">
                    <div className="mb-2 flex items-center justify-between text-xs">
                      <span className="font-semibold text-white/90">
                        {steamAch.unlockedCount}/{steamAch.totalCount} {t.achUnlockedCountLabel}{' '}
                        <span className={isPerfect100 ? 'text-koma-gold' : 'text-white/50'}>
                          ({achPct} %)
                        </span>
                      </span>
                      {isPerfect100 && (
                        <span className="rounded-full bg-koma-accent/15 px-2.5 py-0.5 text-[10.5px] font-bold text-koma-gold">
                          100 %
                        </span>
                      )}
                    </div>
                    <div
                      className={`h-[8px] w-full overflow-hidden rounded-full ${
                        isPerfect100 ? 'bg-koma-accent/18' : 'bg-white/[0.09]'
                      }`}
                    >
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${achPct}%`,
                          background: isPerfect100
                            ? 'linear-gradient(90deg, var(--koma-accent-deep) 0%, var(--koma-accent-light) 55%, var(--koma-accent) 100%)'
                            : 'var(--koma-accent)',
                        }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* 2. STEAM CONTROLS BAR (Global Stats Toggle + Rare Toggle + Filter + Sort + Search) */}
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 bg-[#0A0B10]/70 px-7 py-3.5 xl:px-9">
              <div className="flex flex-wrap items-center gap-5">
                {/* Toggle: Show Global Stats */}
                <button
                  type="button"
                  onClick={() => setShowGlobalStats((v) => !v)}
                  className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-white/75 transition hover:text-white"
                >
                  <span>{t.achShowGlobalStats}</span>
                  <span
                    className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                      showGlobalStats ? 'bg-koma-accent' : 'bg-white/[0.14]'
                    }`}
                  >
                    <span
                      className={`h-3.5 w-3.5 rounded-full bg-[#07080B] transition-transform ${
                        showGlobalStats ? 'translate-x-[18px]' : 'translate-x-[3px]'
                      }`}
                    />
                  </span>
                </button>

                {/* Toggle: Rare only */}
                <button
                  type="button"
                  onClick={() => setOnlyRare((v) => !v)}
                  className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-white/75 transition hover:text-white"
                >
                  <span>{t.achRareOnly}</span>
                  <span
                    className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                      onlyRare ? 'bg-koma-accent' : 'bg-white/[0.14]'
                    }`}
                  >
                    <span
                      className={`h-3.5 w-3.5 rounded-full bg-[#07080B] transition-transform ${
                        onlyRare ? 'translate-x-[18px]' : 'translate-x-[3px]'
                      }`}
                    />
                  </span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {/* Filter Select */}
                <div className="relative">
                  <select
                    value={filter}
                    onChange={(e) => setFilter(e.target.value as AchFilter)}
                    className="h-9 cursor-pointer appearance-none rounded-[10px] bg-white/[0.06] pr-8 pl-3 text-xs font-medium text-white/90 outline-none transition hover:bg-white/[0.1]"
                  >
                    <option value="all" className="bg-[#121318] text-white">
                      {t.achFilterAll}
                    </option>
                    <option value="unlocked" className="bg-[#121318] text-white">
                      {t.achFilterUnlocked}
                    </option>
                    <option value="locked" className="bg-[#121318] text-white">
                      {t.achFilterLocked}
                    </option>
                  </select>
                  <ChevronIcon
                    size={13}
                    direction="down"
                    className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-white/50"
                  />
                </div>

                {/* Sort Select */}
                <div className="relative">
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as AchSort)}
                    className="h-9 cursor-pointer appearance-none rounded-[10px] bg-white/[0.06] pr-8 pl-3 text-xs font-medium text-white/90 outline-none transition hover:bg-white/[0.1]"
                  >
                    <option value="date" className="bg-[#121318] text-white">
                      {t.achSortDate}
                    </option>
                    <option value="rarest" className="bg-[#121318] text-white">
                      {t.achSortRarest}
                    </option>
                    <option value="common" className="bg-[#121318] text-white">
                      {t.achSortCommon}
                    </option>
                    <option value="alpha" className="bg-[#121318] text-white">
                      {t.achSortAlpha}
                    </option>
                  </select>
                  <ChevronIcon
                    size={13}
                    direction="down"
                    className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-white/50"
                  />
                </div>

                {/* Search Box */}
                <div className="flex h-9 w-[190px] items-center gap-2 rounded-[10px] bg-[#07080B]/75 px-3">
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={t.achSearchPlaceholder}
                    className="w-full bg-transparent text-xs text-white/90 placeholder-white/35 outline-none"
                  />
                  <SearchIcon size={13} className="shrink-0 text-white/40" />
                </div>
              </div>
            </div>

            {/* 3. GROUPED STEAM ACHIEVEMENTS LIST */}
            <div className="flex-1 space-y-6 overflow-y-auto px-7 py-5 xl:px-9">
              {unlockedItems.length > 0 && (
                <section>
                  <div className="mb-3 text-[11px] font-bold tracking-[0.1em] text-white/45">
                    {t.achSectionUnlocked} ({unlockedItems.length})
                  </div>
                  <div className="space-y-2">{unlockedItems.map(renderRow)}</div>
                </section>
              )}

              {lockedItems.length > 0 && (
                <section>
                  <div className="mb-3 text-[11px] font-bold tracking-[0.1em] text-white/40">
                    {t.achSectionLocked} ({lockedItems.length})
                  </div>
                  <div className="space-y-2">{lockedItems.map(renderRow)}</div>
                </section>
              )}

              {unlockedItems.length === 0 && lockedItems.length === 0 && (
                <div className="rounded-[16px] bg-white/[0.025] py-14 text-center text-xs text-white/40">
                  {t.achNoMatch}
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
