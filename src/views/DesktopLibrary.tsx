import { memo } from 'react';
import type { Game, SortOption } from '../types/game';
import type { TranslationDict } from '../i18n/translations';
import { formatHours } from '../services/scannerService';
import { GameCoverCard } from '../components/GameCoverCard';
import { AchievementIcon, ChevronIcon, ClockFilledIcon, PlusIcon, RefreshIcon } from '../components/Icons';
import { KomaLogo } from '../components/KomaLogo';

interface DesktopLibraryProps {
  t: TranslationDict;
  games: Game[];
  totalLibraryCount?: number;
  sortBy: SortOption;
  onlyPerfect100: boolean;
  onSortChange: (s: SortOption) => void;
  onSelectGame: (game: Game) => void;
  onContextMenuGame: (e: React.MouseEvent, game: Game) => void;
  onOpenActivity: () => void;
  onTogglePerfect100: () => void;
  onAddGame?: () => void;
  onRescan?: () => void;
  onOpenSettings?: () => void;
}

export const DesktopLibrary = memo(function DesktopLibrary({
  t,
  games,
  totalLibraryCount,
  sortBy,
  onlyPerfect100,
  onSortChange,
  onSelectGame,
  onContextMenuGame,
  onOpenActivity,
  onTogglePerfect100,
  onAddGame,
  onRescan,
  onOpenSettings,
}: DesktopLibraryProps) {
  const totalHours = games.reduce((acc, g) => acc + g.playtimeHours, 0);
  // Library trophy pill = count of Steam games completed at 100% achievements!
  const perfect100Games = games.filter(
    (g) =>
      g.platform === 'steam' &&
      g.steamAchievements &&
      g.steamAchievements.totalCount > 0 &&
      g.steamAchievements.unlockedCount >= g.steamAchievements.totalCount
  ).length;

  return (
    <div className="relative flex h-full flex-1 flex-col overflow-hidden">
      {/* Clean crisp cut right below the floating top bar, while keeping full headroom above row 1 so hover glow never clips */}
      <div className="relative z-10 mt-[84px] flex-1 overflow-y-auto px-[36px] pt-[12px] pb-[56px] xl:px-[48px]">
        {/* Sort & Filter Bar (matches Figma 45:3981) */}
        <div className="relative z-20 mb-[22px] flex shrink-0 items-center justify-between gap-4">
          <div className="flex items-center gap-[14px]">
            <span className="text-[12px] font-semibold tracking-[1.2px] text-white/45 select-none">
              {t.sortBy}
            </span>

            <div className="relative">
              <select
                value={sortBy}
                onChange={(e) => onSortChange(e.target.value as SortOption)}
                className="h-[40px] cursor-pointer appearance-none rounded-[14px] bg-white/[0.05] pr-[38px] pl-[16px] text-[14px] font-medium text-white/95 outline-none transition hover:bg-white/[0.09]"
              >
                <option value="recent" className="bg-[#16171B] text-white">
                  {t.sortRecent}
                </option>
                <option value="alphabetical" className="bg-[#16171B] text-white">
                  {t.sortAlpha}
                </option>
                <option value="playtime" className="bg-[#16171B] text-white">
                  {t.sortPlaytime}
                </option>
                <option value="achievements" className="bg-[#16171B] text-white">
                  {t.sortAchievements}
                </option>
              </select>
              <ChevronIcon
                size={14}
                direction="down"
                className="pointer-events-none absolute top-1/2 right-[13px] -translate-y-1/2 text-white/60"
              />
            </div>
          </div>

          {/* Right: 2 Compact Frosted Stat Pills (Clickable Hours -> Activity Modal + Clickable 100% Filter) */}
          <div className="flex items-center gap-[14px]">
            <button
              type="button"
              onClick={onOpenActivity}
              title={t.totalHoursTooltip}
              className="flex h-[38px] cursor-pointer items-center gap-[9px] rounded-[12px] bg-white/[0.04] px-[12px] text-[12px] font-bold tracking-[-0.03em] text-white/95 transition hover:bg-white/[0.09] hover:text-koma-accent"
            >
              <ClockFilledIcon size={15} className="text-current" />
              <span>{formatHours(totalHours)}</span>
            </button>

            <button
              type="button"
              onClick={onTogglePerfect100}
              title={t.perfectGamesTooltip}
              className={`flex h-[38px] cursor-pointer items-center gap-[9px] rounded-[12px] px-[12px] text-[12px] font-bold tracking-[-0.03em] transition ${
                onlyPerfect100
                  ? 'bg-koma-gold/[0.18] text-koma-gold'
                  : 'bg-white/[0.04] text-white/95 hover:bg-white/[0.09]'
              }`}
            >
              <AchievementIcon
                size={15}
                className={
                  onlyPerfect100 || perfect100Games > 0 ? 'text-koma-gold' : 'text-white/95'
                }
              />
              <span>{perfect100Games}</span>
            </button>
          </div>
        </div>

        {/* Dense Responsive Game Cover Grid — zero clipping boundaries around Ambilight hover glow */}
        <div className="relative z-10">
          <div
            className="grid gap-[18px]"
            style={{
              gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))',
            }}
          >
            {games.map((game, index) => (
              <div key={game.id}>
                <GameCoverCard
                  priority={index < 12}
                  game={game}
                  onClick={() => onSelectGame(game)}
                  onContextMenu={(e) => onContextMenuGame(e, game)}
                />
              </div>
            ))}
          </div>

          {games.length === 0 && (
            <div className="flex min-h-[340px] flex-col items-center justify-center text-center">
              {totalLibraryCount === 0 ? (
                <div className="flex max-w-[440px] flex-col items-center rounded-[24px] bg-white/[0.03] px-8 py-9">
                  <KomaLogo size={42} />
                  <p className="mt-4 text-base font-bold text-white/95">{t.noGamesFound}</p>
                  <p className="mt-1.5 text-xs leading-relaxed text-white/45">{t.noGamesHint}</p>
                  <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
                    {onAddGame && (
                      <button
                        type="button"
                        onClick={onAddGame}
                        className="flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-koma-accent px-4 text-xs font-bold text-[#07080B] transition hover:brightness-105"
                      >
                        <PlusIcon size={13} />
                        <span>{t.addGame}</span>
                      </button>
                    )}
                    {onRescan && (
                      <button
                        type="button"
                        onClick={onRescan}
                        className="flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-white/[0.08] px-4 text-xs font-semibold text-white/90 transition hover:bg-white/[0.15]"
                      >
                        <RefreshIcon size={13} />
                        <span>{t.rescanPc}</span>
                      </button>
                    )}
                    {onOpenSettings && (
                      <button
                        type="button"
                        onClick={onOpenSettings}
                        className="flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-white/[0.05] px-4 text-xs font-medium text-white/75 transition hover:bg-white/[0.11] hover:text-white"
                      >
                        <span>Steam</span>
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <>
                  <p className="text-base font-semibold text-white/75">{t.noGamesFound}</p>
                  <p className="mt-1 text-xs text-white/40">{t.noGamesHint}</p>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
