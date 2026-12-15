import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  DEFAULT_ADVANCED_FILTERS,
  type AdvancedFilters,
  type Game,
  type GameCollection,
  type Platform,
} from '../types/game';
import type { TranslationDict } from '../i18n/translations';
import { prefetchGameDetailMedia } from '../services/imagePreload';
import {
  BugIcon,
  ChevronIcon,
  ClockIcon,
  EyeOffIcon,
  FilterIcon,
  LightbulbIcon,
  PlayCircleIcon,
  PlusIcon,
  RefreshIcon,
  SearchIcon,
} from './Icons';

export type SidebarScope = string; // 'all' | 'installed' | 'favorites' | 'hidden' | 'col:<id>'

interface SidebarProps {
  width: number;
  t: TranslationDict;
  games: Game[];
  hiddenCount: number;
  collections: GameCollection[];
  collectionCounts: Record<string, number>;
  selectedGameId: string | null;
  runningGameIds: string[];
  searchQuery: string;
  scope: SidebarScope;
  pinInstalledTop: boolean;
  sortRecentSidebar: boolean;
  advancedFilters: AdvancedFilters;
  scanning: boolean;
  onSearchChange: (q: string) => void;
  onScopeChange: (scope: SidebarScope) => void;
  onCreateCollection: (name: string) => void;
  onDeleteCollection: (collectionId: string) => void;
  onTogglePinInstalled: () => void;
  onToggleSortRecent: () => void;
  onUpdateFilters: (next: AdvancedFilters) => void;
  onRescan: () => void;
  onSelectGame: (game: Game) => void;
  onContextMenuGame: (e: React.MouseEvent, game: Game) => void;
  onOpenAddModal: () => void;
  onOpenFeedback?: (subTab: 'features' | 'bug') => void;
  language?: 'fr' | 'en';
}

function MiniGameIcon({ game }: { game: Game }) {
  const [src, setSrc] = useState<string | null>(
    game.iconUrl || game.coverUrl || game.coverFallbackUrl || null
  );

  useEffect(() => {
    setSrc(game.iconUrl || game.coverUrl || game.coverFallbackUrl || null);
  }, [game.iconUrl, game.coverUrl, game.coverFallbackUrl]);

  if (!src) {
    return (
      <div className="flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-[7px] bg-white/[0.08] text-[10px] font-bold text-white/60">
        {game.title.slice(0, 2).toUpperCase()}
      </div>
    );
  }
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      onError={() => {
        if (src === game.iconUrl && (game.coverUrl || game.coverFallbackUrl)) {
          setSrc(game.coverUrl || game.coverFallbackUrl || null);
        } else {
          setSrc(null);
        }
      }}
      className="h-[26px] w-[26px] shrink-0 rounded-[7px] object-cover"
    />
  );
}

const FILTER_PLATFORMS: { id: Platform; label: string }[] = [
  { id: 'steam', label: 'Steam' },
  { id: 'riot', label: 'Riot' },
  { id: 'rockstar', label: 'Rockstar' },
  { id: 'epic', label: 'Epic' },
  { id: 'gog', label: 'GOG' },
  { id: 'local', label: 'Local' },
  { id: 'xbox', label: 'Xbox' },
  { id: 'ubisoft', label: 'Ubisoft' },
];

export function countActiveFilters(f: AdvancedFilters): number {
  let n = 0;
  if (f.installStatus !== 'all') n++;
  if (f.platforms.length > 0) n += f.platforms.length;
  if (f.playtime !== 'all') n++;
  if (f.onlyFavorites) n++;
  if (f.onlyPerfect100) n++;
  if (f.onlyWithSteamAch) n++;
  if (f.gameType !== 'all') n++;
  return n;
}

export function Sidebar({
  width,
  t,
  games,
  hiddenCount,
  collections,
  collectionCounts,
  selectedGameId,
  runningGameIds,
  searchQuery,
  scope,
  pinInstalledTop,
  sortRecentSidebar,
  advancedFilters,
  scanning,
  onSearchChange,
  onScopeChange,
  onCreateCollection,
  onDeleteCollection,
  onTogglePinInstalled,
  onToggleSortRecent,
  onUpdateFilters,
  onRescan,
  onSelectGame,
  onContextMenuGame,
  onOpenAddModal,
  onOpenFeedback,
  language = 'fr',
}: SidebarProps) {
  const [scopeOpen, setScopeOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [newColName, setNewColName] = useState('');
  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const filtersRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!scopeOpen && !filtersOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (scopeOpen && dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setScopeOpen(false);
      }
      if (filtersOpen && filtersRef.current && !filtersRef.current.contains(e.target as Node)) {
        setFiltersOpen(false);
      }
    };
    window.addEventListener('mousedown', handleClickOutside);
    return () => window.removeEventListener('mousedown', handleClickOutside);
  }, [scopeOpen, filtersOpen]);

  const activeCollection = scope.startsWith('col:')
    ? collections.find((c) => c.id === scope.slice(4))
    : null;

  const activeScopeLabel = activeCollection
    ? activeCollection.name
    : scope === 'installed'
      ? t.installedOnPc
      : scope === 'favorites'
        ? t.favorites
        : scope === 'hidden'
          ? t.hiddenGames
          : t.allGames;

  const activeFilterCount = countActiveFilters(advancedFilters);

  const togglePlatform = (p: Platform) => {
    const exists = advancedFilters.platforms.includes(p);
    onUpdateFilters({
      ...advancedFilters,
      platforms: exists
        ? advancedFilters.platforms.filter((x) => x !== p)
        : [...advancedFilters.platforms, p],
    });
  };

  // Detect index boundary between installed & uninstalled games when pinInstalledTop is enabled
  const firstUninstalledIdx = pinInstalledTop
    ? games.findIndex((g) => !g.installed)
    : -1;
  const hasInstalledAbove = firstUninstalledIdx > 0;

  return (
    <aside
      style={{ width: `${width}px`, backgroundColor: 'rgba(0, 0, 0, 0.30)' }}
      className="relative z-20 flex h-full shrink-0 flex-col px-[18px] pt-[28px] pb-[24px] backdrop-blur-[16px]"
    >
      {/* Top invisible drag handle across top padding */}
      <div className="koma-drag-region absolute inset-x-0 top-0 h-[24px]" />

      {/* Top Filter Block: Scope Dropdown + Pin Installed (Steam Play Circle) + Recent Clock + Search w/ Advanced Filters */}
      <div className="koma-no-drag mb-[20px] flex flex-col gap-[12px]">
        <div className="flex items-center gap-[8px]">
          {/* Scope Dropdown */}
          <div ref={dropdownRef} className="relative min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setScopeOpen((v) => !v)}
              className="flex h-[42px] w-full cursor-pointer items-center justify-between gap-2 rounded-[14px] bg-white/[0.05] pr-[12px] pl-[14px] text-[14px] font-medium text-white/95 transition hover:bg-white/[0.09]"
            >
              <span className="truncate">{activeScopeLabel}</span>
              <ChevronIcon
                size={15}
                direction={scopeOpen ? 'up' : 'down'}
                className="shrink-0 text-white/60"
              />
            </button>

            <AnimatePresence>
              {scopeOpen && (
                <motion.div
                  initial={{ opacity: 0, y: -6, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6, scale: 0.97 }}
                  transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                  className="absolute top-[48px] left-0 z-50 w-full min-w-[210px] origin-top rounded-[16px] bg-[#16171B]/96 p-1.5 shadow-[0_18px_40px_rgba(0,0,0,0.7)] backdrop-blur-2xl"
                >
                  {(
                    [
                      { id: 'all', label: t.allGames },
                      { id: 'installed', label: t.installedOnPc },
                      { id: 'favorites', label: t.favorites },
                    ] as { id: SidebarScope; label: string }[]
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onScopeChange(item.id);
                        setScopeOpen(false);
                      }}
                      className={`flex w-full cursor-pointer items-center justify-between rounded-[10px] px-3 py-2 text-left text-[13px] transition ${
                        scope === item.id
                          ? 'bg-white/[0.09] font-semibold text-white'
                          : 'text-white/70 hover:bg-white/[0.05] hover:text-white'
                      }`}
                    >
                      <span>{item.label}</span>
                    </button>
                  ))}

                  <button
                    type="button"
                    onClick={() => {
                      onScopeChange('hidden');
                      setScopeOpen(false);
                    }}
                    className={`flex w-full cursor-pointer items-center justify-between rounded-[10px] px-3 py-2 text-left text-[13px] transition ${
                      scope === 'hidden'
                        ? 'bg-white/[0.09] font-semibold text-white'
                        : 'text-white/65 hover:bg-white/[0.05] hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <EyeOffIcon size={13} className="text-white/45" />
                      {t.hiddenGames}
                    </span>
                    <span className="text-[11px] text-white/40">{hiddenCount}</span>
                  </button>

                  {/* Custom Collections Section */}
                  <div className="my-1.5 h-px bg-white/[0.07]" />
                  <div className="px-2.5 pt-0.5 pb-1 text-[10px] font-semibold tracking-[0.08em] text-white/40">
                    {t.collectionsSection}
                  </div>
                  {collections.map((col) => {
                    const colScope = `col:${col.id}`;
                    const active = scope === colScope;
                    return (
                      <div
                        key={col.id}
                        className={`group flex items-center justify-between rounded-[10px] transition ${
                          active
                            ? 'bg-koma-accent/15 text-koma-accent'
                            : 'text-white/75 hover:bg-white/[0.05] hover:text-white'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onScopeChange(colScope);
                            setScopeOpen(false);
                          }}
                          className="flex min-w-0 flex-1 cursor-pointer items-center justify-between px-3 py-1.5 text-left text-[13px]"
                        >
                          <span className={`truncate ${active ? 'font-semibold' : ''}`}>
                            {col.name}
                          </span>
                          <span className="ml-2 text-[11px] text-white/40">
                            {collectionCounts[col.id] ?? 0}
                          </span>
                        </button>
                        <button
                          type="button"
                          title={t.deleteCollectionTitle}
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteCollection(col.id);
                          }}
                          className="mr-1.5 flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-[11px] text-white/30 opacity-0 transition group-hover:opacity-100 hover:bg-white/[0.08] hover:text-red-300"
                        >
                          ✕
                        </button>
                      </div>
                    );
                  })}

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const clean = newColName.trim();
                      if (!clean) return;
                      onCreateCollection(clean);
                      setNewColName('');
                    }}
                    className="mt-1.5 flex items-center gap-1.5 px-1.5 pb-1"
                  >
                    <input
                      type="text"
                      value={newColName}
                      onChange={(e) => setNewColName(e.target.value)}
                      placeholder={t.newCollectionPlaceholder}
                      className="h-7 min-w-0 flex-1 rounded-[8px] bg-[#07080B]/70 px-2.5 text-[11px] text-white/90 placeholder-white/35 outline-none focus:bg-[#07080B]"
                    />
                    <button
                      type="submit"
                      disabled={!newColName.trim()}
                      className="h-7 shrink-0 cursor-pointer rounded-[8px] bg-white/[0.09] px-2.5 text-[11px] font-semibold text-white/90 transition hover:bg-koma-accent hover:text-[#07080B] disabled:opacity-35"
                    >
                      +
                    </button>
                  </form>

                  <div className="my-1 h-px bg-white/[0.07]" />

                  <button
                    type="button"
                    onClick={() => {
                      onRescan();
                      setScopeOpen(false);
                    }}
                    className="flex w-full cursor-pointer items-center gap-2 rounded-[10px] px-3 py-2 text-left text-[12px] font-medium text-white/75 transition hover:bg-white/[0.05] hover:text-white"
                  >
                    <RefreshIcon
                      size={13}
                      className={scanning ? 'animate-spin text-koma-accent' : ''}
                    />
                    <span>{scanning ? t.scanningPc : t.rescanPc}</span>
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Steam-style Pin Installed Games on Top button (Play inside circle) */}
          <button
            type="button"
            onClick={onTogglePinInstalled}
            title={t.pinInstalledTitle}
            className={`flex h-[42px] w-[42px] shrink-0 cursor-pointer items-center justify-center rounded-[14px] transition ${
              pinInstalledTop
                ? 'bg-white/[0.12] text-koma-accent'
                : 'bg-white/[0.04] text-white/65 hover:bg-white/[0.08] hover:text-white'
            }`}
          >
            <PlayCircleIcon size={17} />
          </button>

          {/* Recent Clock Filter Button */}
          <button
            type="button"
            onClick={onToggleSortRecent}
            title={t.sortRecentTitle}
            className={`flex h-[42px] w-[42px] shrink-0 cursor-pointer items-center justify-center rounded-[14px] transition ${
              sortRecentSidebar
                ? 'bg-white/[0.12] text-koma-accent'
                : 'bg-white/[0.04] text-white/65 hover:bg-white/[0.08] hover:text-white'
            }`}
          >
            <ClockIcon size={17} />
          </button>
        </div>

        {/* Search Field + Interactive Advanced Filters Popover */}
        <div ref={filtersRef} className="relative">
          <div className="flex h-[42px] items-center gap-[10px] rounded-[14px] bg-white/[0.045] pr-[8px] pl-[14px] transition focus-within:bg-white/[0.08]">
            <SearchIcon size={16} className="shrink-0 text-white/45" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={t.searchPlaceholder}
              className="w-full min-w-0 bg-transparent text-[14px] text-white/95 placeholder-white/45 outline-none"
            />
            <button
              type="button"
              onClick={() => setFiltersOpen((v) => !v)}
              title={t.advancedFiltersTitle}
              className={`relative flex h-[30px] w-[30px] shrink-0 cursor-pointer items-center justify-center rounded-[9px] transition ${
                filtersOpen || activeFilterCount > 0
                  ? 'bg-white/[0.11] text-koma-accent'
                  : 'text-white/45 hover:bg-white/[0.06] hover:text-white/85'
              }`}
            >
              <FilterIcon size={15} />
              {activeFilterCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-koma-accent px-1 text-[9px] font-bold text-[#07080B]">
                  {activeFilterCount}
                </span>
              )}
            </button>
          </div>

          {/* Rich Persistent Advanced Filters Panel */}
          <AnimatePresence>
            {filtersOpen && (
              <motion.div
                initial={{ opacity: 0, y: -6, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.97 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                className="absolute top-[48px] left-0 z-50 w-[308px] origin-top rounded-[18px] bg-[#16171D]/98 p-4 shadow-[0_24px_64px_rgba(0,0,0,0.85)] backdrop-blur-2xl"
              >
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-xs font-bold tracking-[0.06em] text-white/90">
                    {t.filtersHeader}
                  </span>
                  {activeFilterCount > 0 && (
                    <button
                      type="button"
                      onClick={() => onUpdateFilters(DEFAULT_ADVANCED_FILTERS)}
                      className="cursor-pointer text-[11px] font-semibold text-koma-accent hover:underline"
                    >
                      {t.resetFilters}
                    </button>
                  )}
                </div>

                {/* Install Status */}
                <div className="mb-3">
                  <div className="mb-1.5 text-[10px] font-semibold tracking-[0.08em] text-white/45">
                    {t.filterStatus}
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'all', label: t.filterAll },
                        { id: 'installed', label: t.filterInstalled },
                        { id: 'uninstalled', label: t.filterNotInstalled },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          onUpdateFilters({ ...advancedFilters, installStatus: opt.id })
                        }
                        className={`cursor-pointer rounded-[9px] py-1.5 text-[11px] font-semibold transition ${
                          advancedFilters.installStatus === opt.id
                            ? 'bg-white/95 text-[#07080B]'
                            : 'bg-white/[0.05] text-white/65 hover:bg-white/[0.1] hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Platforms multi-select */}
                <div className="mb-3">
                  <div className="mb-1.5 text-[10px] font-semibold tracking-[0.08em] text-white/45">
                    {t.filterPlatforms}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {FILTER_PLATFORMS.map((p) => {
                      const active = advancedFilters.platforms.includes(p.id);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => togglePlatform(p.id)}
                          className={`cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                            active
                              ? 'bg-koma-accent text-[#07080B]'
                              : 'bg-white/[0.05] text-white/65 hover:bg-white/[0.1] hover:text-white'
                          }`}
                        >
                          {p.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Playtime */}
                <div className="mb-3">
                  <div className="mb-1.5 text-[10px] font-semibold tracking-[0.08em] text-white/45">
                    {t.filterPlaytime}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: 'all', label: t.filterAll },
                        { id: 'never', label: t.filterNeverPlayed },
                        { id: 'played', label: t.filterPlayed },
                        { id: '10h', label: t.filter10h },
                        { id: '50h', label: t.filter50h },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onUpdateFilters({ ...advancedFilters, playtime: opt.id })}
                        className={`cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                          advancedFilters.playtime === opt.id
                            ? 'bg-white/95 text-[#07080B]'
                            : 'bg-white/[0.05] text-white/65 hover:bg-white/[0.1] hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Special toggles */}
                <div>
                  <div className="mb-1.5 text-[10px] font-semibold tracking-[0.08em] text-white/45">
                    {t.filterSpecial}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateFilters({
                          ...advancedFilters,
                          onlyFavorites: !advancedFilters.onlyFavorites,
                        })
                      }
                      className={`cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                        advancedFilters.onlyFavorites
                          ? 'bg-koma-accent text-[#07080B]'
                          : 'bg-white/[0.05] text-white/65 hover:bg-white/[0.1]'
                      }`}
                    >
                      {t.filterFavoritesOnly}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateFilters({
                          ...advancedFilters,
                          onlyPerfect100: !advancedFilters.onlyPerfect100,
                        })
                      }
                      className={`cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                        advancedFilters.onlyPerfect100
                          ? 'bg-koma-accent text-[#07080B]'
                          : 'bg-white/[0.05] text-white/65 hover:bg-white/[0.1]'
                      }`}
                    >
                      {t.filterPerfect100}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateFilters({
                          ...advancedFilters,
                          onlyWithSteamAch: !advancedFilters.onlyWithSteamAch,
                        })
                      }
                      className={`cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                        advancedFilters.onlyWithSteamAch
                          ? 'bg-koma-accent text-[#07080B]'
                          : 'bg-white/[0.05] text-white/65 hover:bg-white/[0.1]'
                      }`}
                    >
                      {t.filterHasSteamAch}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateFilters({
                          ...advancedFilters,
                          gameType: advancedFilters.gameType === 'solo' ? 'all' : 'solo',
                        })
                      }
                      className={`cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                        advancedFilters.gameType === 'solo'
                          ? 'bg-white/95 text-[#07080B]'
                          : 'bg-white/[0.05] text-white/65 hover:bg-white/[0.1]'
                      }`}
                    >
                      {t.filterSoloOnly}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateFilters({
                          ...advancedFilters,
                          gameType:
                            advancedFilters.gameType === 'multiplayer' ? 'all' : 'multiplayer',
                        })
                      }
                      className={`cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                        advancedFilters.gameType === 'multiplayer'
                          ? 'bg-white/95 text-[#07080B]'
                          : 'bg-white/[0.05] text-white/65 hover:bg-white/[0.1]'
                      }`}
                    >
                      {t.filterMultiOnly}
                    </button>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Game List with Spring Gliding Active Pill + Subtle Installed Divider when pinned */}
      <nav className="flex-1 space-y-[3px] overflow-y-auto pr-1">
        {games.map((game, idx) => {
          const isSelected = selectedGameId === game.id;
          const isRunning = runningGameIds.includes(game.id);
          const showInstalledDivider = hasInstalledAbove && idx === firstUninstalledIdx;

          return (
            <div key={game.id}>
              {showInstalledDivider && <div className="my-2 h-px bg-white/[0.08]" />}
              <button
                type="button"
                onMouseEnter={() => prefetchGameDetailMedia(game)}
                onClick={() => onSelectGame(game)}
                onContextMenu={(e) => onContextMenuGame(e, game)}
                className={`group relative flex w-full cursor-pointer items-center gap-[12px] rounded-[12px] px-[10px] py-[7px] text-left transition-colors ${
                  isSelected
                    ? 'text-white/95'
                    : 'text-white/75 hover:bg-white/[0.045] hover:text-white/95'
                }`}
              >
                {isSelected && (
                  <motion.span
                    layoutId="koma-sidebar-active"
                    transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                    className="pointer-events-none absolute inset-0 rounded-[12px] bg-white/[0.095]"
                  />
                )}
                <span
                  className={`relative z-10 flex min-w-0 flex-1 items-center gap-[11px] transition-opacity duration-200 ${
                    !game.installed && !isSelected ? 'opacity-50 group-hover:opacity-80' : ''
                  }`}
                >
                  <MiniGameIcon game={game} />
                  <span
                    className={`truncate text-[13.5px] ${
                      isSelected || isRunning || game.installed
                        ? 'font-medium text-white/95'
                        : 'font-normal'
                    }`}
                  >
                    {game.title}
                  </span>
                  {isRunning && (
                    <span title={t.inGame} className="relative flex h-[8px] w-[8px] shrink-0">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#4ADE80] opacity-75" />
                      <span className="relative inline-flex h-[8px] w-[8px] rounded-full bg-[#4ADE80]" />
                    </span>
                  )}
                </span>
              </button>
            </div>
          );
        })}

        {games.length === 0 && (
          <div className="px-3 py-8 text-center text-xs text-white/40">{t.noGamesFound}</div>
        )}
      </nav>

      {/* Bottom Pinned Actions: + Ajouter un jeu + Quick Feedback / Feature Ideas */}
      <div className="mt-[16px] flex shrink-0 flex-col gap-2">
        <button
          type="button"
          onClick={onOpenAddModal}
          className="flex h-[44px] w-full cursor-pointer items-center justify-center gap-[6px] rounded-[16px] bg-white/[0.05] text-[14px] font-medium text-white/95 transition hover:bg-white/[0.09]"
        >
          <PlusIcon size={16} />
          <span>{t.addGame}</span>
        </button>

        {onOpenFeedback && (
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => onOpenFeedback('features')}
              className="flex h-[34px] cursor-pointer items-center justify-center gap-1.5 rounded-[12px] bg-white/[0.03] px-2.5 text-[12px] font-medium text-white/55 transition hover:bg-white/[0.07] hover:text-white/90"
            >
              <LightbulbIcon size={13} />
              <span className="truncate">{language === 'fr' ? 'Idées' : 'Ideas'}</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenFeedback('bug')}
              className="flex h-[34px] cursor-pointer items-center justify-center gap-1.5 rounded-[12px] bg-white/[0.03] px-2.5 text-[12px] font-medium text-white/55 transition hover:bg-white/[0.07] hover:text-white/90"
            >
              <BugIcon size={13} />
              <span className="truncate">{language === 'fr' ? 'Signaler un bug' : 'Report bug'}</span>
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
