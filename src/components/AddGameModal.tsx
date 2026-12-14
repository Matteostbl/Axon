import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { Platform } from '../types/game';
import type { TranslationDict } from '../i18n/translations';
import { openExternalUrl, pickLocalArtwork, pickLocalExecutable } from '../services/scannerService';
import { FolderIcon, ImageIcon, SearchIcon } from './Icons';

interface AddGameModalProps {
  open: boolean;
  t: TranslationDict;
  onClose: () => void;
  onAdd: (input: {
    title: string;
    platform: Platform;
    executablePath: string;
    iconUrl?: string;
    coverUrl?: string;
    heroUrl?: string;
  }) => void;
}

export function AddGameModal({ open, t, onClose, onAdd }: AddGameModalProps) {
  const [title, setTitle] = useState('');
  const [platform, setPlatform] = useState<Platform>('local');
  const [executablePath, setExecutablePath] = useState('');
  const [iconUrl, setIconUrl] = useState('');
  const [coverUrl, setCoverUrl] = useState('');
  const [browsingExe, setBrowsingExe] = useState(false);
  const [browsingCover, setBrowsingCover] = useState(false);

  const handleBrowseExe = async () => {
    setBrowsingExe(true);
    const res = await pickLocalExecutable();
    setBrowsingExe(false);
    if (res.ok && res.path) {
      setExecutablePath(res.path);
      if (res.iconUrl) setIconUrl(res.iconUrl);
      if (!title.trim() && res.suggestedTitle) {
        setTitle(res.suggestedTitle);
      }
    }
  };

  const handleBrowseCover = async () => {
    setBrowsingCover(true);
    const res = await pickLocalArtwork(`manual-${Date.now()}`, 'cover');
    setBrowsingCover(false);
    if (res.ok && res.url) {
      setCoverUrl(res.url);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    onAdd({
      title,
      platform,
      executablePath,
      iconUrl: iconUrl || undefined,
      coverUrl: coverUrl || undefined,
    });
    setTitle('');
    setExecutablePath('');
    setIconUrl('');
    setCoverUrl('');
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-md"
        >
          <motion.form
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSubmit}
            className="w-full max-w-[480px] rounded-[24px] bg-[#121318]/96 p-7 shadow-2xl backdrop-blur-2xl"
          >
            <h2 className="mb-1 text-xl font-bold text-white">{t.addLocalTitle}</h2>
            <p className="mb-6 text-xs text-white/45">{t.addLocalSub}</p>

            <div className="space-y-4">
              {/* Native Windows File Picker first so it auto-fills title & icon! */}
              <div>
                <label className="mb-1.5 block text-[11px] font-semibold text-white/45">
                  {t.executableLabel}
                </label>
                <div className="flex gap-2">
                  <input
                    value={executablePath}
                    onChange={(e) => setExecutablePath(e.target.value)}
                    placeholder={t.executablePlaceholder}
                    className="h-11 min-w-0 flex-1 rounded-[14px] bg-white/[0.05] px-4 text-xs text-white placeholder-white/30 outline-none focus:bg-white/[0.08]"
                  />
                  <button
                    type="button"
                    disabled={browsingExe}
                    onClick={() => void handleBrowseExe()}
                    className="flex h-11 shrink-0 cursor-pointer items-center gap-2 rounded-[14px] bg-white/95 px-4 text-xs font-bold text-[#07080B] transition hover:bg-white disabled:opacity-50"
                  >
                    <FolderIcon size={14} />
                    <span>{browsingExe ? t.openingBtn : t.browse}</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-[11px] font-semibold text-white/45">
                  {t.gameTitleLabel}
                </label>
                <div className="flex items-center gap-2.5">
                  {iconUrl && (
                    <img
                      src={iconUrl}
                      alt=""
                      className="h-9 w-9 shrink-0 rounded-[9px] bg-white/[0.06] object-cover"
                    />
                  )}
                  <input
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={t.gameTitlePlaceholder}
                    className="h-11 w-full rounded-[14px] bg-white/[0.05] px-4 text-sm text-white placeholder-white/30 outline-none focus:bg-white/[0.08]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-[11px] font-semibold text-white/45">
                  {t.sourcePlatformLabel}
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {(['local', 'emulator', 'gog', 'epic'] as Platform[]).map((p) => (
                    <button
                      type="button"
                      key={p}
                      onClick={() => setPlatform(p)}
                      className={`h-9 cursor-pointer rounded-[12px] text-xs font-semibold capitalize transition ${
                        platform === p
                          ? 'bg-white/95 text-[#07080B]'
                          : 'bg-white/[0.04] text-white/60 hover:bg-white/[0.08]'
                      }`}
                    >
                      {p === 'local' ? '.exe' : p}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="block text-[11px] font-semibold text-white/45">
                    {t.coverOptionalLabel}
                  </label>
                  {title.trim() && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          void openExternalUrl(
                            `https://www.steamgriddb.com/search/grids?term=${encodeURIComponent(title.trim())}`
                          )
                        }
                        className="flex cursor-pointer items-center gap-1 text-[10px] font-semibold text-koma-accent hover:underline"
                      >
                        <SearchIcon size={10} />
                        <span>{t.searchSteamGridDb}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void openExternalUrl(
                            `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(`${title.trim()} cover art vertical poster`)}`
                          )
                        }
                        className="flex cursor-pointer items-center gap-1 text-[10px] font-semibold text-white/60 hover:text-white hover:underline"
                      >
                        <SearchIcon size={10} />
                        <span>{t.searchGoogleImages}</span>
                      </button>
                    </div>
                  )}
                </div>
                <div className="flex gap-2">
                  <input
                    value={coverUrl}
                    onChange={(e) => setCoverUrl(e.target.value)}
                    placeholder={t.coverPlaceholder}
                    className="h-11 min-w-0 flex-1 rounded-[14px] bg-white/[0.05] px-4 text-xs text-white placeholder-white/30 outline-none focus:bg-white/[0.08]"
                  />
                  <button
                    type="button"
                    disabled={browsingCover}
                    onClick={() => void handleBrowseCover()}
                    className="flex h-11 shrink-0 cursor-pointer items-center gap-2 rounded-[14px] bg-white/[0.08] px-4 text-xs font-semibold text-white/90 transition hover:bg-white/[0.15] disabled:opacity-50"
                  >
                    <ImageIcon size={14} />
                    <span>{browsingCover ? t.openingBtn : t.importBtn}</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="mt-7 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="h-10 cursor-pointer rounded-full bg-white/[0.05] px-5 text-sm font-medium text-white/75 transition hover:bg-white/[0.1]"
              >
                {t.cancel}
              </button>
              <button
                type="submit"
                className="h-10 cursor-pointer rounded-full bg-white/95 px-6 text-sm font-bold text-[#07080B] transition hover:bg-white"
              >
                {t.addToLibrary}
              </button>
            </div>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
