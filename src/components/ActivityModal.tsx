import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { Game } from '../types/game';
import type { RecentActivitySummary } from '../types/electron';
import type { TranslationDict } from '../i18n/translations';
import { ClockFilledIcon, WinCloseIcon } from './Icons';

interface ActivityModalProps {
  open: boolean;
  t: TranslationDict;
  language: 'fr' | 'en';
  games: Game[];
  onSelectGame: (game: Game) => void;
  onClose: () => void;
}

const WEEKDAYS_FR = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
const WEEKDAYS_EN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function formatSecondsCompact(sec: number): string {
  if (!sec || sec < 60) return sec > 0 ? '< 1 min' : '0 min';
  const totalMin = Math.round(sec / 60);
  if (totalMin < 60) return `${totalMin} min`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${h}h`;
}

export function ActivityModal({
  open,
  t,
  language,
  games,
  onSelectGame,
  onClose,
}: ActivityModalProps) {
  const [summary, setSummary] = useState<RecentActivitySummary | null>(null);
  const [hoveredDay, setHoveredDay] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    void window.komaWindow?.wrappedActivity?.().then((res) => {
      if (active && res) setSummary(res);
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      active = false;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  const weekdays = language === 'fr' ? WEEKDAYS_FR : WEEKDAYS_EN;
  const maxDaySec = summary
    ? Math.max(60, ...summary.last7Days.map((d) => d.totalSeconds || 0))
    : 60;

  const gameById = new Map(games.map((g) => [g.id, g]));

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
        >
          <motion.div
            initial={{ opacity: 0, y: 14, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.985 }}
            transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[86vh] w-full max-w-[740px] flex-col overflow-hidden rounded-[26px] bg-[#111319] shadow-[0_32px_90px_rgba(0,0,0,0.88)]"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-7 pt-6 pb-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-[13px] bg-koma-accent/12 text-koma-accent">
                  <ClockFilledIcon size={18} />
                </div>
                <div>
                  <h2 className="text-lg font-bold tracking-tight text-white/95">
                    {t.activityModalTitle}
                  </h2>
                  <p className="text-xs text-white/45">
                    {summary
                      ? new Date(summary.year, summary.month - 1, 1).toLocaleDateString(
                          language === 'fr' ? 'fr-FR' : 'en-US',
                          { month: 'long', year: 'numeric' }
                        )
                      : '—'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-white/[0.05] text-white/70 transition hover:bg-white/[0.12] hover:text-white"
              >
                <WinCloseIcon />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 space-y-5 overflow-y-auto px-7 pb-7">
              {/* KPI Strip */}
              <div className="grid grid-cols-4 gap-3">
                <div className="rounded-[18px] bg-white/[0.04] p-4">
                  <div className="text-[10px] font-semibold tracking-[0.1em] text-white/45">
                    {t.activityLast7Days}
                  </div>
                  <div className="mt-1.5 text-2xl font-bold text-white/95">
                    {formatSecondsCompact(summary?.last7TotalSeconds ?? 0)}
                  </div>
                </div>
                <div className="rounded-[18px] bg-white/[0.04] p-4">
                  <div className="text-[10px] font-semibold tracking-[0.1em] text-white/45">
                    {t.activityThisMonth}
                  </div>
                  <div className="mt-1.5 text-2xl font-bold text-white/95">
                    {formatSecondsCompact(summary?.monthTotalSeconds ?? 0)}
                  </div>
                </div>
                <div className="rounded-[18px] bg-white/[0.04] p-4">
                  <div className="text-[10px] font-semibold tracking-[0.1em] text-white/45">
                    {t.activityActiveDays}
                  </div>
                  <div className="mt-1.5 text-2xl font-bold text-white/95">
                    {summary?.monthActiveDays ?? 0}
                  </div>
                </div>
                <div className="rounded-[18px] bg-koma-accent/[0.08] p-4">
                  <div className="text-[10px] font-semibold tracking-[0.1em] text-koma-accent/80">
                    {t.activityStreak}
                  </div>
                  <div className="mt-1.5 text-2xl font-bold text-koma-accent">
                    {summary?.currentStreakDays ?? 0}{' '}
                    <span className="text-xs font-semibold text-koma-accent/75">
                      {language === 'fr' ? 'j' : 'd'}
                    </span>
                  </div>
                </div>
              </div>

              {/* 7-Day Daily Bar Chart */}
              <div className="rounded-[20px] bg-white/[0.035] p-5">
                <div className="mb-4 flex items-center justify-between">
                  <span className="text-[11px] font-semibold tracking-[0.1em] text-white/45">
                    {t.activityLast7Days}
                  </span>
                  <span className="text-xs text-white/55">
                    {(() => {
                      const activeDay = summary?.last7Days.find((d) => d.dateKey === hoveredDay);
                      if (!activeDay) {
                        return `${summary?.last7TotalSessions ?? 0} ${t.activitySessions.toLowerCase()}`;
                      }
                      return `${formatSecondsCompact(activeDay.totalSeconds)}${
                        activeDay.topGameTitle ? ` · ${activeDay.topGameTitle}` : ''
                      }`;
                    })()}
                  </span>
                </div>

                <div className="grid h-[126px] grid-cols-7 items-end gap-3">
                  {(summary?.last7Days ?? []).map((day, idx) => {
                    const pct =
                      day.totalSeconds > 0
                        ? Math.max(10, Math.round((day.totalSeconds / maxDaySec) * 100))
                        : 4;
                    const isToday = idx === 6;
                    const isHovered = hoveredDay === day.dateKey;
                    return (
                      <div
                        key={day.dateKey}
                        onMouseEnter={() => setHoveredDay(day.dateKey)}
                        onMouseLeave={() => setHoveredDay(null)}
                        className="flex h-full cursor-default flex-col items-center justify-end gap-2"
                      >
                        <div className="flex w-full flex-1 items-end">
                          <motion.div
                            initial={{ height: '4%' }}
                            animate={{ height: `${pct}%` }}
                            transition={{
                              duration: 0.45,
                              delay: idx * 0.035,
                              ease: [0.16, 1, 0.3, 1],
                            }}
                            style={{
                              background:
                                day.totalSeconds > 0 && (isToday || isHovered)
                                  ? 'var(--koma-gradient)'
                                  : undefined,
                            }}
                            className={`w-full rounded-[8px] transition-colors ${
                              day.totalSeconds <= 0
                                ? 'bg-white/[0.06]'
                                : isToday || isHovered
                                  ? ''
                                  : 'bg-white/[0.26]'
                            }`}
                          />
                        </div>
                        <div className="text-center">
                          <div
                            className={`text-[11px] font-semibold ${
                              isToday ? 'text-koma-accent' : 'text-white/65'
                            }`}
                          >
                            {weekdays[day.weekdayIndex]}
                          </div>
                          <div className="text-[10px] text-white/35">{day.dayNumber}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Top Games of the Month */}
              <div className="rounded-[20px] bg-white/[0.035] p-5">
                <div className="mb-3.5 text-[11px] font-semibold tracking-[0.1em] text-white/45">
                  {t.activityTopMonth}
                </div>

                {summary && summary.topMonthGames.length > 0 ? (
                  <div className="space-y-2.5">
                    {summary.topMonthGames.map((item) => {
                      const matched = gameById.get(item.gameId);
                      return (
                        <button
                          key={item.gameId}
                          type="button"
                          onClick={() => {
                            if (matched) {
                              onSelectGame(matched);
                              onClose();
                            }
                          }}
                          className="flex w-full cursor-pointer items-center gap-3.5 rounded-[14px] bg-[#07080B]/45 p-2.5 text-left transition hover:bg-white/[0.06]"
                        >
                          {matched?.coverUrl ? (
                            <img
                              src={matched.coverUrl}
                              alt=""
                              className="h-11 w-8 shrink-0 rounded-[7px] object-cover"
                            />
                          ) : (
                            <div className="flex h-11 w-8 shrink-0 items-center justify-center rounded-[7px] bg-white/[0.08] text-xs font-bold text-white/55">
                              {item.title.slice(0, 1).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-3">
                              <span className="truncate text-xs font-semibold text-white/95">
                                {item.title}
                              </span>
                              <span className="shrink-0 text-xs font-bold text-white/90">
                                {formatSecondsCompact(item.totalSeconds)}
                              </span>
                            </div>
                            <div className="mt-1.5 h-[4px] w-full overflow-hidden rounded-full bg-white/[0.07]">
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${Math.max(4, item.sharePercent)}%`,
                                  background: 'var(--koma-gradient)',
                                }}
                              />
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="rounded-[14px] bg-[#07080B]/40 px-4 py-6 text-center text-xs text-white/45">
                    {t.activityEmpty}
                  </div>
                )}
              </div>

              {/* Wrapped Archive Footer Note */}
              <div className="flex items-center justify-between rounded-[14px] bg-white/[0.025] px-4 py-2.5 text-[11px] text-white/45">
                <span>{t.activityWrappedHint}</span>
                {summary && (
                  <span className="shrink-0 font-semibold text-koma-accent">
                    {summary.totalDaysArchived} {language === 'fr' ? 'j archivés' : 'd archived'}
                  </span>
                )}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
