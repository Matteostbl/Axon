import { memo, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import type { Game, Platform } from '../types/game';
import type { RecentActivitySummary, WrappedYearReport } from '../types/electron';
import type { TranslationDict } from '../i18n/translations';
import { isNonSoloGame } from '../data/mockGames';
import { formatHours } from '../services/scannerService';
import { AchievementIcon, BarChartIcon, ClockFilledIcon, FlameIcon } from '../components/Icons';

type StatsPeriod = 'week' | 'month' | 'year' | 'alltime';

interface DesktopStatsProps {
  t: TranslationDict;
  language: 'fr' | 'en';
  games: Game[];
  onSelectGame: (game: Game) => void;
}

const WEEKDAYS_FR = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
const WEEKDAYS_EN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const WEEKDAYS_LONG_FR = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
const WEEKDAYS_LONG_EN = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MONTHS_SHORT_FR = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc'];
const MONTHS_SHORT_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const PLATFORM_META: Record<string, { label: string; color: string }> = {
  steam: { label: 'Steam', color: '#66C0F4' },
  riot: { label: 'Riot Games', color: '#F43F5E' },
  epic: { label: 'Epic Games', color: '#E2E8F0' },
  rockstar: { label: 'Rockstar', color: '#F59E0B' },
  gog: { label: 'GOG', color: '#C084FC' },
  xbox: { label: 'Xbox / PC', color: '#22C55E' },
  ubisoft: { label: 'Ubisoft', color: '#38BDF8' },
  ea: { label: 'EA App', color: '#FB7185' },
  local: { label: 'Local / PC', color: '#9474FD' },
  emulator: { label: 'Émulateur', color: '#2DD4BF' },
};

function formatSecondsHuman(sec: number, compact = false): string {
  if (!sec || sec <= 0) return '0 min';
  if (sec < 60) return '< 1 min';
  const totalMin = Math.round(sec / 60);
  if (totalMin < 60) return `${totalMin} min`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (compact && h >= 100) return `${h.toLocaleString('fr-FR')} h`;
  return m > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${h}h`;
}

function formatDiskBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 Go';
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1024) return `${(gb / 1024).toFixed(2).replace('.', ',')} To`;
  return `${Math.round(gb).toLocaleString('fr-FR')} Go`;
}

function formatDateKeyReadable(dateKey: string, language: 'fr' | 'en'): string {
  const parts = dateKey.split('-').map(Number);
  if (parts.length !== 3) return dateKey;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return d.toLocaleDateString(language === 'fr' ? 'fr-FR' : 'en-US', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function getArchetypeCopy(
  archetype: WrappedYearReport['playerArchetype'] | undefined,
  language: 'fr' | 'en'
): { title: string; subtitle: string } {
  const fr = language === 'fr';
  switch (archetype) {
    case 'night_owl':
      return {
        title: fr ? 'Oiseau de nuit' : 'Night Owl',
        subtitle: fr ? 'Pic d’activité entre 23h et 5h' : 'Peak gaming between 11 PM & 5 AM',
      };
    case 'evening_gamer':
      return {
        title: fr ? 'Joueur du soir' : 'Evening Gamer',
        subtitle: fr ? 'Tes sessions brillent entre 18h et 23h' : 'Your prime sessions happen 6 PM – 11 PM',
      };
    case 'afternoon_player':
      return {
        title: fr ? 'Session d’après-midi' : 'Afternoon Player',
        subtitle: fr ? 'Actif surtout entre 12h et 18h' : 'Most active between 12 PM & 6 PM',
      };
    case 'early_bird':
      return {
        title: fr ? 'Lève-tôt' : 'Early Bird',
        subtitle: fr ? 'Tu lances tes parties dès le matin' : 'Morning gaming sessions lead the way',
      };
    default:
      return {
        title: fr ? 'Rythme équilibré' : 'Balanced Rhythm',
        subtitle: fr ? 'Tes horaires s’affinent à chaque session' : 'Patterns sharpen with every session',
      };
  }
}

interface HeatmapCell {
  dateKey: string;
  monthIndex: number;
  dayOfMonth: number;
  seconds: number;
  sessions: number;
  topGameId: string | null;
  inYear: boolean;
}

function buildYearHeatmapWeeks(
  year: number,
  daily: WrappedYearReport['dailyHeatmap'] | undefined
): { weeks: HeatmapCell[][]; monthCols: { month: number; col: number }[] } {
  const jan1 = new Date(year, 0, 1);
  const dec31 = new Date(year, 11, 31);
  const startOffset = (jan1.getDay() + 6) % 7; // Monday = 0
  const startDate = new Date(year, 0, 1 - startOffset);

  const weeks: HeatmapCell[][] = [];
  const monthCols: { month: number; col: number }[] = [];
  const seenMonths = new Set<number>();

  let cursor = new Date(startDate);
  let colIdx = 0;

  while (cursor <= dec31 || cursor.getDay() !== 1) {
    const col: HeatmapCell[] = [];
    for (let row = 0; row < 7; row++) {
      const y = cursor.getFullYear();
      const m = cursor.getMonth();
      const d = cursor.getDate();
      const inYear = y === year;
      const dateKey = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const rec = inYear ? daily?.[dateKey] : undefined;

      if (inYear && !seenMonths.has(m) && d <= 7) {
        seenMonths.add(m);
        monthCols.push({ month: m, col: colIdx });
      }

      let topGameId: string | null = null;
      let topSec = 0;
      if (rec?.games) {
        for (const [gid, sec] of Object.entries(rec.games)) {
          if (sec > topSec) {
            topSec = sec;
            topGameId = gid;
          }
        }
      }

      col.push({
        dateKey,
        monthIndex: m,
        dayOfMonth: d,
        seconds: rec?.totalSeconds || 0,
        sessions: rec?.sessions || 0,
        topGameId,
        inYear,
      });

      cursor.setDate(cursor.getDate() + 1);
    }
    weeks.push(col);
    colIdx++;
    if (colIdx > 54) break;
  }

  return { weeks, monthCols };
}

export const DesktopStats = memo(function DesktopStats({
  t,
  language,
  games,
  onSelectGame,
}: DesktopStatsProps) {
  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [period, setPeriod] = useState<StatsPeriod>('week');

  const [activity, setActivity] = useState<RecentActivitySummary | null>(null);
  const [yearReport, setYearReport] = useState<WrappedYearReport | null>(null);
  const [hoveredBarKey, setHoveredBarKey] = useState<string | null>(null);
  const [hoveredHeatCell, setHoveredHeatCell] = useState<HeatmapCell | null>(null);
  const [hoveredHour, setHoveredHour] = useState<number | null>(null);
  const [topListMode, setTopListMode] = useState<'period' | 'alltime'>('period');

  // Load real backend analytics from wrapped-history.json
  useEffect(() => {
    let active = true;
    void window.komaWindow?.wrappedActivity?.().then((res) => {
      if (!active || !res) return;
      setActivity(res);
    });
    return () => {
      active = false;
    };
  }, [games.length]);

  useEffect(() => {
    let active = true;
    void window.komaWindow?.wrappedReport?.(selectedYear).then((rep) => {
      if (active && rep) setYearReport(rep);
    });
    return () => {
      active = false;
    };
  }, [selectedYear, games.length]);

  const fr = language === 'fr';
  const weekdays = fr ? WEEKDAYS_FR : WEEKDAYS_EN;
  const weekdaysLong = fr ? WEEKDAYS_LONG_FR : WEEKDAYS_LONG_EN;
  const monthsShort = fr ? MONTHS_SHORT_FR : MONTHS_SHORT_EN;

  const gameById = useMemo(() => new Map(games.map((g) => [g.id, g])), [games]);

  // Comprehensive Library Big-Data Aggregates
  const libraryStats = useMemo(() => {
    const visible = games.filter((g) => !g.isHidden);
    const totalGames = visible.length;
    const installedGames = visible.filter((g) => g.installed);
    const favoriteGames = visible.filter((g) => g.isFavorite);
    const playedGames = visible.filter((g) => g.playtimeHours > 0);
    const unplayedGames = visible.filter((g) => g.playtimeHours <= 0);

    const totalHoursAllTime = visible.reduce((acc, g) => acc + (g.playtimeHours || 0), 0);
    const totalDaysEquiv = totalHoursAllTime / 24;
    const totalInstalledBytes = installedGames.reduce((acc, g) => acc + (g.sizeBytes || 0), 0);

    // Solo vs Multiplayer split
    let soloHours = 0;
    let multiHours = 0;
    let soloCount = 0;
    let multiCount = 0;
    for (const g of visible) {
      if (isNonSoloGame(g)) {
        multiHours += g.playtimeHours || 0;
        multiCount++;
      } else {
        soloHours += g.playtimeHours || 0;
        soloCount++;
      }
    }

    // Platform breakdown (hours + count)
    const platMap = new Map<Platform, { platform: Platform; hours: number; count: number; installedCount: number }>();
    for (const g of visible) {
      const cur = platMap.get(g.platform) ?? {
        platform: g.platform,
        hours: 0,
        count: 0,
        installedCount: 0,
      };
      cur.hours += g.playtimeHours || 0;
      cur.count += 1;
      if (g.installed) cur.installedCount += 1;
      platMap.set(g.platform, cur);
    }
    const platforms = Array.from(platMap.values()).sort(
      (a, b) => b.hours - a.hours || b.count - a.count
    );

    // Steam Achievements & 100% Platinums
    let totalAchUnlocked = 0;
    let totalAchPossible = 0;
    let gamesWithAch = 0;
    let completionSum = 0;
    const perfectGames: Game[] = [];

    for (const g of visible) {
      const ach = g.steamAchievements;
      if (ach && ach.totalCount > 0) {
        totalAchUnlocked += ach.unlockedCount;
        totalAchPossible += ach.totalCount;
        gamesWithAch++;
        const pct = Math.min(100, (ach.unlockedCount / ach.totalCount) * 100);
        completionSum += pct;
        if (ach.unlockedCount >= ach.totalCount) {
          perfectGames.push(g);
        }
      }
    }
    perfectGames.sort((a, b) => (b.playtimeHours || 0) - (a.playtimeHours || 0));

    // Top All-Time Games
    const topAllTime = [...visible]
      .filter((g) => g.playtimeHours > 0)
      .sort((a, b) => b.playtimeHours - a.playtimeHours);

    const avgSessionAll = (() => {
      const withAvg = visible.filter((g) => g.avgSessionMinutes > 0);
      if (withAvg.length === 0) return 0;
      return Math.round(withAvg.reduce((a, g) => a + g.avgSessionMinutes, 0) / withAvg.length);
    })();

    return {
      totalGames,
      installedCount: installedGames.length,
      favoriteCount: favoriteGames.length,
      playedCount: playedGames.length,
      unplayedCount: unplayedGames.length,
      backlogPlayedPct: totalGames > 0 ? Math.round((playedGames.length / totalGames) * 100) : 0,
      totalHoursAllTime,
      totalDaysEquiv,
      totalInstalledBytes,
      soloHours,
      multiHours,
      soloCount,
      multiCount,
      platforms,
      totalAchUnlocked,
      totalAchPossible,
      gamesWithAch,
      avgCompletionPct: gamesWithAch > 0 ? Math.round(completionSum / gamesWithAch) : 0,
      perfectGames,
      topAllTime,
      avgSessionAll,
    };
  }, [games]);

  // Week-over-week growth calculation
  const weekDelta = useMemo(() => {
    const cur = activity?.last7TotalSeconds ?? 0;
    const prev = activity?.previous7TotalSeconds ?? 0;
    if (prev <= 0) return cur > 0 ? { label: fr ? 'Nouveau' : 'New', positive: true } : null;
    const pct = Math.round(((cur - prev) / prev) * 100);
    return {
      label: `${pct >= 0 ? '+' : ''}${pct}%`,
      positive: pct >= 0,
    };
  }, [activity, fr]);

  // Heatmap grid for selected year
  const heatmap = useMemo(
    () => buildYearHeatmapWeeks(selectedYear, yearReport?.dailyHeatmap),
    [selectedYear, yearReport]
  );

  const heatmapMaxSec = useMemo(() => {
    let m = 1800; // min scale 30 min so short sessions still show nicely
    for (const col of heatmap.weeks) {
      for (const c of col) {
        if (c.seconds > m) m = c.seconds;
      }
    }
    return m;
  }, [heatmap]);

  const getHeatColor = (sec: number, inYear: boolean): string => {
    if (!inYear) return 'transparent';
    if (sec <= 0) return 'rgba(255,255,255,0.045)';
    const ratio = sec / heatmapMaxSec;
    if (ratio < 0.25) return 'rgba(var(--koma-accent-rgb), 0.26)';
    if (ratio < 0.5) return 'rgba(var(--koma-accent-rgb), 0.48)';
    if (ratio < 0.78) return 'rgba(var(--koma-accent-rgb), 0.75)';
    return 'rgba(var(--koma-accent-rgb), 1)';
  };

  // Weekday & Hourly profiles
  const weekdayTotals = yearReport?.weekdayBreakdown ?? [0, 0, 0, 0, 0, 0, 0];
  const weekdaySum = weekdayTotals.reduce((a, b) => a + b, 0);
  const weekdayMax = Math.max(60, ...weekdayTotals);
  const topWeekdayIdx = weekdaySum > 0 ? weekdayTotals.indexOf(Math.max(...weekdayTotals)) : -1;

  const hourlyTotals = yearReport?.hourlyProfile ?? Array.from({ length: 24 }, () => 0);
  const hourlySum = hourlyTotals.reduce((a, b) => a + b, 0);
  const hourlyMax = Math.max(60, ...hourlyTotals);
  const peakHour = hourlySum > 0 ? hourlyTotals.indexOf(Math.max(...hourlyTotals)) : -1;

  const archetype = getArchetypeCopy(yearReport?.playerArchetype, language);

  // Available years list
  const availableYears = useMemo(() => {
    const set = new Set<number>([currentYear, ...(activity?.availableYears ?? [])]);
    return Array.from(set).sort((a, b) => b - a);
  }, [activity, currentYear]);

  // Period-specific Top Games list (with clean fallback to All-Time when toggled or period is empty)
  const periodTopGames = useMemo(() => {
    if (topListMode === 'alltime' || period === 'alltime') {
      const denom = Math.max(0.1, libraryStats.totalHoursAllTime);
      return {
        isAllTime: true,
        items: libraryStats.topAllTime.slice(0, 8).map((g) => ({
          gameId: g.id,
          title: g.title,
          platform: g.platform,
          seconds: Math.round(g.playtimeHours * 3600),
          sharePercent: Math.round((g.playtimeHours / denom) * 1000) / 10,
          sessions: g.sessions?.length || 0,
        })),
      };
    }
    if (period === 'week') {
      const list = activity?.topLast7Games ?? [];
      return {
        isAllTime: false,
        items: list.slice(0, 8).map((x) => ({
          gameId: x.gameId,
          title: x.title,
          platform: x.platform,
          seconds: x.totalSeconds,
          sharePercent: x.sharePercent,
          sessions: 0,
        })),
      };
    }
    if (period === 'month') {
      const list = activity?.topLast30Games ?? activity?.topMonthGames ?? [];
      return {
        isAllTime: false,
        items: list.slice(0, 8).map((x) => ({
          gameId: x.gameId,
          title: x.title,
          platform: x.platform,
          seconds: x.totalSeconds,
          sharePercent: x.sharePercent,
          sessions: 0,
        })),
      };
    }
    // year
    return {
      isAllTime: false,
      items: (yearReport?.topGames ?? []).slice(0, 8).map((x) => ({
        gameId: x.gameId,
        title: x.title,
        platform: x.platform,
        seconds: x.totalSeconds,
        sharePercent: x.sharePercent,
        sessions: x.sessions,
      })),
    };
  }, [topListMode, period, libraryStats, activity, yearReport]);

  const activeAvgSessionSeconds =
    yearReport?.averageSessionSeconds && yearReport.averageSessionSeconds > 0
      ? yearReport.averageSessionSeconds
      : libraryStats.avgSessionAll * 60;

  return (
    <div className="relative flex h-full flex-1 flex-col overflow-hidden">
      <div className="relative z-10 mt-[84px] flex flex-1 flex-col overflow-y-auto px-[36px] pt-[12px] pb-[44px] xl:px-[48px]">
        <div className="mx-auto w-full max-w-[1440px] space-y-6">
          {/* Header Row: Title + Period Switcher + Year Picker */}
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-[28px] font-extrabold tracking-tight text-white/95">
                  {t.statsTitle}
                </h1>
                {(activity?.currentStreakDays ?? 0) > 0 && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-koma-accent/15 px-3 py-1 text-xs font-bold text-koma-accent">
                    <FlameIcon size={13} />
                    <span>
                      {activity!.currentStreakDays}{' '}
                      {fr
                        ? activity!.currentStreakDays > 1
                          ? 'jours de suite'
                          : 'jour'
                        : activity!.currentStreakDays > 1
                          ? 'day streak'
                          : 'day'}
                    </span>
                  </span>
                )}
              </div>
              <p className="mt-1 text-[13px] text-white/48">
                {fr
                  ? `${libraryStats.totalGames} jeux suivis · ${formatHours(libraryStats.totalHoursAllTime)} cumulées · ${libraryStats.perfectGames.length} platines`
                  : `${libraryStats.totalGames} tracked games · ${formatHours(libraryStats.totalHoursAllTime)} total · ${libraryStats.perfectGames.length} platinums`}
              </p>
            </div>

            {/* Interactive Period Segmented Control + Year Selector */}
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-1 rounded-[15px] bg-white/[0.045] p-1 backdrop-blur-md">
                {(
                  [
                    { id: 'week', label: t.statsPeriodWeek },
                    { id: 'month', label: t.statsPeriodMonth },
                    { id: 'year', label: `${t.statsPeriodYear} (${selectedYear})` },
                    { id: 'alltime', label: t.statsPeriodAllTime },
                  ] as { id: StatsPeriod; label: string }[]
                ).map((tab) => {
                  const active = period === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setPeriod(tab.id);
                        setTopListMode(tab.id === 'alltime' ? 'alltime' : 'period');
                        setHoveredBarKey(null);
                      }}
                      className={`relative cursor-pointer rounded-[11px] px-3.5 py-2 text-xs font-semibold transition-colors ${
                        active ? 'text-white' : 'text-white/55 hover:text-white/85'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="axon-stats-period-pill"
                          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                          className="pointer-events-none absolute inset-0 rounded-[11px] bg-white/[0.12]"
                        />
                      )}
                      <span className="relative z-10">{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              {availableYears.length > 1 && (
                <select
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(Number(e.target.value))}
                  className="h-[38px] cursor-pointer rounded-[12px] bg-white/[0.05] px-3 text-xs font-semibold text-white/90 outline-none transition hover:bg-white/[0.1]"
                >
                  {availableYears.map((y) => (
                    <option key={y} value={y} className="bg-[#16171B] text-white">
                      {y}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {/* ROW 1: 4 Hero Big-Data KPI Cards (Click any card to focus that period!) */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {/* KPI 1: This Week (7 Days) */}
            <button
              type="button"
              onClick={() => {
                setPeriod('week');
                setTopListMode('period');
              }}
              className={`group relative cursor-pointer overflow-hidden rounded-[22px] p-5 text-left transition ${
                period === 'week'
                  ? 'bg-koma-accent/[0.15]'
                  : 'bg-white/[0.035] hover:bg-white/[0.06]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold tracking-[0.09em] text-white/48">
                  {fr ? 'Cette semaine (7j)' : 'This Week (7d)'}
                </span>
                {weekDelta && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      weekDelta.positive
                        ? 'bg-[#4ADE80]/15 text-[#4ADE80]'
                        : 'bg-rose-500/15 text-rose-300'
                    }`}
                  >
                    {weekDelta.label}
                  </span>
                )}
              </div>
              <div className="mt-2.5 text-[32px] leading-none font-extrabold tracking-tight text-white/95">
                {formatSecondsHuman(activity?.last7TotalSeconds ?? 0)}
              </div>
              <div className="mt-2.5 flex items-center gap-2 text-xs text-white/48">
                <span>
                  {activity?.last7TotalSessions ?? 0}{' '}
                  {fr ? 'sessions' : 'sessions'}
                </span>
                <span>·</span>
                <span>
                  {fr ? 'Ø ' : 'Avg '}
                  {formatSecondsHuman(Math.round((activity?.last7TotalSeconds ?? 0) / 7))}
                  /{fr ? 'j' : 'd'}
                </span>
              </div>
            </button>

            {/* KPI 2: Last 30 Days */}
            <button
              type="button"
              onClick={() => {
                setPeriod('month');
                setTopListMode('period');
              }}
              className={`group relative cursor-pointer overflow-hidden rounded-[22px] p-5 text-left transition ${
                period === 'month'
                  ? 'bg-koma-accent/[0.15]'
                  : 'bg-white/[0.035] hover:bg-white/[0.06]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold tracking-[0.09em] text-white/48">
                  {fr ? '30 derniers jours' : 'Last 30 Days'}
                </span>
                <span className="rounded-full bg-white/[0.06] px-2 py-0.5 text-[10px] font-semibold text-white/65">
                  {activity?.monthActiveDays ?? 0} {fr ? 'j actifs' : 'active d'}
                </span>
              </div>
              <div className="mt-2.5 text-[32px] leading-none font-extrabold tracking-tight text-white/95">
                {formatSecondsHuman(activity?.last30TotalSeconds ?? activity?.monthTotalSeconds ?? 0)}
              </div>
              <div className="mt-2.5 flex items-center gap-2 text-xs text-white/48">
                <span>
                  {activity?.last30TotalSessions ?? activity?.monthTotalSessions ?? 0}{' '}
                  {fr ? 'sessions' : 'sessions'}
                </span>
                <span>·</span>
                <span>
                  {fr ? 'Ce mois : ' : 'Month: '}
                  {formatSecondsHuman(activity?.monthTotalSeconds ?? 0)}
                </span>
              </div>
            </button>

            {/* KPI 3: Selected Year */}
            <button
              type="button"
              onClick={() => {
                setPeriod('year');
                setTopListMode('period');
              }}
              className={`group relative cursor-pointer overflow-hidden rounded-[22px] p-5 text-left transition ${
                period === 'year'
                  ? 'bg-koma-accent/[0.15]'
                  : 'bg-white/[0.035] hover:bg-white/[0.06]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold tracking-[0.09em] text-white/48">
                  {fr ? `Année ${selectedYear}` : `Year ${selectedYear}`}
                </span>
                <span className="rounded-full bg-white/[0.06] px-2 py-0.5 text-[10px] font-semibold text-white/65">
                  {yearReport?.activeDays ?? 0} {fr ? 'jours' : 'days'}
                </span>
              </div>
              <div className="mt-2.5 text-[32px] leading-none font-extrabold tracking-tight text-white/95">
                {formatSecondsHuman(yearReport?.totalSeconds ?? activity?.totalSecondsYear ?? 0)}
              </div>
              <div className="mt-2.5 flex items-center gap-2 text-xs text-white/48">
                <span>
                  {yearReport?.totalSessions ?? 0} {fr ? 'sessions' : 'sessions'}
                </span>
                <span>·</span>
                <span>
                  {yearReport?.topGames?.length ?? 0}{' '}
                  {fr ? 'jeux lancés' : 'games played'}
                </span>
              </div>
            </button>

            {/* KPI 4: All-Time Lifetime Total */}
            <button
              type="button"
              onClick={() => {
                setPeriod('alltime');
                setTopListMode('alltime');
              }}
              className={`group relative cursor-pointer overflow-hidden rounded-[22px] p-5 text-left transition ${
                period === 'alltime'
                  ? 'bg-koma-accent/[0.16]'
                  : 'bg-white/[0.035] hover:bg-white/[0.06]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold tracking-[0.09em] text-koma-accent/85">
                  {fr ? 'Total cumulé' : 'Lifetime Playtime'}
                </span>
                <ClockFilledIcon size={15} className="text-koma-accent" />
              </div>
              <div
                className="mt-2.5 bg-clip-text text-[32px] leading-none font-extrabold tracking-tight text-transparent"
                style={{
                  backgroundImage: 'linear-gradient(90deg, #FFFFFF 0%, #D9CBFF 55%, #9474FD 100%)',
                }}
              >
                {formatHours(libraryStats.totalHoursAllTime)}
              </div>
              <div className="mt-2.5 flex items-center gap-2 text-xs text-white/55">
                <span>
                  ≈ {libraryStats.totalDaysEquiv.toFixed(1).replace('.', ',')}{' '}
                  {fr ? 'jours non-stop' : 'full days'}
                </span>
                <span>·</span>
                <span>
                  {libraryStats.playedCount}/{libraryStats.totalGames} {fr ? 'joués' : 'played'}
                </span>
              </div>
            </button>
          </div>

          {/* ROW 2: Primary Interactive Chart (8 cols) + Player Profile & Records (4 cols) */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            {/* Primary Period Chart */}
            <div className="flex flex-col justify-between rounded-[24px] bg-white/[0.035] p-6 xl:col-span-8">
              {period === 'week' && (
                <>
                  <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-semibold tracking-[0.1em] text-white/45">
                        {fr ? 'Activité journalière · 7 derniers jours' : 'Daily Activity · Last 7 Days'}
                      </div>
                      <div className="mt-1 text-sm font-semibold text-white/90">
                        {(() => {
                          const d = activity?.last7Days.find((x) => x.dateKey === hoveredBarKey);
                          if (!d) {
                            return fr
                              ? 'Survole un jour pour voir le détail'
                              : 'Hover a day for detailed breakdown';
                          }
                          return `${formatDateKeyReadable(d.dateKey, language)} · ${formatSecondsHuman(d.totalSeconds)}${
                            d.topGameTitle ? ` · ${d.topGameTitle}` : ''
                          }`;
                        })()}
                      </div>
                    </div>
                    <span className="rounded-full bg-white/[0.05] px-3 py-1 text-xs font-semibold text-white/70">
                      {formatSecondsHuman(activity?.last7TotalSeconds ?? 0)}
                    </span>
                  </div>

                  {(() => {
                    const days = activity?.last7Days ?? [];
                    const maxSec = Math.max(600, ...days.map((d) => d.totalSeconds || 0));
                    return (
                      <div className="grid h-[210px] grid-cols-7 items-end gap-3.5 pt-2">
                        {days.map((day, idx) => {
                          const pct =
                            day.totalSeconds > 0
                              ? Math.max(8, Math.round((day.totalSeconds / maxSec) * 100))
                              : 3;
                          const isToday = idx === days.length - 1;
                          const isHovered = hoveredBarKey === day.dateKey;
                          return (
                            <div
                              key={day.dateKey}
                              onMouseEnter={() => setHoveredBarKey(day.dateKey)}
                              onMouseLeave={() => setHoveredBarKey(null)}
                              className="flex h-full cursor-default flex-col items-center justify-end gap-2.5"
                            >
                              <div className="text-[11px] font-semibold text-white/55">
                                {day.totalSeconds > 0 ? formatSecondsHuman(day.totalSeconds, true) : ''}
                              </div>
                              <div className="flex w-full flex-1 items-end">
                                <motion.div
                                  initial={{ height: '3%' }}
                                  animate={{ height: `${pct}%` }}
                                  transition={{ duration: 0.45, delay: idx * 0.04, ease: [0.16, 1, 0.3, 1] }}
                                  style={
                                    day.totalSeconds > 0 && (isToday || isHovered)
                                      ? { background: 'var(--koma-gradient)' }
                                      : undefined
                                  }
                                  className={`w-full rounded-[10px] transition-all ${
                                    day.totalSeconds <= 0
                                      ? 'bg-white/[0.05]'
                                      : isToday || isHovered
                                        ? ''
                                        : 'bg-koma-accent/45 hover:bg-koma-accent/70'
                                  }`}
                                />
                              </div>
                              <div className="text-center">
                                <div
                                  className={`text-xs font-semibold ${
                                    isToday ? 'text-koma-accent' : 'text-white/75'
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
                    );
                  })()}
                </>
              )}

              {period === 'month' && (
                <>
                  <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-semibold tracking-[0.1em] text-white/45">
                        {fr ? 'Historique · 30 derniers jours' : 'History · Last 30 Days'}
                      </div>
                      <div className="mt-1 text-sm font-semibold text-white/90">
                        {(() => {
                          const d = (activity?.last30Days ?? []).find((x) => x.dateKey === hoveredBarKey);
                          if (!d) {
                            return fr
                              ? 'Survole une barre pour inspecter la journée'
                              : 'Hover a bar to inspect that day';
                          }
                          return `${formatDateKeyReadable(d.dateKey, language)} · ${formatSecondsHuman(d.totalSeconds)}${
                            d.topGameTitle ? ` · ${d.topGameTitle}` : ''
                          }`;
                        })()}
                      </div>
                    </div>
                    <span className="rounded-full bg-white/[0.05] px-3 py-1 text-xs font-semibold text-white/70">
                      {formatSecondsHuman(activity?.last30TotalSeconds ?? 0)}
                    </span>
                  </div>

                  {(() => {
                    const days = activity?.last30Days ?? [];
                    const maxSec = Math.max(600, ...days.map((d) => d.totalSeconds || 0));
                    return (
                      <div className="flex h-[210px] items-end gap-[5px] pt-4">
                        {days.map((day, idx) => {
                          const pct =
                            day.totalSeconds > 0
                              ? Math.max(8, Math.round((day.totalSeconds / maxSec) * 100))
                              : 3;
                          const isHovered = hoveredBarKey === day.dateKey;
                          const isToday = idx === days.length - 1;
                          return (
                            <div
                              key={day.dateKey}
                              onMouseEnter={() => setHoveredBarKey(day.dateKey)}
                              onMouseLeave={() => setHoveredBarKey(null)}
                              className="flex h-full flex-1 cursor-default flex-col items-center justify-end gap-2"
                            >
                              <div className="flex w-full flex-1 items-end">
                                <motion.div
                                  initial={{ height: '3%' }}
                                  animate={{ height: `${pct}%` }}
                                  transition={{ duration: 0.4, delay: idx * 0.012, ease: [0.16, 1, 0.3, 1] }}
                                  style={
                                    day.totalSeconds > 0 && (isToday || isHovered)
                                      ? { background: 'var(--koma-gradient)' }
                                      : undefined
                                  }
                                  className={`w-full rounded-[5px] transition-colors ${
                                    day.totalSeconds <= 0
                                      ? 'bg-white/[0.05]'
                                      : isToday || isHovered
                                        ? ''
                                        : 'bg-koma-accent/50'
                                  }`}
                                />
                              </div>
                              <span
                                className={`text-[9px] font-medium ${
                                  idx % 5 === 0 || isToday ? 'text-white/45' : 'text-transparent'
                                }`}
                              >
                                {day.dayNumber}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
                </>
              )}

              {period === 'year' && (
                <>
                  <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-semibold tracking-[0.1em] text-white/45">
                        {fr ? `Évolution mensuelle · ${selectedYear}` : `Monthly Breakdown · ${selectedYear}`}
                      </div>
                      <div className="mt-1 text-sm font-semibold text-white/90">
                        {(() => {
                          const m = (yearReport?.monthlyBreakdown ?? []).find(
                            (x) => x.monthKey === hoveredBarKey
                          );
                          if (!m) {
                            return fr
                              ? 'Survole un mois pour voir le jeu dominant'
                              : 'Hover a month to see its top game';
                          }
                          return `${monthsShort[m.month - 1]} ${selectedYear} · ${formatSecondsHuman(m.totalSeconds)} · ${m.sessions} ${fr ? 'sessions' : 'sessions'}${
                            m.topGameTitle ? ` · #1 ${m.topGameTitle}` : ''
                          }`;
                        })()}
                      </div>
                    </div>
                    <span className="rounded-full bg-white/[0.05] px-3 py-1 text-xs font-semibold text-white/70">
                      {formatSecondsHuman(yearReport?.totalSeconds ?? 0)}
                    </span>
                  </div>

                  {(() => {
                    const months =
                      yearReport?.monthlyBreakdown?.length === 12
                        ? yearReport.monthlyBreakdown
                        : Array.from({ length: 12 }, (_, idx) => ({
                            month: idx + 1,
                            monthKey: String(idx + 1).padStart(2, '0'),
                            totalSeconds: 0,
                            totalHours: 0,
                            sessions: 0,
                            topGameId: null,
                            topGameTitle: null,
                          }));
                    const maxSec = Math.max(1800, ...months.map((m) => m.totalSeconds || 0));
                    const curMonth = new Date().getMonth() + 1;

                    return (
                      <div className="grid h-[210px] grid-cols-12 items-end gap-2.5 pt-2">
                        {months.map((m, idx) => {
                          const pct =
                            m.totalSeconds > 0
                              ? Math.max(8, Math.round((m.totalSeconds / maxSec) * 100))
                              : 3;
                          const isCurrent = selectedYear === currentYear && m.month === curMonth;
                          const isHovered = hoveredBarKey === m.monthKey;
                          return (
                            <div
                              key={m.monthKey}
                              onMouseEnter={() => setHoveredBarKey(m.monthKey)}
                              onMouseLeave={() => setHoveredBarKey(null)}
                              className="flex h-full cursor-default flex-col items-center justify-end gap-2"
                            >
                              <div className="text-[10px] font-semibold text-white/50">
                                {m.totalSeconds >= 3600 ? `${Math.round(m.totalHours)}h` : ''}
                              </div>
                              <div className="flex w-full flex-1 items-end">
                                <motion.div
                                  initial={{ height: '3%' }}
                                  animate={{ height: `${pct}%` }}
                                  transition={{ duration: 0.45, delay: idx * 0.025, ease: [0.16, 1, 0.3, 1] }}
                                  style={
                                    m.totalSeconds > 0 && (isCurrent || isHovered)
                                      ? { background: 'var(--koma-gradient)' }
                                      : undefined
                                  }
                                  className={`w-full rounded-[8px] transition-all ${
                                    m.totalSeconds <= 0
                                      ? 'bg-white/[0.05]'
                                      : isCurrent || isHovered
                                        ? ''
                                        : 'bg-koma-accent/45'
                                  }`}
                                />
                              </div>
                              <span
                                className={`text-[11px] font-semibold ${
                                  isCurrent ? 'text-koma-accent' : 'text-white/60'
                                }`}
                              >
                                {monthsShort[idx]}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
                </>
              )}

              {period === 'alltime' && (
                <>
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-semibold tracking-[0.1em] text-white/45">
                        {fr ? 'Classement historique · Top 8 tout temps' : 'All-Time Leaderboard · Top 8'}
                      </div>
                      <div className="mt-1 text-sm font-semibold text-white/90">
                        {fr
                          ? 'Tes jeux les plus joués toutes plateformes confondues'
                          : 'Your most played titles across every platform'}
                      </div>
                    </div>
                    <span className="rounded-full bg-koma-accent/15 px-3 py-1 text-xs font-bold text-koma-accent">
                      {formatHours(libraryStats.totalHoursAllTime)}
                    </span>
                  </div>

                  {libraryStats.topAllTime.length === 0 ? (
                    <div className="flex h-[210px] items-center justify-center text-xs text-white/40">
                      {t.activityEmpty}
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {(() => {
                        const top = libraryStats.topAllTime.slice(0, 7);
                        const maxH = Math.max(1, top[0]?.playtimeHours || 1);
                        return top.map((game, idx) => {
                          const pct = Math.max(4, Math.round((game.playtimeHours / maxH) * 100));
                          const share =
                            libraryStats.totalHoursAllTime > 0
                              ? Math.round((game.playtimeHours / libraryStats.totalHoursAllTime) * 1000) / 10
                              : 0;
                          const plat = PLATFORM_META[game.platform] ?? PLATFORM_META.local;
                          return (
                            <button
                              key={game.id}
                              type="button"
                              onClick={() => onSelectGame(game)}
                              className="group flex w-full cursor-pointer items-center gap-3 rounded-[13px] px-2 py-1.5 text-left transition hover:bg-white/[0.05]"
                            >
                              <span className="w-5 text-center font-mono text-xs font-bold text-white/40">
                                #{idx + 1}
                              </span>
                              <img
                                src={game.iconUrl || game.coverUrl}
                                alt=""
                                className="h-8 w-8 shrink-0 rounded-[8px] object-cover"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="mb-1 flex items-center justify-between gap-2">
                                  <div className="flex min-w-0 items-center gap-2">
                                    <span className="truncate text-xs font-semibold text-white/92 group-hover:text-white">
                                      {game.title}
                                    </span>
                                    <span
                                      className="hidden shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-bold sm:inline-block"
                                      style={{
                                        backgroundColor: `${plat.color}20`,
                                        color: plat.color,
                                      }}
                                    >
                                      {plat.label}
                                    </span>
                                  </div>
                                  <div className="shrink-0 text-xs font-bold text-white/90">
                                    {formatHours(game.playtimeHours)}{' '}
                                    <span className="font-normal text-white/40">({share}%)</span>
                                  </div>
                                </div>
                                <div className="h-[6px] w-full overflow-hidden rounded-full bg-white/[0.06]">
                                  <motion.div
                                    initial={{ width: 0 }}
                                    animate={{ width: `${pct}%` }}
                                    transition={{
                                      duration: 0.55,
                                      delay: idx * 0.04,
                                      ease: [0.16, 1, 0.3, 1],
                                    }}
                                    style={{
                                      background:
                                        idx === 0
                                          ? 'var(--koma-gradient)'
                                          : 'linear-gradient(90deg, rgba(var(--koma-accent-rgb), 0.55), rgba(var(--koma-accent-rgb), 0.92))',
                                    }}
                                    className="h-full rounded-full"
                                  />
                                </div>
                              </div>
                            </button>
                          );
                        });
                      })()}
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Right 4-col: Player Archetype + Records & Streaks */}
            <div className="flex flex-col justify-between gap-4 rounded-[24px] bg-white/[0.035] p-6 xl:col-span-4">
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold tracking-[0.1em] text-white/45">
                    {fr ? 'Profil & Records' : 'Profile & Records'}
                  </span>
                  <BarChartIcon size={15} className="text-koma-accent" />
                </div>

                {/* Archetype Spotlight */}
                <div className="mt-3.5 rounded-[18px] bg-koma-accent/[0.09] p-4">
                  <div className="text-[10px] font-bold tracking-[0.1em] text-koma-accent">
                    {fr ? 'Style de joueur' : 'Player Archetype'}
                  </div>
                  <div className="mt-1 text-lg font-extrabold text-white/95">
                    {archetype.title}
                  </div>
                  <div className="mt-0.5 text-xs text-white/55">{archetype.subtitle}</div>
                </div>
              </div>

              {/* 2x2 Records Micro-Grid */}
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-[16px] bg-white/[0.035] p-3.5">
                  <div className="text-[10px] font-semibold tracking-[0.08em] text-white/45">
                    {fr ? 'Série actuelle' : 'Current Streak'}
                  </div>
                  <div className="mt-1 text-xl font-extrabold text-white/95">
                    {activity?.currentStreakDays ?? 0}{' '}
                    <span className="text-xs font-semibold text-white/45">{fr ? 'j' : 'd'}</span>
                  </div>
                  <div className="mt-0.5 text-[10px] text-white/40">
                    {fr ? 'Record : ' : 'Best: '}
                    {yearReport?.streaks?.longestStreakDays ?? 0} {fr ? 'j' : 'd'}
                  </div>
                </div>

                <div className="rounded-[16px] bg-white/[0.035] p-3.5">
                  <div className="text-[10px] font-semibold tracking-[0.08em] text-white/45">
                    {fr ? 'Session moyenne' : 'Avg Session'}
                  </div>
                  <div className="mt-1 text-xl font-extrabold text-white/95">
                    {formatSecondsHuman(activeAvgSessionSeconds, true)}
                  </div>
                  <div className="mt-0.5 text-[10px] text-white/40">
                    {peakHour >= 0
                      ? `${fr ? 'Pic à' : 'Peak at'} ${String(peakHour).padStart(2, '0')}h`
                      : fr
                        ? 'En cours de collecte'
                        : 'Collecting data'}
                  </div>
                </div>

                <div className="col-span-2 rounded-[16px] bg-white/[0.035] p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-semibold tracking-[0.08em] text-white/45">
                      {fr ? 'Session marathon record' : 'Longest Marathon Session'}
                    </span>
                    {yearReport?.longestSession && (
                      <span className="text-[10px] font-semibold text-koma-accent">
                        {formatSecondsHuman(yearReport.longestSession.durationSeconds)}
                      </span>
                    )}
                  </div>
                  {yearReport?.longestSession ? (
                    <button
                      type="button"
                      onClick={() => {
                        const g = gameById.get(yearReport.longestSession!.gameId);
                        if (g) onSelectGame(g);
                      }}
                      className="mt-1 flex w-full cursor-pointer items-center justify-between text-left transition hover:opacity-85"
                    >
                      <span className="truncate text-sm font-bold text-white/95">
                        {yearReport.longestSession.title}
                      </span>
                      <span className="ml-2 shrink-0 text-[11px] text-white/45">
                        {formatDateKeyReadable(yearReport.longestSession.dateKey, language)}
                      </span>
                    </button>
                  ) : (
                    <div className="mt-1 text-xs text-white/45">
                      {fr
                        ? 'Lance un jeu pour enregistrer ton premier record'
                        : 'Launch a game to set your first marathon record'}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* ROW 3: Full-Year 52-Week Activity Heatmap */}
          <div className="rounded-[24px] bg-white/[0.035] p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-[11px] font-semibold tracking-[0.1em] text-white/45">
                  {fr ? `Calendrier d'activité · ${selectedYear}` : `Activity Calendar · ${selectedYear}`}
                </div>
                <div className="mt-1 text-xs font-medium text-white/75">
                  {hoveredHeatCell && hoveredHeatCell.inYear
                    ? `${formatDateKeyReadable(hoveredHeatCell.dateKey, language)} · ${formatSecondsHuman(hoveredHeatCell.seconds)}${
                        hoveredHeatCell.sessions > 0
                          ? ` · ${hoveredHeatCell.sessions} ${fr ? 'session' : 'session'}${hoveredHeatCell.sessions > 1 ? 's' : ''}`
                          : ''
                      }${
                        hoveredHeatCell.topGameId
                          ? ` · ${gameById.get(hoveredHeatCell.topGameId)?.title || hoveredHeatCell.topGameId}`
                          : ''
                      }`
                    : fr
                      ? `${yearReport?.activeDays ?? 0} jours actifs en ${selectedYear} · Survole une case pour inspecter la journée`
                      : `${yearReport?.activeDays ?? 0} active days in ${selectedYear} · Hover any cell to inspect`}
                </div>
              </div>

              <div className="flex items-center gap-1.5 text-[10px] text-white/45">
                <span>{fr ? 'Moins' : 'Less'}</span>
                {[0, 0.2, 0.45, 0.72, 1].map((lvl, idx) => (
                  <span
                    key={idx}
                    className="h-[11px] w-[11px] rounded-[3px]"
                    style={{
                      backgroundColor:
                        lvl === 0
                          ? 'rgba(255,255,255,0.05)'
                          : `rgba(var(--koma-accent-rgb), ${lvl})`,
                    }}
                  />
                ))}
                <span>{fr ? 'Plus' : 'More'}</span>
              </div>
            </div>

            <div className="overflow-x-auto pb-1">
              <div className="min-w-[740px]">
                {/* Month Headers */}
                <div className="mb-1.5 flex pl-[30px]">
                  <div
                    className="grid flex-1 gap-[4px]"
                    style={{ gridTemplateColumns: `repeat(${heatmap.weeks.length}, minmax(0, 1fr))` }}
                  >
                    {heatmap.weeks.map((_, colIdx) => {
                      const mHit = heatmap.monthCols.find((mc) => mc.col === colIdx);
                      return (
                        <div key={colIdx} className="text-[10px] font-medium text-white/40">
                          {mHit ? monthsShort[mHit.month] : ''}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* 7-Row Grid */}
                <div className="flex gap-2">
                  <div className="flex w-[22px] shrink-0 flex-col justify-between py-[1px] text-[9px] font-medium text-white/38">
                    <span>{weekdays[0]}</span>
                    <span>{weekdays[2]}</span>
                    <span>{weekdays[4]}</span>
                    <span>{weekdays[6]}</span>
                  </div>
                  <div
                    className="grid flex-1 gap-[4px]"
                    style={{ gridTemplateColumns: `repeat(${heatmap.weeks.length}, minmax(0, 1fr))` }}
                  >
                    {heatmap.weeks.map((col, cIdx) => (
                      <div key={cIdx} className="flex flex-col gap-[4px]">
                        {col.map((cell) => (
                          <div
                            key={cell.dateKey}
                            onMouseEnter={() => cell.inYear && setHoveredHeatCell(cell)}
                            onMouseLeave={() => setHoveredHeatCell(null)}
                            style={{
                              backgroundColor: getHeatColor(cell.seconds, cell.inYear),
                            }}
                            className={`aspect-square w-full rounded-[3px] transition-transform ${
                              cell.inYear ? 'hover:scale-125 hover:brightness-125' : ''
                            }`}
                          />
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* ROW 4: Weekly Rhythm (Mon-Sun) + 24h Circadian Clock */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* Weekday Rhythm */}
            <div className="rounded-[24px] bg-white/[0.035] p-6">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <div className="text-[11px] font-semibold tracking-[0.1em] text-white/45">
                    {fr ? 'Jours de la semaine' : 'Day of Week Rhythm'}
                  </div>
                  <div className="mt-1 text-xs text-white/60">
                    {topWeekdayIdx >= 0
                      ? fr
                        ? `Jour favori : ${weekdaysLong[topWeekdayIdx]} (${Math.round((weekdayTotals[topWeekdayIdx] / weekdaySum) * 100)}%)`
                        : `Favorite day: ${weekdaysLong[topWeekdayIdx]} (${Math.round((weekdayTotals[topWeekdayIdx] / weekdaySum) * 100)}%)`
                      : fr
                        ? `Répartition hebdomadaire · ${selectedYear}`
                        : `Weekly pattern · ${selectedYear}`}
                  </div>
                </div>
              </div>

              <div className="grid h-[140px] grid-cols-7 items-end gap-3">
                {weekdayTotals.map((sec, idx) => {
                  const pct = sec > 0 ? Math.max(10, Math.round((sec / weekdayMax) * 100)) : 4;
                  const isTop = idx === topWeekdayIdx && sec > 0;
                  return (
                    <div key={idx} className="flex h-full flex-col items-center justify-end gap-2">
                      <div className="text-[10px] font-semibold text-white/45">
                        {sec > 0 ? formatSecondsHuman(sec, true) : ''}
                      </div>
                      <div className="flex w-full flex-1 items-end">
                        <div
                          style={{
                            height: `${pct}%`,
                            background: isTop ? 'var(--koma-gradient)' : undefined,
                          }}
                          className={`w-full rounded-[8px] transition-all ${
                            sec <= 0
                              ? 'bg-white/[0.05]'
                              : isTop
                                ? ''
                                : 'bg-white/[0.18]'
                          }`}
                        />
                      </div>
                      <span
                        className={`text-[11px] font-semibold ${
                          isTop ? 'text-koma-accent' : 'text-white/55'
                        }`}
                      >
                        {weekdays[idx]}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 24h Circadian Clock */}
            <div className="rounded-[24px] bg-white/[0.035] p-6">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <div className="text-[11px] font-semibold tracking-[0.1em] text-white/45">
                    {fr ? 'Horaires de jeu (00h – 23h)' : 'Playtime by Hour (00:00 – 23:00)'}
                  </div>
                  <div className="mt-1 text-xs text-white/60">
                    {hoveredHour !== null
                      ? `${String(hoveredHour).padStart(2, '0')}h00 – ${String((hoveredHour + 1) % 24).padStart(2, '0')}h00 · ${formatSecondsHuman(hourlyTotals[hoveredHour])}`
                      : peakHour >= 0
                        ? fr
                          ? `Heure la plus active : ${String(peakHour).padStart(2, '0')}h (${formatSecondsHuman(hourlyTotals[peakHour])})`
                          : `Most active hour: ${String(peakHour).padStart(2, '0')}:00 (${formatSecondsHuman(hourlyTotals[peakHour])})`
                        : fr
                          ? 'Distribution sur 24 heures'
                          : '24-hour distribution'}
                  </div>
                </div>
              </div>

              <div className="flex h-[140px] items-end gap-[4px]">
                {hourlyTotals.map((sec, h) => {
                  const pct = sec > 0 ? Math.max(8, Math.round((sec / hourlyMax) * 100)) : 4;
                  const isPeak = h === peakHour && sec > 0;
                  const isHov = hoveredHour === h;
                  return (
                    <div
                      key={h}
                      onMouseEnter={() => setHoveredHour(h)}
                      onMouseLeave={() => setHoveredHour(null)}
                      className="flex h-full flex-1 cursor-default flex-col items-center justify-end gap-2"
                    >
                      <div className="flex w-full flex-1 items-end">
                        <div
                          style={{
                            height: `${pct}%`,
                            background:
                              sec > 0 && (isPeak || isHov) ? 'var(--koma-gradient)' : undefined,
                          }}
                          className={`w-full rounded-[4px] transition-all ${
                            sec <= 0
                              ? 'bg-white/[0.05]'
                              : isPeak || isHov
                                ? ''
                                : 'bg-koma-accent/40'
                          }`}
                        />
                      </div>
                      <span
                        className={`text-[9px] font-medium ${
                          h % 4 === 0 ? 'text-white/45' : 'text-transparent'
                        }`}
                      >
                        {String(h).padStart(2, '0')}h
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* ROW 5: Top Games (7 cols) + Platforms, Backlog Health & Storage (5 cols) */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            {/* Top Games Hall of Fame */}
            <div className="rounded-[24px] bg-white/[0.035] p-6 xl:col-span-7">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] font-semibold tracking-[0.1em] text-white/45">
                    {periodTopGames.isAllTime
                      ? fr
                        ? 'Hall of Fame · Tout temps'
                        : 'Hall of Fame · All-Time'
                      : period === 'week'
                        ? fr
                          ? 'Top Jeux · 7 derniers jours'
                          : 'Top Games · Last 7 Days'
                        : period === 'month'
                          ? fr
                            ? 'Top Jeux · 30 derniers jours'
                            : 'Top Games · Last 30 Days'
                          : fr
                            ? `Top Jeux · ${selectedYear}`
                            : `Top Games · ${selectedYear}`}
                  </div>
                </div>

                {period !== 'alltime' && (
                  <div className="flex items-center gap-1 rounded-full bg-white/[0.045] p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setTopListMode('period')}
                      className={`cursor-pointer rounded-full px-2.5 py-1 font-semibold transition ${
                        topListMode === 'period'
                          ? 'bg-white/95 text-[#07080B]'
                          : 'text-white/55 hover:text-white'
                      }`}
                    >
                      {fr ? 'Période' : 'Period'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setTopListMode('alltime')}
                      className={`cursor-pointer rounded-full px-2.5 py-1 font-semibold transition ${
                        topListMode === 'alltime'
                          ? 'bg-white/95 text-[#07080B]'
                          : 'text-white/55 hover:text-white'
                      }`}
                    >
                      {fr ? 'Tout temps' : 'All-Time'}
                    </button>
                  </div>
                )}
              </div>

              {periodTopGames.items.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-center">
                  <p className="text-xs text-white/45">{t.activityEmpty}</p>
                  <button
                    type="button"
                    onClick={() => setTopListMode('alltime')}
                    className="mt-3 cursor-pointer rounded-full bg-white/[0.07] px-3.5 py-1.5 text-xs font-semibold text-white/85 transition hover:bg-white/[0.14]"
                  >
                    {fr ? 'Voir le Top Tout temps' : 'View All-Time Top'}
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  {periodTopGames.items.map((item, idx) => {
                    const g = gameById.get(item.gameId);
                    const plat = PLATFORM_META[item.platform] ?? PLATFORM_META.local;
                    const maxSec = Math.max(1, periodTopGames.items[0]?.seconds || 1);
                    const barPct = Math.max(5, Math.round((item.seconds / maxSec) * 100));
                    return (
                      <button
                        key={item.gameId}
                        type="button"
                        disabled={!g}
                        onClick={() => g && onSelectGame(g)}
                        className="group flex w-full cursor-pointer items-center gap-3.5 rounded-[14px] bg-white/[0.025] p-2.5 text-left transition hover:bg-white/[0.065] disabled:cursor-default"
                      >
                        <div className="w-5 text-center font-mono text-xs font-bold text-white/40">
                          {idx + 1}
                        </div>
                        {g?.coverUrl ? (
                          <img
                            src={g.coverUrl}
                            alt=""
                            className="h-[52px] w-[38px] shrink-0 rounded-[7px] object-cover shadow-md"
                          />
                        ) : (
                          <div className="flex h-[52px] w-[38px] shrink-0 items-center justify-center rounded-[7px] bg-white/[0.08] text-xs font-bold text-white/60">
                            {item.title.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-[13.5px] font-semibold text-white/95 group-hover:text-koma-accent">
                              {item.title}
                            </span>
                            <span className="shrink-0 text-xs font-bold text-white/90">
                              {formatSecondsHuman(item.seconds, true)}
                            </span>
                          </div>
                          <div className="mt-1 flex items-center justify-between text-[11px] text-white/45">
                            <span style={{ color: plat.color }}>{plat.label}</span>
                            <span>
                              {item.sharePercent}%{item.sessions > 0 ? ` · ${item.sessions} sess.` : ''}
                            </span>
                          </div>
                          <div className="mt-1.5 h-[4px] w-full overflow-hidden rounded-full bg-white/[0.06]">
                            <div
                              style={{
                                width: `${barPct}%`,
                                background: idx === 0 ? 'var(--koma-gradient)' : plat.color,
                              }}
                              className="h-full rounded-full opacity-90"
                            />
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Right 5-col: Platforms + Backlog Ring + Solo/Multi + Disk Storage */}
            <div className="flex flex-col gap-5 xl:col-span-5">
              {/* Platforms Breakdown */}
              <div className="rounded-[24px] bg-white/[0.035] p-6">
                <div className="text-[11px] font-semibold tracking-[0.1em] text-white/45">
                  {fr ? 'Répartition par plateforme' : 'Platform Breakdown'}
                </div>

                {/* Multi-Segment Bar */}
                <div className="mt-4 flex h-[10px] w-full overflow-hidden rounded-full bg-white/[0.06]">
                  {libraryStats.platforms.map((p) => {
                    const denom = libraryStats.totalHoursAllTime > 0 ? libraryStats.totalHoursAllTime : libraryStats.totalGames;
                    const val = libraryStats.totalHoursAllTime > 0 ? p.hours : p.count;
                    const pct = denom > 0 ? (val / denom) * 100 : 0;
                    if (pct < 0.8) return null;
                    const meta = PLATFORM_META[p.platform] ?? PLATFORM_META.local;
                    return (
                      <div
                        key={p.platform}
                        title={`${meta.label}: ${formatHours(p.hours)} (${p.count} jeux)`}
                        style={{ width: `${pct}%`, backgroundColor: meta.color }}
                        className="h-full first:rounded-l-full last:rounded-r-full"
                      />
                    );
                  })}
                </div>

                {/* Platform Legend Rows */}
                <div className="mt-4 space-y-2.5">
                  {libraryStats.platforms.slice(0, 6).map((p) => {
                    const meta = PLATFORM_META[p.platform] ?? PLATFORM_META.local;
                    const share =
                      libraryStats.totalHoursAllTime > 0
                        ? Math.round((p.hours / libraryStats.totalHoursAllTime) * 1000) / 10
                        : 0;
                    return (
                      <div key={p.platform} className="flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2.5">
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: meta.color }}
                          />
                          <span className="font-semibold text-white/88">{meta.label}</span>
                          <span className="text-[11px] text-white/40">
                            {p.count} {fr ? 'jeux' : 'games'}
                          </span>
                        </div>
                        <div className="font-semibold text-white/90">
                          {formatHours(p.hours)}{' '}
                          <span className="font-normal text-white/40">({share}%)</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Backlog Health Ring + Solo vs Multi + Storage */}
              <div className="rounded-[24px] bg-white/[0.035] p-6">
                <div className="text-[11px] font-semibold tracking-[0.1em] text-white/45">
                  {fr ? 'Bibliothèque & Backlog' : 'Library & Backlog Health'}
                </div>

                <div className="mt-4 flex items-center gap-5">
                  {/* Circular Donut Ring */}
                  <div className="relative h-[86px] w-[86px] shrink-0">
                    <svg viewBox="0 0 88 88" className="h-full w-full -rotate-90">
                      <circle
                        cx="44"
                        cy="44"
                        r="36"
                        fill="none"
                        stroke="rgba(255,255,255,0.08)"
                        strokeWidth="8"
                      />
                      <circle
                        cx="44"
                        cy="44"
                        r="36"
                        fill="none"
                        stroke="var(--koma-accent)"
                        strokeWidth="8"
                        strokeLinecap="round"
                        strokeDasharray={`${2 * Math.PI * 36}`}
                        strokeDashoffset={`${2 * Math.PI * 36 * (1 - libraryStats.backlogPlayedPct / 100)}`}
                      />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                      <span className="text-lg font-extrabold text-white/95">
                        {libraryStats.backlogPlayedPct}%
                      </span>
                      <span className="text-[9px] font-medium text-white/45">
                        {fr ? 'entamés' : 'played'}
                      </span>
                    </div>
                  </div>

                  {/* Backlog Metrics */}
                  <div className="grid flex-1 grid-cols-2 gap-2.5 text-xs">
                    <div className="rounded-[12px] bg-white/[0.035] p-2.5">
                      <div className="text-[10px] text-white/45">{fr ? 'Installés' : 'Installed'}</div>
                      <div className="mt-0.5 text-sm font-bold text-white/95">
                        {libraryStats.installedCount}
                      </div>
                    </div>
                    <div className="rounded-[12px] bg-white/[0.035] p-2.5">
                      <div className="text-[10px] text-white/45">{fr ? 'Jamais lancés' : 'Unplayed'}</div>
                      <div className="mt-0.5 text-sm font-bold text-white/95">
                        {libraryStats.unplayedCount}
                      </div>
                    </div>
                    <div className="rounded-[12px] bg-white/[0.035] p-2.5">
                      <div className="text-[10px] text-white/45">{fr ? 'Favoris' : 'Favorites'}</div>
                      <div className="mt-0.5 text-sm font-bold text-white/95">
                        {libraryStats.favoriteCount}
                      </div>
                    </div>
                    <div className="rounded-[12px] bg-white/[0.035] p-2.5">
                      <div className="text-[10px] text-white/45">{fr ? 'Disque PC' : 'PC Disk'}</div>
                      <div className="mt-0.5 text-sm font-bold text-white/95">
                        {formatDiskBytes(libraryStats.totalInstalledBytes)}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Solo vs Multiplayer Bar */}
                {libraryStats.soloHours + libraryStats.multiHours > 0 && (() => {
                  const total = libraryStats.soloHours + libraryStats.multiHours;
                  const soloPct = Math.round((libraryStats.soloHours / total) * 100);
                  const multiPct = 100 - soloPct;
                  return (
                    <div className="mt-5">
                      <div className="mb-1.5 flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-white/85">
                          Solo · {soloPct}% ({formatHours(libraryStats.soloHours)})
                        </span>
                        <span className="font-semibold text-white/60">
                          {fr ? 'Multi' : 'Multiplayer'} · {multiPct}% ({formatHours(libraryStats.multiHours)})
                        </span>
                      </div>
                      <div className="flex h-[7px] w-full overflow-hidden rounded-full bg-white/[0.08]">
                        <div
                          style={{ width: `${soloPct}%`, background: 'var(--koma-gradient)' }}
                          className="h-full"
                        />
                        <div
                          style={{ width: `${multiPct}%` }}
                          className="h-full bg-white/30"
                        />
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>
          </div>

          {/* ROW 6: 100% Platinums & Achievements Showcase (6 cols) + Recent Sessions Feed (6 cols) */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* Achievements & Platinums */}
            <div className="rounded-[24px] bg-white/[0.035] p-6">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <AchievementIcon size={18} className="text-koma-gold" />
                  <span className="text-[11px] font-semibold tracking-[0.1em] text-white/55">
                    {fr ? 'Trophées & Jeux à 100 %' : 'Achievements & 100% Platinums'}
                  </span>
                </div>
                <span className="rounded-full bg-koma-gold/15 px-3 py-1 text-xs font-bold text-koma-gold">
                  {libraryStats.perfectGames.length} {fr ? 'Platines' : 'Platinums'}
                </span>
              </div>

              <div className="mt-4 grid grid-cols-3 gap-3">
                <div className="rounded-[15px] bg-white/[0.035] p-3.5">
                  <div className="text-[10px] font-semibold text-white/45">
                    {fr ? 'Débloqués' : 'Unlocked'}
                  </div>
                  <div className="mt-1 text-xl font-extrabold text-white/95">
                    {libraryStats.totalAchUnlocked.toLocaleString('fr-FR')}
                  </div>
                  <div className="text-[10px] text-white/40">
                    / {libraryStats.totalAchPossible.toLocaleString('fr-FR')}
                  </div>
                </div>
                <div className="rounded-[15px] bg-white/[0.035] p-3.5">
                  <div className="text-[10px] font-semibold text-white/45">
                    {fr ? 'Complétion moy.' : 'Avg Completion'}
                  </div>
                  <div className="mt-1 text-xl font-extrabold text-white/95">
                    {libraryStats.avgCompletionPct}%
                  </div>
                  <div className="text-[10px] text-white/40">
                    {libraryStats.gamesWithAch} {fr ? 'jeux suivis' : 'tracked'}
                  </div>
                </div>
                <div className="rounded-[15px] bg-koma-gold/[0.08] p-3.5">
                  <div className="text-[10px] font-semibold text-koma-gold/85">
                    {fr ? '100 % Parfaits' : 'Perfect 100%'}
                  </div>
                  <div className="mt-1 text-xl font-extrabold text-koma-gold">
                    {libraryStats.perfectGames.length}
                  </div>
                  <div className="text-[10px] text-koma-gold/65">
                    {fr ? 'complétés' : 'perfected'}
                  </div>
                </div>
              </div>

              {/* Platinum Game Covers Strip */}
              {libraryStats.perfectGames.length > 0 && (
                <div className="mt-4">
                  <div className="mb-2 text-[11px] font-medium text-white/45">
                    {fr ? 'Vitrine des jeux terminés à 100 %' : '100% Perfected Showcase'}
                  </div>
                  <div className="flex gap-2.5 overflow-x-auto pb-1">
                    {libraryStats.perfectGames.map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => onSelectGame(g)}
                        title={`${g.title} · ${g.steamAchievements?.totalCount}/${g.steamAchievements?.totalCount}`}
                        className="group relative h-[96px] w-[66px] shrink-0 cursor-pointer overflow-hidden rounded-[10px] bg-white/[0.05] transition hover:-translate-y-0.5 hover:shadow-[0_12px_28px_rgba(0,0,0,0.7)]"
                      >
                        <img
                          src={g.coverUrl}
                          alt={g.title}
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent px-1 pt-3 pb-1 text-center text-[9px] font-bold text-koma-gold">
                          100%
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Recent Chronological Sessions Feed */}
            <div className="rounded-[24px] bg-white/[0.035] p-6">
              <div className="mb-4 flex items-center justify-between">
                <span className="text-[11px] font-semibold tracking-[0.1em] text-white/45">
                  {fr ? 'Dernières sessions enregistrées' : 'Recent Recorded Sessions'}
                </span>
                <span className="text-xs text-white/45">
                  {activity?.recentSessions?.length ?? 0} {fr ? 'récentes' : 'recent'}
                </span>
              </div>

              {!activity?.recentSessions || activity.recentSessions.length === 0 ? (
                <div className="flex h-[200px] items-center justify-center text-center text-xs text-white/45">
                  {t.activityEmpty}
                </div>
              ) : (
                <div className="max-h-[250px] space-y-2 overflow-y-auto pr-1">
                  {activity.recentSessions.slice(0, 12).map((sess) => {
                    const g = gameById.get(sess.gameId);
                    const startD = new Date(sess.startedAt);
                    const endD = new Date(sess.endedAt);
                    const timeRange = `${String(startD.getHours()).padStart(2, '0')}:${String(startD.getMinutes()).padStart(2, '0')} – ${String(endD.getHours()).padStart(2, '0')}:${String(endD.getMinutes()).padStart(2, '0')}`;
                    return (
                      <button
                        key={sess.id}
                        type="button"
                        disabled={!g}
                        onClick={() => g && onSelectGame(g)}
                        className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-[13px] bg-white/[0.025] px-3 py-2.5 text-left transition hover:bg-white/[0.06] disabled:cursor-default"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          {g?.iconUrl || g?.coverUrl ? (
                            <img
                              src={g.iconUrl || g.coverUrl}
                              alt=""
                              className="h-8 w-8 shrink-0 rounded-[8px] object-cover"
                            />
                          ) : (
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-white/[0.08] text-[10px] font-bold text-white/60">
                              {sess.title.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold text-white/92">
                              {sess.title}
                            </div>
                            <div className="text-[11px] text-white/45">
                              {formatDateKeyReadable(sess.dateKey, language)} · {timeRange}
                            </div>
                          </div>
                        </div>
                        <span className="shrink-0 rounded-full bg-koma-accent/14 px-2.5 py-1 text-[11px] font-bold text-koma-accent">
                          {formatSecondsHuman(sess.durationSeconds)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});
