import { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { Game, GameCollection } from '../types/game';
import type { TranslationDict } from '../i18n/translations';
import {
  CalendarListIcon,
  DownloadIcon,
  EyeOffIcon,
  FolderIcon,
  ImageIcon,
  MoreIcon,
  PlayIcon,
  StarIcon,
} from './Icons';

export interface ContextMenuState {
  game: Game;
  x: number;
  y: number;
}

interface GameContextMenuProps {
  menu: ContextMenuState | null;
  t: TranslationDict;
  collections: GameCollection[];
  isInPlanner?: boolean;
  onClose: () => void;
  onPlay: (game: Game) => void;
  onInstall: (game: Game) => void;
  onOpenDetail: (game: Game) => void;
  onToggleFavorite: (gameId: string) => void;
  onTogglePlanner?: (game: Game) => void;
  onToggleCollection: (gameId: string, collectionId: string) => void;
  onOpenProperties: (game: Game, initialTab: 'launch' | 'playtime' | 'artworks') => void;
  onOpenFolder: (game: Game) => void;
  onOpenBackloggd: (game: Game) => void;
  onToggleHidden: (gameId: string) => void;
  onRemoveManual: (gameId: string) => void;
}

export function GameContextMenu({
  menu,
  t,
  collections,
  isInPlanner,
  onClose,
  onPlay,
  onInstall,
  onOpenDetail,
  onToggleFavorite,
  onTogglePlanner,
  onToggleCollection,
  onOpenProperties,
  onOpenFolder,
  onOpenBackloggd,
  onToggleHidden,
  onRemoveManual,
}: GameContextMenuProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menu) return;
    const handleMouseDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('keydown', handleKey);
    window.addEventListener('scroll', onClose, true);
    return () => {
      window.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('scroll', onClose, true);
    };
  }, [menu, onClose]);

  const menuW = 256;
  const menuH = collections.length > 0 ? 430 : 360;
  const left = menu ? Math.min(menu.x, window.innerWidth - menuW - 12) : 0;
  const top = menu ? Math.min(menu.y, window.innerHeight - menuH - 12) : 0;

  return (
    <AnimatePresence>
      {menu && (
        <motion.div
          ref={menuRef}
          initial={{ opacity: 0, scale: 0.95, y: -4 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96 }}
          transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
          style={{ left: Math.max(12, left), top: Math.max(12, top), width: menuW }}
          className="fixed z-[100] overflow-hidden rounded-[16px] bg-[#16171D]/96 p-1.5 shadow-[0_24px_64px_rgba(0,0,0,0.85)] backdrop-blur-2xl"
        >
          {/* Primary Action (Play or Install — Steam style) */}
          {menu.game.installed ? (
            <button
              type="button"
              onClick={() => {
                onPlay(menu.game);
                onClose();
              }}
              className="mb-1 flex w-full cursor-pointer items-center gap-2.5 rounded-[11px] bg-white/95 px-3 py-2.5 text-left text-[13px] font-bold text-[#07080B] transition hover:bg-white"
            >
              <PlayIcon size={14} />
              <span className="truncate">{t.ctxPlay}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                onInstall(menu.game);
                onClose();
              }}
              className="mb-1 flex w-full cursor-pointer items-center gap-2.5 rounded-[11px] bg-white/[0.1] px-3 py-2.5 text-left text-[13px] font-semibold text-white/95 transition hover:bg-white/[0.16]"
            >
              <DownloadIcon size={15} />
              <span className="truncate">{t.ctxInstall}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              onOpenDetail(menu.game);
              onClose();
            }}
            className="flex w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-3 py-2 text-left text-[13px] text-white/85 transition hover:bg-white/[0.07] hover:text-white"
          >
            <MoreIcon size={14} className="text-white/55" />
            <span>{t.ctxOpenDetail}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onToggleFavorite(menu.game.id);
              onClose();
            }}
            className="flex w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-3 py-2 text-left text-[13px] text-white/85 transition hover:bg-white/[0.07] hover:text-white"
          >
            <StarIcon
              size={14}
              filled={Boolean(menu.game.isFavorite)}
              className={menu.game.isFavorite ? 'text-koma-accent' : 'text-white/55'}
            />
            <span>{menu.game.isFavorite ? t.ctxRemoveFavorite : t.ctxAddFavorite}</span>
          </button>

          {onTogglePlanner && (
            <button
              type="button"
              onClick={() => {
                onTogglePlanner(menu.game);
                onClose();
              }}
              className="flex w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-3 py-2 text-left text-[13px] text-white/85 transition hover:bg-white/[0.07] hover:text-white"
            >
              <CalendarListIcon
                size={14}
                className={isInPlanner ? 'text-koma-accent' : 'text-white/55'}
              />
              <span>{isInPlanner ? t.ctxRemovePlanner : t.ctxAddPlanner}</span>
            </button>
          )}

          {collections.length > 0 && (
            <>
              <div className="my-1 h-px bg-white/[0.07]" />
              <div className="px-2.5 py-1.5">
                <div className="mb-1.5 text-[10px] font-semibold tracking-[0.08em] text-white/40">
                  {t.ctxCollections}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {collections.map((col) => {
                    const active = (menu.game.collectionIds || []).includes(col.id);
                    return (
                      <button
                        key={col.id}
                        type="button"
                        onClick={() => onToggleCollection(menu.game.id, col.id)}
                        className={`cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                          active
                            ? 'bg-koma-accent text-[#07080B]'
                            : 'bg-white/[0.06] text-white/70 hover:bg-white/[0.12] hover:text-white'
                        }`}
                      >
                        {active ? '✓ ' : '+ '}
                        {col.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          <div className="my-1 h-px bg-white/[0.07]" />

          <button
            type="button"
            onClick={() => {
              onOpenProperties(menu.game, 'launch');
              onClose();
            }}
            className="flex w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-3 py-2 text-left text-[13px] text-white/85 transition hover:bg-white/[0.07] hover:text-white"
          >
            <MoreIcon size={14} className="text-white/55" />
            <span>{t.ctxProperties}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onOpenProperties(menu.game, 'artworks');
              onClose();
            }}
            className="flex w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-3 py-2 text-left text-[13px] text-white/85 transition hover:bg-white/[0.07] hover:text-white"
          >
            <ImageIcon size={14} className="text-white/55" />
            <span>{t.ctxArtworks}</span>
          </button>

          {menu.game.installPath && (
            <button
              type="button"
              onClick={() => {
                onOpenFolder(menu.game);
                onClose();
              }}
              className="flex w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-3 py-2 text-left text-[13px] text-white/85 transition hover:bg-white/[0.07] hover:text-white"
            >
              <FolderIcon size={14} className="text-white/55" />
              <span>{t.ctxOpenFolder}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              onOpenBackloggd(menu.game);
              onClose();
            }}
            className="flex w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-3 py-2 text-left text-[13px] text-white/85 transition hover:bg-white/[0.07] hover:text-white"
          >
            <StarIcon size={14} className="text-white/55" />
            <span>{t.ctxBackloggd}</span>
          </button>

          <div className="my-1 h-px bg-white/[0.07]" />

          <button
            type="button"
            onClick={() => {
              onToggleHidden(menu.game.id);
              onClose();
            }}
            className="flex w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-3 py-2 text-left text-[13px] text-white/75 transition hover:bg-white/[0.07] hover:text-white"
          >
            <EyeOffIcon size={14} className="text-white/50" />
            <span>{menu.game.isHidden ? t.ctxUnhide : t.ctxHide}</span>
          </button>

          {menu.game.source === 'manual' && (
            <button
              type="button"
              onClick={() => {
                onRemoveManual(menu.game.id);
                onClose();
              }}
              className="flex w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-3 py-2 text-left text-[13px] text-rose-300/90 transition hover:bg-rose-500/15 hover:text-rose-200"
            >
              <span>{t.ctxDeleteManual}</span>
            </button>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
