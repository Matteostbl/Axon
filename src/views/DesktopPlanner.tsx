import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, Reorder, useDragControls } from 'framer-motion';
import type { Game, PlannerItem, PlannerStatus } from '../types/game';
import type { GlobalGameSearchItem } from '../types/electron';
import type { TranslationDict } from '../i18n/translations';
import { autoFetchArtworksForGame, formatHours, openExternalUrl } from '../services/scannerService';
import {
  CalendarListIcon,
  CheckIcon,
  ChevronIcon,
  ClockIcon,
  GripIcon,
  PlayIcon,
  PlusIcon,
  SearchIcon,
  TrashIcon,
} from '../components/Icons';

interface DesktopPlannerProps {
  t: TranslationDict;
  language: 'fr' | 'en';
  games: Game[];
  items: PlannerItem[];
  steamGridDbApiKey?: string;
  onChangeItems: (next: PlannerItem[]) => void;
  onSelectGame: (game: Game) => void;
  onLaunchGame: (game: Game) => void;
  onShowToast: (msg: string) => void;
}

const WHEN_PRESETS_FR = [
  'Prochain jeu',
  'Cette semaine',
  'Ce mois-ci',
  'Mois prochain',
  'À la sortie',
  'Plus tard',
];

const WHEN_PRESETS_EN = [
  'Up Next',
  'This Week',
  'This Month',
  'Next Month',
  'On Release',
  'Later',
];

function buildDlCompareUrl(title: string, language: 'fr' | 'en'): string {
  const clean = title.replace(/[™®©]/g, '').trim();
  const host = language === 'fr' ? 'www.dlcompare.fr' : 'www.dlcompare.com';
  return `https://${host}/search?q=${encodeURIComponent(clean)}`;
}

interface QueueCardProps {
  item: PlannerItem;
  rank: number;
  total: number;
  linkedGame?: Game;
  language: 'fr' | 'en';
  editingId: string | null;
  onSetEditingId: (id: string | null) => void;
  onUpdateItem: (id: string, patch: Partial<PlannerItem>) => void;
  onMoveBy: (id: string, delta: number) => void;
  onMoveTop: (id: string) => void;
  onRemove: (id: string) => void;
  onSelectGame: (game: Game) => void;
  onLaunchGame: (game: Game) => void;
}

function PlannedQueueRow({
  item,
  rank,
  total,
  linkedGame,
  language,
  editingId,
  onSetEditingId,
  onUpdateItem,
  onMoveBy,
  onMoveTop,
  onRemove,
  onSelectGame,
  onLaunchGame,
}: QueueCardProps) {
  const dragControls = useDragControls();
  const fr = language === 'fr';
  const isEditing = editingId === item.id;
  const cover = linkedGame?.coverUrl || item.coverUrl;
  const estHours = item.estimatedHours ?? linkedGame?.hltb?.averageHours;
  const isFirst = rank === 1;
  const presets = fr ? WHEN_PRESETS_FR : WHEN_PRESETS_EN;

  const [draftWhen, setDraftWhen] = useState(item.targetWhen || '');
  const [draftHours, setDraftHours] = useState(estHours ? String(estHours) : '');
  const [draftNote, setDraftNote] = useState(item.note || '');

  useEffect(() => {
    if (isEditing) {
      setDraftWhen(item.targetWhen || '');
      setDraftHours(
        item.estimatedHours !== undefined
          ? String(item.estimatedHours)
          : linkedGame?.hltb?.averageHours
            ? String(linkedGame.hltb.averageHours)
            : ''
      );
      setDraftNote(item.note || '');
    }
  }, [isEditing, item, linkedGame]);

  const handleSaveEdit = () => {
    const parsedH = draftHours.trim() ? Number(draftHours.replace(',', '.')) : undefined;
    onUpdateItem(item.id, {
      targetWhen: draftWhen.trim() || undefined,
      estimatedHours:
        parsedH !== undefined && Number.isFinite(parsedH) && parsedH > 0
          ? Math.round(parsedH * 10) / 10
          : undefined,
      note: draftNote.trim() || undefined,
    });
    onSetEditingId(null);
  };

  return (
    <Reorder.Item
      value={item}
      dragListener={false}
      dragControls={dragControls}
      layout="position"
      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
      whileDrag={{
        scale: 1.015,
        boxShadow: '0 24px 56px rgba(0, 0, 0, 0.82)',
        zIndex: 40,
      }}
      className={`group relative rounded-[18px] transition-colors ${
        isFirst
          ? 'bg-white/[0.06]'
          : 'bg-white/[0.03] hover:bg-white/[0.055]'
      }`}
    >
      <div className="flex items-center gap-3.5 p-3.5 pr-4">
        {/* Drag Handle */}
        <div
          onPointerDown={(e) => dragControls.start(e)}
          title={fr ? 'Glisser pour réordonner' : 'Drag to reorder'}
          className="flex h-10 w-7 shrink-0 cursor-grab items-center justify-center rounded-[10px] text-white/25 transition hover:bg-white/[0.06] hover:text-white/70 active:cursor-grabbing"
        >
          <GripIcon size={16} />
        </div>

        {/* Minimal Monospace Priority Rank */}
        <div className="flex w-9 shrink-0 flex-col items-center justify-center">
          <div
            className={`flex h-8 w-8 items-center justify-center rounded-[10px] font-mono text-xs font-bold ${
              isFirst
                ? 'bg-white/[0.12] text-white'
                : 'bg-white/[0.045] text-white/50'
            }`}
          >
            {rank}
          </div>
        </div>

        {/* 2:3 Cover Jacket */}
        <button
          type="button"
          disabled={!linkedGame}
          onClick={() => linkedGame && onSelectGame(linkedGame)}
          className="relative h-[68px] w-[48px] shrink-0 overflow-hidden rounded-[9px] bg-white/[0.07] shadow-md transition enabled:cursor-pointer enabled:hover:scale-[1.03]"
        >
          {cover ? (
            <img src={cover} alt={item.title} className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-xs font-bold text-white/45">
              {item.title.slice(0, 2).toUpperCase()}
            </div>
          )}
        </button>

        {/* Core Metadata */}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!linkedGame}
              onClick={() => linkedGame && onSelectGame(linkedGame)}
              className="truncate text-[15px] font-semibold text-white/95 transition enabled:cursor-pointer enabled:hover:text-white"
            >
              {item.title}
            </button>

            {linkedGame?.installed ? (
              <span className="rounded-full bg-white/[0.07] px-2 py-0.5 text-[10px] font-medium text-white/70">
                {fr ? 'Installé' : 'Installed'}
              </span>
            ) : linkedGame ? (
              <span className="rounded-full bg-white/[0.05] px-2 py-0.5 text-[10px] font-medium text-white/45">
                {fr ? 'Bibliothèque' : 'In Library'}
              </span>
            ) : (
              <span className="rounded-full bg-white/[0.05] px-2 py-0.5 text-[10px] font-medium text-white/45">
                {fr ? 'Non possédé' : 'Not owned'}
              </span>
            )}
          </div>

          {/* Target When + Estimated Hours + Note */}
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-white/50">
            {item.targetWhen && (
              <button
                type="button"
                onClick={() => onSetEditingId(isEditing ? null : item.id)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-white/[0.06] px-2.5 py-0.5 text-[11px] font-medium text-white/80 transition hover:bg-white/[0.11]"
              >
                <CalendarListIcon size={11} className="text-white/55" />
                <span>{item.targetWhen}</span>
              </button>
            )}

            {estHours !== undefined && estHours > 0 && (
              <span className="inline-flex items-center gap-1 text-[11px] text-white/48">
                <ClockIcon size={12} className="text-white/35" />
                <span>~{estHours} h</span>
              </span>
            )}

            {linkedGame && linkedGame.playtimeHours > 0 && (
              <span className="text-[11px] text-white/40">
                · {formatHours(linkedGame.playtimeHours)} {fr ? 'jouées' : 'played'}
              </span>
            )}

            {item.note && (
              <span className="truncate text-[11px] italic text-white/45">
                « {item.note} »
              </span>
            )}

            {!item.targetWhen && !item.note && (
              <button
                type="button"
                onClick={() => onSetEditingId(isEditing ? null : item.id)}
                className="cursor-pointer text-[11px] text-white/32 transition hover:text-white/70"
              >
                {fr ? '+ Définir quand y jouer / note…' : '+ Set target date / note…'}
              </button>
            )}
          </div>
        </div>

        {/* Right Controls: Restrained Monochrome Actions */}
        <div className="flex shrink-0 items-center gap-1.5">
          {/* Precision ↑ / ↓ + Send to #1 */}
          <div className="flex items-center gap-0.5 rounded-[10px] bg-white/[0.04] p-0.5">
            <button
              type="button"
              disabled={rank === 1}
              onClick={() => onMoveBy(item.id, -1)}
              title={fr ? 'Monter dans la liste' : 'Move up'}
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[8px] text-white/55 transition hover:bg-white/[0.1] hover:text-white disabled:cursor-not-allowed disabled:opacity-25"
            >
              <ChevronIcon size={13} direction="up" />
            </button>
            <button
              type="button"
              disabled={rank === total}
              onClick={() => onMoveBy(item.id, 1)}
              title={fr ? 'Descendre dans la liste' : 'Move down'}
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[8px] text-white/55 transition hover:bg-white/[0.1] hover:text-white disabled:cursor-not-allowed disabled:opacity-25"
            >
              <ChevronIcon size={13} direction="down" />
            </button>
            {rank > 1 && (
              <button
                type="button"
                onClick={() => onMoveTop(item.id)}
                title={fr ? 'Passer en #1 (Prochain jeu)' : 'Move to #1 (Up Next)'}
                className="flex h-7 cursor-pointer items-center justify-center rounded-[8px] px-1.5 font-mono text-[10px] font-semibold text-white/65 transition hover:bg-white/[0.1] hover:text-white"
              >
                #1
              </button>
            )}
          </div>

          {/* Start Playing Now */}
          <button
            type="button"
            onClick={() => onUpdateItem(item.id, { status: 'playing' })}
            title={fr ? 'Passer en « En cours »' : 'Move to Currently Playing'}
            className="flex h-8 cursor-pointer items-center gap-1.5 rounded-[10px] bg-white/[0.06] px-2.5 text-[11.5px] font-medium text-white/80 transition hover:bg-white/[0.13] hover:text-white"
          >
            <PlayIcon size={11} />
            <span className="hidden md:inline">{fr ? 'En cours' : 'Start'}</span>
          </button>

          {/* Direct Launch if installed OR DLCompare price lookup if not owned yet! */}
          {linkedGame?.installed ? (
            <button
              type="button"
              onClick={() => onLaunchGame(linkedGame)}
              title={fr ? `Lancer ${linkedGame.title}` : `Launch ${linkedGame.title}`}
              className="hidden h-8 cursor-pointer items-center justify-center rounded-[10px] bg-white/95 px-3 text-[11px] font-bold text-[#07080B] transition hover:bg-white xl:flex"
            >
              {fr ? 'Jouer' : 'Play'}
            </button>
          ) : !linkedGame ? (
            <button
              type="button"
              onClick={() => void openExternalUrl(buildDlCompareUrl(item.title, language))}
              title={
                fr
                  ? `Comparer le prix de ${item.title} sur DLCompare`
                  : `Compare ${item.title} prices on DLCompare`
              }
              className="flex h-8 cursor-pointer items-center gap-1 rounded-[10px] bg-white/[0.06] px-2.5 text-[11px] font-medium text-white/75 transition hover:bg-white/[0.13] hover:text-white"
            >
              <span>DLCompare</span>
              <span className="text-[10px] opacity-70">↗</span>
            </button>
          ) : null}

          {/* Mark Completed */}
          <button
            type="button"
            onClick={() =>
              onUpdateItem(item.id, {
                status: 'completed',
                completedAt: new Date().toISOString(),
              })
            }
            title={fr ? 'Marquer comme terminé' : 'Mark as completed'}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-[10px] bg-white/[0.05] text-white/55 transition hover:bg-white/[0.13] hover:text-white"
          >
            <CheckIcon size={14} />
          </button>

          {/* Edit Target / Note */}
          <button
            type="button"
            onClick={() => onSetEditingId(isEditing ? null : item.id)}
            title={fr ? 'Modifier la date, durée ou note' : 'Edit target date, duration or note'}
            className={`flex h-8 w-8 cursor-pointer items-center justify-center rounded-[10px] transition ${
              isEditing
                ? 'bg-white/[0.16] text-white'
                : 'bg-white/[0.05] text-white/55 hover:bg-white/[0.13] hover:text-white'
            }`}
          >
            <CalendarListIcon size={13} />
          </button>

          {/* Remove */}
          <button
            type="button"
            onClick={() => onRemove(item.id)}
            title={fr ? 'Retirer du planning' : 'Remove from planner'}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-[10px] bg-white/[0.04] text-white/40 transition hover:bg-white/[0.12] hover:text-white/90"
          >
            <TrashIcon size={14} />
          </button>
        </div>
      </div>

      {/* Inline Editor Drawer */}
      <AnimatePresence initial={false}>
        {isEditing && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-hidden bg-black/20"
          >
            <div className="space-y-3 p-4">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-[10px] font-semibold tracking-[0.08em] text-white/45">
                  {fr ? 'Quand :' : 'When:'}
                </span>
                {presets.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setDraftWhen(p)}
                    className={`cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                      draftWhen === p
                        ? 'bg-white/95 text-[#07080B]'
                        : 'bg-white/[0.06] text-white/65 hover:bg-white/[0.12] hover:text-white'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                <input
                  type="text"
                  value={draftWhen}
                  onChange={(e) => setDraftWhen(e.target.value)}
                  placeholder={fr ? 'Période libre (ex: Janvier 2027, Vacances…)' : 'Custom target (e.g. Jan 2027…)'}
                  className="h-9 rounded-[10px] bg-[#07080B]/70 px-3 text-xs text-white/95 placeholder-white/30 outline-none focus:bg-[#07080B]/95 sm:col-span-4"
                />
                <input
                  type="text"
                  value={draftHours}
                  onChange={(e) => setDraftHours(e.target.value)}
                  placeholder={fr ? 'Durée estimée (heures)' : 'Est. hours'}
                  className="h-9 rounded-[10px] bg-[#07080B]/70 px-3 text-xs text-white/95 placeholder-white/30 outline-none focus:bg-[#07080B]/95 sm:col-span-2"
                />
                <input
                  type="text"
                  value={draftNote}
                  onChange={(e) => setDraftNote(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSaveEdit();
                  }}
                  placeholder={fr ? 'Note perso (ex: Faire en mode Difficile, avec DLC…)' : 'Personal note…'}
                  className="h-9 rounded-[10px] bg-[#07080B]/70 px-3 text-xs text-white/95 placeholder-white/30 outline-none focus:bg-[#07080B]/95 sm:col-span-4"
                />
                <div className="flex items-center justify-end gap-1.5 sm:col-span-2">
                  <button
                    type="button"
                    onClick={() => onSetEditingId(null)}
                    className="h-9 cursor-pointer rounded-[10px] bg-white/[0.06] px-3 text-xs font-medium text-white/70 transition hover:bg-white/[0.12]"
                  >
                    {fr ? 'Annuler' : 'Cancel'}
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveEdit}
                    className="h-9 cursor-pointer rounded-[10px] bg-white/95 px-3.5 text-xs font-bold text-[#07080B] transition hover:bg-white"
                  >
                    OK
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </Reorder.Item>
  );
}

export const DesktopPlanner = memo(function DesktopPlanner({
  language,
  games,
  items,
  steamGridDbApiKey,
  onChangeItems,
  onSelectGame,
  onLaunchGame,
  onShowToast,
}: DesktopPlannerProps) {
  const fr = language === 'fr';
  const [filterTab, setFilterTab] = useState<'active' | 'completed' | 'all'>('active');
  const [query, setQuery] = useState('');
  const [targetWhenInput, setTargetWhenInput] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [globalResults, setGlobalResults] = useState<GlobalGameSearchItem[]>([]);
  const [searchingGlobal, setSearchingGlobal] = useState(false);
  const searchWrapRef = useRef<HTMLDivElement | null>(null);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2 || !window.komaWindow?.searchGlobalGames) {
      setGlobalResults([]);
      setSearchingGlobal(false);
      return;
    }
    let cancelled = false;
    setSearchingGlobal(true);
    const timer = setTimeout(() => {
      void window.komaWindow
        ?.searchGlobalGames?.(q)
        .then((res) => {
          if (!cancelled) {
            setGlobalResults(Array.isArray(res) ? res : []);
            setSearchingGlobal(false);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setGlobalResults([]);
            setSearchingGlobal(false);
          }
        });
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, []);

  const gameById = useMemo(() => new Map(games.map((g) => [g.id, g])), [games]);
  const plannedGameIds = useMemo(
    () => new Set(items.filter((i) => i.gameId).map((i) => i.gameId!)),
    [items]
  );
  const plannedTitlesLower = useMemo(
    () => new Set(items.map((i) => i.title.trim().toLowerCase())),
    [items]
  );
  const libraryByTitleLower = useMemo(() => {
    const m = new Map<string, Game>();
    for (const g of games) {
      if (!g.isHidden) m.set(g.title.trim().toLowerCase(), g);
    }
    return m;
  }, [games]);

  // Split items cleanly into the 3 statuses while preserving exact array order!
  const playingItems = useMemo(() => items.filter((i) => i.status === 'playing'), [items]);
  const plannedItems = useMemo(() => items.filter((i) => i.status === 'planned'), [items]);
  const completedItems = useMemo(() => items.filter((i) => i.status === 'completed'), [items]);

  const totalEstimatedHours = useMemo(() => {
    const active = [...playingItems, ...plannedItems];
    return Math.round(
      active.reduce((acc, it) => {
        const g = it.gameId ? gameById.get(it.gameId) : undefined;
        const h = it.estimatedHours ?? g?.hltb?.averageHours ?? 0;
        return acc + h;
      }, 0)
    );
  }, [playingItems, plannedItems, gameById]);

  // Autocomplete matches from AXON library
  const librarySuggestions = useMemo(() => {
    const q = query.trim().toLowerCase();
    const visible = games.filter((g) => !g.isHidden);
    if (!q) {
      // Suggest unplayed / installed library games first when focusing the input
      return [...visible]
        .filter((g) => !plannedGameIds.has(g.id))
        .sort((a, b) => {
          if (a.installed !== b.installed) return a.installed ? -1 : 1;
          return a.playtimeHours - b.playtimeHours;
        })
        .slice(0, 7);
    }
    return visible
      .filter((g) => g.title.toLowerCase().includes(q))
      .sort((a, b) => {
        const aStarts = a.title.toLowerCase().startsWith(q) ? 0 : 1;
        const bStarts = b.title.toLowerCase().startsWith(q) ? 0 : 1;
        if (aStarts !== bStarts) return aStarts - bStarts;
        return a.title.localeCompare(b.title);
      })
      .slice(0, 8);
  }, [games, query, plannedGameIds]);

  const enrichCustomPlannerItem = (itemId: string, title: string) => {
    void autoFetchArtworksForGame({
      gameId: itemId,
      title,
      steamGridDbApiKey,
      downloadLocal: true,
    }).then((art) => {
      if (art?.ok && art.coverUrl) {
        onChangeItems(
          itemsRef.current.map((it) =>
            it.id === itemId && !it.coverUrl ? { ...it, coverUrl: art.coverUrl } : it
          )
        );
      }
    });

    if (window.komaWindow?.getHltb) {
      void window.komaWindow.getHltb({ title }).then((hltb) => {
        if (hltb && hltb.averageHours > 0) {
          onChangeItems(
            itemsRef.current.map((it) =>
              it.id === itemId && it.estimatedHours === undefined
                ? { ...it, estimatedHours: hltb.averageHours }
                : it
            )
          );
        }
      });
    }
  };

  const handleAddFromLibrary = (game: Game, status: PlannerStatus = 'planned') => {
    const existing = items.find((i) => i.gameId === game.id);
    if (existing) {
      onShowToast(
        fr ? `« ${game.title} » est déjà dans ton planning` : `"${game.title}" is already in your planner`
      );
      setQuery('');
      setDropdownOpen(false);
      return;
    }
    const newItem: PlannerItem = {
      id: `plan-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      gameId: game.id,
      title: game.title,
      coverUrl: game.coverUrl,
      platform: game.platform,
      status,
      targetWhen: targetWhenInput.trim() || undefined,
      estimatedHours: game.hltb?.averageHours,
      addedAt: new Date().toISOString(),
    };
    onChangeItems([...items, newItem]);
    setQuery('');
    setTargetWhenInput('');
    setDropdownOpen(false);
    onShowToast(
      fr ? `« ${game.title} » ajouté au planning` : `"${game.title}" added to planner`
    );

    if (!game.hltb?.averageHours && window.komaWindow?.getHltb) {
      void window.komaWindow.getHltb({ title: game.title, steamAppId: game.steamAppId }).then((hltb) => {
        if (hltb && hltb.averageHours > 0) {
          onChangeItems(
            itemsRef.current.map((it) =>
              it.id === newItem.id && it.estimatedHours === undefined
                ? { ...it, estimatedHours: hltb.averageHours }
                : it
            )
          );
        }
      });
    }
  };

  const handleAddFromGlobal = (entry: GlobalGameSearchItem) => {
    const matchedLib = libraryByTitleLower.get(entry.title.trim().toLowerCase());
    if (matchedLib && !plannedGameIds.has(matchedLib.id)) {
      handleAddFromLibrary(matchedLib);
      return;
    }
    if (plannedTitlesLower.has(entry.title.trim().toLowerCase())) {
      onShowToast(
        fr
          ? `« ${entry.title} » est déjà dans ton planning`
          : `"${entry.title}" is already in your planner`
      );
      setQuery('');
      setDropdownOpen(false);
      return;
    }

    const newItem: PlannerItem = {
      id: `plan-global-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      gameId: matchedLib?.id,
      title: entry.title,
      coverUrl: entry.coverUrl || matchedLib?.coverUrl || undefined,
      platform: matchedLib?.platform || 'custom',
      status: 'planned',
      targetWhen: targetWhenInput.trim() || undefined,
      estimatedHours: matchedLib?.hltb?.averageHours,
      addedAt: new Date().toISOString(),
    };
    onChangeItems([...items, newItem]);
    setQuery('');
    setTargetWhenInput('');
    setDropdownOpen(false);
    onShowToast(
      fr ? `« ${entry.title} » ajouté au planning` : `"${entry.title}" added to planner`
    );

    // Fetch exact IGDB cover by Backloggd slug if not already preloaded in results
    if (!newItem.coverUrl && entry.slug && window.komaWindow?.getGlobalGameCover) {
      void window.komaWindow.getGlobalGameCover(entry.slug).then((cov) => {
        if (cov) {
          onChangeItems(
            itemsRef.current.map((it) =>
              it.id === newItem.id && !it.coverUrl ? { ...it, coverUrl: cov } : it
            )
          );
        } else {
          enrichCustomPlannerItem(newItem.id, entry.title);
        }
      });
    } else if (!newItem.coverUrl) {
      enrichCustomPlannerItem(newItem.id, entry.title);
    }

    // Fetch HLTB duration estimate in background
    if (newItem.estimatedHours === undefined && window.komaWindow?.getHltb) {
      void window.komaWindow.getHltb({ title: entry.title }).then((hltb) => {
        if (hltb && hltb.averageHours > 0) {
          onChangeItems(
            itemsRef.current.map((it) =>
              it.id === newItem.id && it.estimatedHours === undefined
                ? { ...it, estimatedHours: hltb.averageHours }
                : it
            )
          );
        }
      });
    }
  };

  const handleAddCustomTitle = (rawTitle?: string) => {
    const clean = (rawTitle ?? query).trim();
    if (!clean) return;

    // If exact title matches a library game not yet planned, link it automatically!
    const exactMatch = games.find(
      (g) => !g.isHidden && g.title.toLowerCase() === clean.toLowerCase()
    );
    if (exactMatch && !plannedGameIds.has(exactMatch.id)) {
      handleAddFromLibrary(exactMatch);
      return;
    }

    const newItem: PlannerItem = {
      id: `plan-custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: clean,
      platform: 'custom',
      status: 'planned',
      targetWhen: targetWhenInput.trim() || undefined,
      addedAt: new Date().toISOString(),
    };
    onChangeItems([...items, newItem]);
    setQuery('');
    setTargetWhenInput('');
    setDropdownOpen(false);
    onShowToast(fr ? `« ${clean} » ajouté au planning` : `"${clean}" added to planner`);
    enrichCustomPlannerItem(newItem.id, clean);
  };

  const handleUpdateItem = (id: string, patch: Partial<PlannerItem>) => {
    onChangeItems(items.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  };

  const handleRemoveItem = (id: string) => {
    onChangeItems(items.filter((it) => it.id !== id));
  };

  // Drag-and-drop reorder ONLY updates the 'planned' queue order while keeping 'playing' & 'completed' intact
  const handleReorderPlanned = (reorderedPlanned: PlannerItem[]) => {
    onChangeItems([...playingItems, ...reorderedPlanned, ...completedItems]);
  };

  const handleMovePlannedBy = (id: string, delta: number) => {
    const idx = plannedItems.findIndex((i) => i.id === id);
    if (idx < 0) return;
    const nextIdx = Math.max(0, Math.min(plannedItems.length - 1, idx + delta));
    if (nextIdx === idx) return;
    const copy = [...plannedItems];
    const [moved] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, moved);
    handleReorderPlanned(copy);
  };

  const handleMovePlannedTop = (id: string) => {
    const idx = plannedItems.findIndex((i) => i.id === id);
    if (idx <= 0) return;
    const copy = [...plannedItems];
    const [moved] = copy.splice(idx, 1);
    copy.unshift(moved);
    handleReorderPlanned(copy);
  };

  return (
    <div className="relative flex h-full flex-1 flex-col overflow-hidden">
      <div className="relative z-10 mt-[84px] flex flex-1 flex-col overflow-y-auto px-[36px] pt-[12px] pb-[48px] xl:px-[48px]">
        <div className="mx-auto w-full max-w-[1220px] space-y-6">
          {/* Header Row */}
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-[28px] font-extrabold tracking-tight text-white/95">
                {fr ? 'Planning' : 'Game Planner'}
              </h1>
              <p className="mt-1 text-[13px] text-white/48">
                {fr
                  ? `${playingItems.length} en cours · ${plannedItems.length} dans la file · ${completedItems.length} terminés${totalEstimatedHours > 0 ? ` · ~${totalEstimatedHours} h prévues` : ''}`
                  : `${playingItems.length} playing · ${plannedItems.length} queued · ${completedItems.length} completed${totalEstimatedHours > 0 ? ` · ~${totalEstimatedHours}h estimated` : ''}`}
              </p>
            </div>

            {/* Filter Tabs */}
            <div className="flex items-center gap-1 rounded-[14px] bg-white/[0.045] p-1">
              {(
                [
                  { id: 'active', label: fr ? `À faire (${playingItems.length + plannedItems.length})` : `Active (${playingItems.length + plannedItems.length})` },
                  { id: 'completed', label: fr ? `Terminés (${completedItems.length})` : `Completed (${completedItems.length})` },
                  { id: 'all', label: fr ? 'Tout' : 'All' },
                ] as { id: 'active' | 'completed' | 'all'; label: string }[]
              ).map((tab) => {
                const active = filterTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilterTab(tab.id)}
                    className={`relative cursor-pointer rounded-[10px] px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                      active ? 'text-white' : 'text-white/55 hover:text-white/85'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="axon-planner-filter-pill"
                        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                        className="pointer-events-none absolute inset-0 rounded-[10px] bg-white/[0.12]"
                      />
                    )}
                    <span className="relative z-10">{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quick-Add Bar (Library Search + Any Custom Game Title + Target Period) */}
          <div ref={searchWrapRef} className="relative z-30 rounded-[22px] bg-white/[0.04] p-3.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative flex h-[44px] min-w-[240px] flex-1 items-center gap-2.5 rounded-[14px] bg-[#07080B]/65 px-3.5">
                <SearchIcon size={15} className="shrink-0 text-white/45" />
                <input
                  type="text"
                  value={query}
                  onFocus={() => setDropdownOpen(true)}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setDropdownOpen(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && query.trim()) {
                      e.preventDefault();
                      handleAddCustomTitle();
                    }
                    if (e.key === 'Escape') setDropdownOpen(false);
                  }}
                  placeholder={
                    fr
                      ? 'Ajouter un jeu de ta bibliothèque ou n’importe quel titre (ex: GTA VI, Clair Obscur…)'
                      : 'Add a library game or type any game title (e.g. GTA VI, Silksong…)'
                  }
                  className="w-full bg-transparent text-[13.5px] text-white/95 placeholder-white/35 outline-none"
                />
              </div>

              <div className="flex h-[44px] w-[195px] items-center gap-2 rounded-[14px] bg-[#07080B]/65 px-3">
                <CalendarListIcon size={14} className="shrink-0 text-white/40" />
                <input
                  type="text"
                  value={targetWhenInput}
                  onChange={(e) => setTargetWhenInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && query.trim()) {
                      e.preventDefault();
                      handleAddCustomTitle();
                    }
                  }}
                  placeholder={fr ? 'Quand ? (optionnel)' : 'When? (optional)'}
                  className="w-full bg-transparent text-xs text-white/90 placeholder-white/35 outline-none"
                />
              </div>

              <button
                type="button"
                disabled={!query.trim()}
                onClick={() => handleAddCustomTitle()}
                className="flex h-[44px] cursor-pointer items-center gap-2 rounded-[14px] bg-white/95 px-5 text-xs font-bold text-[#07080B] transition hover:bg-white disabled:cursor-not-allowed disabled:bg-white/[0.07] disabled:text-white/35"
              >
                <PlusIcon size={15} />
                <span>{fr ? 'Ajouter' : 'Add'}</span>
              </button>
            </div>

            {/* Autocomplete Dropdown (Global IGDB Database + Local Library + Custom Entry) */}
            <AnimatePresence>
              {dropdownOpen &&
                (query.trim().length > 0 || librarySuggestions.length > 0) && (
                  <motion.div
                    initial={{ opacity: 0, y: -6, scale: 0.99 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.99 }}
                    transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
                    className="absolute top-[calc(100%+8px)] right-0 left-0 z-50 overflow-hidden rounded-[18px] bg-[#14151C]/98 p-2 shadow-[0_24px_64px_rgba(0,0,0,0.88)] backdrop-blur-2xl"
                  >
                    <div className="max-h-[420px] space-y-2 overflow-y-auto pr-0.5">
                      {/* Global Game Database Recommendations (IGDB via Backloggd — All Platforms!) */}
                      {query.trim().length >= 2 && (
                        <div>
                          <div className="flex items-center justify-between px-3 py-1">
                            <span className="text-[10px] font-semibold tracking-[0.08em] text-white/45">
                              {fr
                                ? `Catalogue mondial (${globalResults.length})`
                                : `Global Catalog (${globalResults.length})`}
                            </span>
                            {searchingGlobal && (
                              <span className="text-[10px] font-medium text-white/45">
                                {fr ? 'Recherche…' : 'Searching…'}
                              </span>
                            )}
                          </div>

                          {searchingGlobal && globalResults.length === 0 ? (
                            <div className="space-y-1.5 px-2 py-1">
                              {[0, 1, 2].map((s) => (
                                <div
                                  key={s}
                                  className="flex items-center gap-3 rounded-[11px] bg-white/[0.03] px-3 py-2"
                                >
                                  <div className="h-11 w-8 animate-pulse rounded-[6px] bg-white/[0.08]" />
                                  <div className="flex-1 space-y-1.5">
                                    <div className="h-3 w-44 animate-pulse rounded bg-white/[0.08]" />
                                    <div className="h-2.5 w-28 animate-pulse rounded bg-white/[0.05]" />
                                  </div>
                                </div>
                              ))}
                            </div>
                          ) : globalResults.length > 0 ? (
                            <div className="space-y-0.5">
                              {globalResults.map((entry) => {
                                const libMatch = libraryByTitleLower.get(
                                  entry.title.trim().toLowerCase()
                                );
                                const already =
                                  plannedTitlesLower.has(entry.title.trim().toLowerCase()) ||
                                  Boolean(libMatch && plannedGameIds.has(libMatch.id));
                                const thumb = entry.coverUrl || libMatch?.coverUrl;
                                return (
                                  <button
                                    key={entry.id}
                                    type="button"
                                    disabled={already}
                                    onClick={() => handleAddFromGlobal(entry)}
                                    className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-[11px] px-3 py-2 text-left transition hover:bg-white/[0.07] disabled:cursor-default disabled:opacity-45"
                                  >
                                    <div className="flex min-w-0 items-center gap-3">
                                      <div className="h-[46px] w-[34px] shrink-0 overflow-hidden rounded-[6px] bg-white/[0.07] shadow-sm">
                                        {thumb ? (
                                          <img
                                            src={thumb}
                                            alt=""
                                            loading="lazy"
                                            className="h-full w-full object-cover"
                                          />
                                        ) : (
                                          <div className="flex h-full w-full items-center justify-center text-[10px] font-bold text-white/40">
                                            {entry.title.slice(0, 2).toUpperCase()}
                                          </div>
                                        )}
                                      </div>
                                      <div className="min-w-0">
                                        <div className="flex items-center gap-2">
                                          <span className="truncate text-[13px] font-semibold text-white/95">
                                            {entry.title}
                                          </span>
                                          {entry.year && (
                                            <span className="shrink-0 rounded bg-white/[0.07] px-1.5 py-[1px] font-mono text-[10px] font-semibold text-white/60">
                                              {entry.year}
                                            </span>
                                          )}
                                          {libMatch && (
                                            <span className="shrink-0 rounded-full bg-white/[0.09] px-2 py-[1px] text-[9.5px] font-medium text-white/75">
                                              {libMatch.installed
                                                ? fr
                                                  ? 'Installé'
                                                  : 'Installed'
                                                : fr
                                                  ? 'Possédé'
                                                  : 'Owned'}
                                            </span>
                                          )}
                                        </div>
                                        {entry.platforms.length > 0 && (
                                          <div className="mt-0.5 truncate text-[10.5px] text-white/45">
                                            {entry.platforms.join(' · ')}
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                    <span className="shrink-0 text-[11px] font-medium text-white/60">
                                      {already
                                        ? fr
                                          ? 'Déjà ajouté'
                                          : 'Added'
                                        : fr
                                          ? '+ Ajouter'
                                          : '+ Add'}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          ) : null}
                        </div>
                      )}

                      {/* Local AXON Library Suggestions (especially helpful before typing or for local/manual games) */}
                      {librarySuggestions.length > 0 &&
                        (query.trim().length < 2 || globalResults.length < 4) && (
                          <div>
                            <div className="px-3 py-1 text-[10px] font-semibold tracking-[0.08em] text-white/40">
                              {query.trim()
                                ? fr
                                  ? 'Dans ta bibliothèque AXON'
                                  : 'From your AXON library'
                                : fr
                                  ? 'Suggestions de ta bibliothèque'
                                  : 'Suggestions from your library'}
                            </div>
                            <div className="space-y-0.5">
                              {librarySuggestions.map((g) => {
                                const already = plannedGameIds.has(g.id);
                                return (
                                  <button
                                    key={g.id}
                                    type="button"
                                    disabled={already}
                                    onClick={() => handleAddFromLibrary(g)}
                                    className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-[11px] px-3 py-2 text-left transition hover:bg-white/[0.06] disabled:cursor-default disabled:opacity-45"
                                  >
                                    <div className="flex min-w-0 items-center gap-3">
                                      <img
                                        src={g.iconUrl || g.coverUrl}
                                        alt=""
                                        className="h-8 w-8 shrink-0 rounded-[7px] object-cover"
                                      />
                                      <div className="min-w-0">
                                        <div className="truncate text-xs font-semibold text-white/95">
                                          {g.title}
                                        </div>
                                        <div className="text-[10.5px] text-white/45">
                                          {g.installed
                                            ? fr
                                              ? 'Installé'
                                              : 'Installed'
                                            : g.platform.toUpperCase()}
                                          {g.hltb?.averageHours ? ` · ~${g.hltb.averageHours} h` : ''}
                                          {g.playtimeHours > 0
                                            ? ` · ${formatHours(g.playtimeHours)}`
                                            : ''}
                                        </div>
                                      </div>
                                    </div>
                                    <span className="shrink-0 text-[11px] font-medium text-white/60">
                                      {already
                                        ? fr
                                          ? 'Déjà ajouté'
                                          : 'Added'
                                        : fr
                                          ? '+ Ajouter'
                                          : '+ Add'}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}

                      {/* Direct custom fallback entry at bottom */}
                      {query.trim().length > 0 && (
                        <div className="pt-1.5">
                          <button
                            type="button"
                            onClick={() => handleAddCustomTitle()}
                            className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-[11px] bg-white/[0.035] px-3 py-2 text-left transition hover:bg-white/[0.08]"
                          >
                            <div className="flex items-center gap-2.5">
                              <PlusIcon size={14} className="text-white/60" />
                              <span className="text-xs font-medium text-white/85">
                                {fr
                                  ? `Ajouter « ${query.trim()} » comme titre libre`
                                  : `Add "${query.trim()}" as custom title`}
                              </span>
                            </div>
                            <span className="rounded-full bg-white/[0.08] px-2 py-0.5 text-[10px] font-semibold text-white/70">
                              Entrée ↵
                            </span>
                          </button>
                        </div>
                      )}
                    </div>
                  </motion.div>
                )}
            </AnimatePresence>
          </div>

          {/* SECTION 1: En cours (Currently Playing — Restrained Smoked Glass) */}
          {(filterTab === 'active' || filterTab === 'all') && playingItems.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center gap-2">
                <h2 className="text-xs font-semibold tracking-[0.1em] text-white/50">
                  {fr ? `En cours (${playingItems.length})` : `Currently Playing (${playingItems.length})`}
                </h2>
              </div>

              <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
                {playingItems.map((it) => {
                  const linked = it.gameId ? gameById.get(it.gameId) : undefined;
                  const cover = linked?.coverUrl || it.coverUrl;
                  const est = it.estimatedHours ?? linked?.hltb?.averageHours;
                  return (
                    <div
                      key={it.id}
                      className="flex items-center gap-4 rounded-[20px] bg-white/[0.05] p-4"
                    >
                      <button
                        type="button"
                        disabled={!linked}
                        onClick={() => linked && onSelectGame(linked)}
                        className="h-[84px] w-[58px] shrink-0 overflow-hidden rounded-[10px] bg-white/[0.08] shadow-lg enabled:cursor-pointer"
                      >
                        {cover ? (
                          <img src={cover} alt={it.title} className="h-full w-full object-cover" />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-sm font-bold text-white/50">
                            {it.title.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                      </button>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="rounded-full bg-white/[0.09] px-2 py-0.5 text-[9.5px] font-semibold text-white/80">
                            {fr ? 'En cours' : 'Playing'}
                          </span>
                          {it.targetWhen && (
                            <span className="text-[11px] text-white/45">{it.targetWhen}</span>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={!linked}
                          onClick={() => linked && onSelectGame(linked)}
                          className="mt-1 block max-w-full truncate text-base font-bold text-white/95 enabled:cursor-pointer enabled:hover:text-white"
                        >
                          {it.title}
                        </button>
                        <div className="mt-1 flex items-center gap-2 text-xs text-white/48">
                          {linked && linked.playtimeHours > 0 && (
                            <span>{formatHours(linked.playtimeHours)}</span>
                          )}
                          {est && est > 0 && (
                            <span>
                              {linked && linked.playtimeHours > 0 ? `/ ~${est} h` : `~${est} h`}
                            </span>
                          )}
                          {it.note && <span className="truncate italic">· {it.note}</span>}
                        </div>

                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          {linked?.installed ? (
                            <button
                              type="button"
                              onClick={() => onLaunchGame(linked)}
                              className="flex h-8 cursor-pointer items-center gap-1.5 rounded-full bg-white px-3.5 text-xs font-bold text-[#07080B] transition hover:brightness-95"
                            >
                              <PlayIcon size={11} />
                              <span>{fr ? 'Jouer' : 'Play'}</span>
                            </button>
                          ) : !linked ? (
                            <button
                              type="button"
                              onClick={() => void openExternalUrl(buildDlCompareUrl(it.title, language))}
                              className="flex h-8 cursor-pointer items-center gap-1 rounded-full bg-white/[0.08] px-3 text-xs font-medium text-white/85 transition hover:bg-white/[0.15] hover:text-white"
                            >
                              <span>DLCompare</span>
                              <span className="text-[10px] opacity-70">↗</span>
                            </button>
                          ) : null}
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateItem(it.id, {
                                status: 'completed',
                                completedAt: new Date().toISOString(),
                              })
                            }
                            className="flex h-8 cursor-pointer items-center gap-1.5 rounded-full bg-white/[0.08] px-3 text-xs font-medium text-white/85 transition hover:bg-white/[0.16] hover:text-white"
                          >
                            <CheckIcon size={13} />
                            <span>{fr ? 'Terminé' : 'Finished'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUpdateItem(it.id, { status: 'planned' })}
                            className="h-8 cursor-pointer rounded-full bg-white/[0.05] px-3 text-[11px] font-medium text-white/55 transition hover:bg-white/[0.11] hover:text-white"
                          >
                            {fr ? 'Remettre en file' : 'Back to Queue'}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* SECTION 2: Ordered Priority Queue (Drag & Drop!) */}
          {(filterTab === 'active' || filterTab === 'all') && (
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xs font-semibold tracking-[0.1em] text-white/50">
                  {fr
                    ? `File d'attente (${plannedItems.length})`
                    : `Priority Queue (${plannedItems.length})`}
                </h2>
                {plannedItems.length > 1 && (
                  <span className="text-[11px] text-white/35">
                    {fr
                      ? 'Glisse la poignée à gauche ou utilise ↑ ↓ pour réordonner'
                      : 'Drag the left handle or use ↑ ↓ to reorder'}
                  </span>
                )}
              </div>

              {plannedItems.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-[20px] bg-white/[0.025] px-6 py-14 text-center">
                  <div className="flex h-11 w-11 items-center justify-center rounded-[14px] bg-white/[0.06] text-white/60">
                    <CalendarListIcon size={20} />
                  </div>
                  <div className="mt-3 text-sm font-semibold text-white/88">
                    {fr ? 'Ton planning est vide' : 'Your planner is empty'}
                  </div>
                  <p className="mt-1 max-w-md text-xs text-white/42">
                    {fr
                      ? 'Recherche n’importe quel jeu ci-dessus et ordonne ta liste dans l’ordre où tu veux y jouer.'
                      : 'Search any game above and arrange your list in the order you want to play.'}
                  </p>
                </div>
              ) : (
                <Reorder.Group
                  axis="y"
                  values={plannedItems}
                  onReorder={handleReorderPlanned}
                  className="space-y-2.5"
                >
                  {plannedItems.map((it, idx) => (
                    <PlannedQueueRow
                      key={it.id}
                      item={it}
                      rank={idx + 1}
                      total={plannedItems.length}
                      linkedGame={it.gameId ? gameById.get(it.gameId) : undefined}
                      language={language}
                      editingId={editingId}
                      onSetEditingId={setEditingId}
                      onUpdateItem={handleUpdateItem}
                      onMoveBy={handleMovePlannedBy}
                      onMoveTop={handleMovePlannedTop}
                      onRemove={handleRemoveItem}
                      onSelectGame={onSelectGame}
                      onLaunchGame={onLaunchGame}
                    />
                  ))}
                </Reorder.Group>
              )}
            </section>
          )}

          {/* SECTION 3: Completed Games */}
          {(filterTab === 'completed' || (filterTab === 'all' && completedItems.length > 0)) && (
            <section className="space-y-3">
              <h2 className="text-xs font-semibold tracking-[0.1em] text-white/50">
                {fr ? `Terminés (${completedItems.length})` : `Completed (${completedItems.length})`}
              </h2>

              {completedItems.length === 0 ? (
                <div className="rounded-[20px] bg-white/[0.025] py-10 text-center text-xs text-white/45">
                  {fr
                    ? 'Aucun jeu marqué terminé pour le moment — coche ✓ dès que tu finis un jeu !'
                    : 'No completed games yet — click ✓ when you finish a game!'}
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {completedItems.map((it) => {
                    const linked = it.gameId ? gameById.get(it.gameId) : undefined;
                    const cover = linked?.coverUrl || it.coverUrl;
                    const doneDate = it.completedAt
                      ? new Date(it.completedAt).toLocaleDateString(fr ? 'fr-FR' : 'en-US', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })
                      : null;
                    return (
                      <div
                        key={it.id}
                        className="flex items-center gap-3 rounded-[16px] bg-white/[0.03] p-3"
                      >
                        <button
                          type="button"
                          disabled={!linked}
                          onClick={() => linked && onSelectGame(linked)}
                          className="h-[54px] w-[38px] shrink-0 overflow-hidden rounded-[7px] bg-white/[0.07] enabled:cursor-pointer"
                        >
                          {cover ? (
                            <img src={cover} alt={it.title} className="h-full w-full object-cover" />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-[10px] font-bold text-white/50">
                              {it.title.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                        </button>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-bold text-white/90">
                            {it.title}
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-white/50">
                            <CheckIcon size={11} />
                            <span>{doneDate ? `${fr ? 'Fini le' : 'Done'} ${doneDate}` : fr ? 'Terminé' : 'Completed'}</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleUpdateItem(it.id, { status: 'planned' })}
                            title={fr ? 'Remettre dans la file' : 'Move back to queue'}
                            className="h-7 cursor-pointer rounded-[8px] bg-white/[0.05] px-2 text-[10px] font-semibold text-white/60 transition hover:bg-white/[0.12] hover:text-white"
                          >
                            ↺
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveItem(it.id)}
                            title={fr ? 'Supprimer' : 'Delete'}
                            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[8px] bg-white/[0.04] text-white/40 transition hover:bg-white/[0.12] hover:text-white/90"
                          >
                            <TrashIcon size={12} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
});
