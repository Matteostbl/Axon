import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { Game } from '../types/game';
import type { AutoFetchArtworksResult } from '../types/electron';
import type { TranslationDict } from '../i18n/translations';
import {
  autoFetchArtworksForGame,
  downloadArtworkUrlLocally,
  formatHours,
  openExternalUrl,
  openGameFolder,
  pickLocalArtwork,
  pickLocalExecutable,
} from '../services/scannerService';
import {
  ClockFilledIcon,
  DownloadIcon,
  EyeOffIcon,
  FolderIcon,
  ImageIcon,
  PlayIcon,
  RefreshIcon,
  SearchIcon,
  WinCloseIcon,
} from './Icons';

export interface CustomArtworkPatch {
  customHeroUrl?: string;
  customCoverUrl?: string;
  customIconUrl?: string;
  customLogoUrl?: string;
}

interface GameSettingsModalProps {
  t: TranslationDict;
  game: Game | null;
  initialTab?: 'launch' | 'playtime' | 'artworks';
  steamGridDbApiKey?: string;
  onClose: () => void;
  onAddHours: (gameId: string, deltaHours: number) => void;
  onSetTotalHours: (gameId: string, totalHours: number) => void;
  onSetLaunchOptions: (
    gameId: string,
    patch: { customExecutablePath?: string; launchArgs?: string }
  ) => void;
  onSetCustomProcessName: (gameId: string, processName: string) => void;
  onUpdateArtworks: (gameId: string, patch: CustomArtworkPatch) => void;
  onUpdateSteamGridDbKey?: (key: string) => void;
  onToggleHidden: (gameId: string) => void;
}

type ModalTab = 'launch' | 'playtime' | 'artworks';

const ARTWORK_SLOTS: {
  slot: 'hero' | 'cover' | 'icon' | 'logo';
  metaKey: keyof CustomArtworkPatch;
  gameKey: 'heroUrl' | 'coverUrl' | 'iconUrl' | 'logoUrl';
  label: string;
  hint: string;
  previewClass: string;
  sgdbSection: 'heroes' | 'grids' | 'icons' | 'logos';
  googleSuffix: string;
}[] = [
  {
    slot: 'hero',
    metaKey: 'customHeroUrl',
    gameKey: 'heroUrl',
    label: 'Background / Hero (16:9)',
    hint: 'Fond affiché sur la fiche du jeu et en mode Fullscreen TV',
    previewClass: 'h-14 w-24 rounded-[10px] object-cover',
    sgdbSection: 'heroes',
    googleSuffix: 'wallpaper 4k',
  },
  {
    slot: 'cover',
    metaKey: 'customCoverUrl',
    gameKey: 'coverUrl',
    label: 'Jaquette verticale (2:3)',
    hint: 'Carte affichée dans la grille Library et le carrousel TV',
    previewClass: 'h-16 w-11 rounded-[8px] object-cover',
    sgdbSection: 'grids',
    googleSuffix: 'cover art vertical poster',
  },
  {
    slot: 'icon',
    metaKey: 'customIconUrl',
    gameKey: 'iconUrl',
    label: 'Icône du jeu (Sidebar)',
    hint: 'Petite icône carrée affichée dans la liste de gauche',
    previewClass: 'h-11 w-11 rounded-[10px] object-cover',
    sgdbSection: 'icons',
    googleSuffix: 'game icon png',
  },
  {
    slot: 'logo',
    metaKey: 'customLogoUrl',
    gameKey: 'logoUrl',
    label: 'Logo PNG transparent',
    hint: 'Logo affiché au-dessus du bouton Play sur la fiche détail',
    previewClass: 'h-12 w-24 rounded-[8px] bg-white/[0.04] object-contain p-1.5',
    sgdbSection: 'logos',
    googleSuffix: 'logo png transparent',
  },
];

export function GameSettingsModal({
  t,
  game,
  initialTab = 'launch',
  steamGridDbApiKey = '',
  onClose,
  onAddHours,
  onSetTotalHours,
  onSetLaunchOptions,
  onSetCustomProcessName,
  onUpdateArtworks,
  onUpdateSteamGridDbKey,
  onToggleHidden,
}: GameSettingsModalProps) {
  const [tab, setTab] = useState<ModalTab>(initialTab);
  const [customAdd, setCustomAdd] = useState('');
  const [exactTotal, setExactTotal] = useState('');
  const [exeDraft, setExeDraft] = useState('');
  const [argsDraft, setArgsDraft] = useState('');
  const [pickingExe, setPickingExe] = useState(false);
  const [processDraft, setProcessDraft] = useState('');
  const [urlDrafts, setUrlDrafts] = useState<Record<string, string>>({});
  const [pickingSlot, setPickingSlot] = useState<string | null>(null);
  const [autoFetching, setAutoFetching] = useState(false);
  const [autoStatus, setAutoStatus] = useState<string | null>(null);
  const [sgdbOptions, setSgdbOptions] = useState<AutoFetchArtworksResult['options'] | null>(null);
  const [sgdbKeyDraft, setSgdbKeyDraft] = useState(steamGridDbApiKey);

  useEffect(() => {
    setSgdbKeyDraft(steamGridDbApiKey);
  }, [steamGridDbApiKey]);

  useEffect(() => {
    if (!game) return;
    setTab(initialTab);
    setCustomAdd('');
    setExactTotal(String(Number(game.playtimeHours.toFixed(1))));
    setExeDraft(game.customExecutablePath || '');
    setArgsDraft(game.launchArgs || '');
    setProcessDraft(game.customProcessName || '');
    setAutoStatus(null);
    setSgdbOptions(null);
    setUrlDrafts({
      hero: game.heroUrl || '',
      cover: game.coverUrl || '',
      icon: game.iconUrl || '',
      logo: game.logoUrl || '',
    });
  }, [game, initialTab]);

  useEffect(() => {
    if (!game) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [game, onClose]);

  const handleSubmitAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!game) return;
    const parsed = Number(customAdd.replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    onAddHours(game.id, parsed);
    setCustomAdd('');
  };

  const handleSubmitExact = (e: React.FormEvent) => {
    e.preventDefault();
    if (!game) return;
    const parsed = Number(exactTotal.replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed < 0) return;
    onSetTotalHours(game.id, parsed);
  };

  const handlePickFile = async (
    slot: 'hero' | 'cover' | 'icon' | 'logo',
    metaKey: keyof CustomArtworkPatch
  ) => {
    if (!game) return;
    setPickingSlot(slot);
    const res = await pickLocalArtwork(game.id, slot);
    setPickingSlot(null);
    if (res.ok && res.url) {
      setUrlDrafts((prev) => ({ ...prev, [slot]: res.url! }));
      onUpdateArtworks(game.id, { [metaKey]: res.url });
    }
  };

  const handleAutoFetchArtworks = async (overrideKey?: string) => {
    if (!game || autoFetching) return;
    setAutoFetching(true);
    setAutoStatus(null);
    const activeKey = (overrideKey ?? sgdbKeyDraft ?? steamGridDbApiKey).trim();
    const res = await autoFetchArtworksForGame({
      gameId: game.id,
      title: game.title,
      steamAppId: game.steamAppId,
      steamGridDbApiKey: activeKey,
      downloadLocal: true,
    });
    setAutoFetching(false);

    if (res.options && (res.options.grids.length > 0 || res.options.heroes.length > 0 || res.options.logos.length > 0 || res.options.icons.length > 0)) {
      setSgdbOptions(res.options);
    }

    if (!res.ok) {
      setAutoStatus(res.error || 'Aucun artwork trouvé automatiquement');
      return;
    }

    const patch: CustomArtworkPatch = {};
    const nextDrafts: Record<string, string> = { ...urlDrafts };
    if (res.heroUrl) {
      patch.customHeroUrl = res.heroUrl;
      nextDrafts.hero = res.heroUrl;
    }
    if (res.coverUrl) {
      patch.customCoverUrl = res.coverUrl;
      nextDrafts.cover = res.coverUrl;
    }
    if (res.iconUrl) {
      patch.customIconUrl = res.iconUrl;
      nextDrafts.icon = res.iconUrl;
    }
    if (res.logoUrl) {
      patch.customLogoUrl = res.logoUrl;
      nextDrafts.logo = res.logoUrl;
    }

    setUrlDrafts(nextDrafts);
    onUpdateArtworks(game.id, patch);

    const srcLabel =
      res.source === 'steamgriddb'
        ? 'SteamGridDB'
        : res.source === 'steam'
          ? 'Steam'
          : 'IGDB';
    setAutoStatus(`Artworks téléchargés depuis ${srcLabel} !`);
  };

  const handleSelectSgdbOption = async (
    slot: 'hero' | 'cover' | 'icon' | 'logo',
    metaKey: keyof CustomArtworkPatch,
    remoteUrl: string
  ) => {
    if (!game) return;
    setPickingSlot(slot);
    const localUrl = await downloadArtworkUrlLocally(game.id, slot, remoteUrl);
    setPickingSlot(null);
    setUrlDrafts((prev) => ({ ...prev, [slot]: localUrl }));
    onUpdateArtworks(game.id, { [metaKey]: localUrl });
  };

  return (
    <AnimatePresence>
      {game && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-6 backdrop-blur-md"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[86vh] w-full max-w-[560px] flex-col overflow-hidden rounded-[24px] bg-[#121318]/96 shadow-[0_32px_90px_rgba(0,0,0,0.85)] backdrop-blur-2xl"
          >
            {/* Header */}
            <div className="flex shrink-0 items-center justify-between gap-3 px-6 pt-6 pb-4">
              <div className="flex min-w-0 items-center gap-3">
                <div className="h-10 w-10 shrink-0 overflow-hidden rounded-[10px] bg-white/[0.06]">
                  {(game.iconUrl || game.coverUrl || game.coverFallbackUrl) && (
                    <img
                      src={game.iconUrl || game.coverUrl || game.coverFallbackUrl}
                      alt={game.title}
                      className="h-full w-full object-cover"
                    />
                  )}
                </div>
                <div className="min-w-0">
                  <h2 className="truncate text-base font-bold text-white/95">{game.title}</h2>
                  <p className="text-xs text-white/45 capitalize">
                    {game.platform} · {game.installed ? t.filterInstalled : t.filterNotInstalled}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-[12px] bg-white/[0.05] text-white/70 transition hover:bg-white/[0.11] hover:text-white"
              >
                <WinCloseIcon />
              </button>
            </div>

            {/* Tab Switcher (3 tabs: Lancement | Temps de jeu | Artworks & Fond) */}
            <div className="mx-6 mb-5 flex shrink-0 gap-1.5 rounded-[14px] bg-[#07080B]/55 p-1">
              <button
                type="button"
                onClick={() => setTab('launch')}
                className={`flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] py-2 text-xs font-semibold transition ${
                  tab === 'launch'
                    ? 'bg-white/[0.1] text-white'
                    : 'text-white/50 hover:text-white/85'
                }`}
              >
                <PlayIcon size={12} />
                <span>{t.tabLaunch}</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('playtime')}
                className={`flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] py-2 text-xs font-semibold transition ${
                  tab === 'playtime'
                    ? 'bg-white/[0.1] text-white'
                    : 'text-white/50 hover:text-white/85'
                }`}
              >
                <ClockFilledIcon size={14} />
                <span>{t.tabPlaytime}</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('artworks')}
                className={`flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] py-2 text-xs font-semibold transition ${
                  tab === 'artworks'
                    ? 'bg-white/[0.1] text-white'
                    : 'text-white/50 hover:text-white/85'
                }`}
              >
                <ImageIcon size={14} />
                <span>{t.tabArtworks}</span>
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto px-6 pb-6">
              {tab === 'launch' ? (
                <div className="space-y-4">
                  {/* Custom Launch Executable Picker */}
                  <div className="rounded-[16px] bg-white/[0.035] p-4">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold tracking-[0.08em] text-white/60">
                        {t.launchExeTitle}
                      </span>
                      {game.customExecutablePath ? (
                        <span className="rounded-full bg-koma-accent/18 px-2 py-0.5 text-[10px] font-semibold text-koma-accent">
                          {t.launchExeCustomBadge}
                        </span>
                      ) : (
                        <span className="rounded-full bg-white/[0.06] px-2 py-0.5 text-[10px] font-medium text-white/45">
                          {t.launchExeAutoLabel}
                        </span>
                      )}
                    </div>

                    <div className="mb-2.5 truncate rounded-[10px] bg-[#07080B]/55 px-3 py-2 font-mono text-[11px] text-white/75">
                      {game.customExecutablePath ||
                        game.executablePath ||
                        (game.platform === 'steam' && game.steamAppId
                          ? `steam://rungameid/${game.steamAppId}`
                          : game.platform === 'epic' && game.epicAppName
                            ? `com.epicgames.launcher://apps/${game.epicAppName}`
                            : t.noneLabel)}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={pickingExe}
                        onClick={async () => {
                          setPickingExe(true);
                          const res = await pickLocalExecutable({
                            defaultPath:
                              game.installPath ||
                              (game.executablePath
                                ? game.executablePath.replace(/[\\/][^\\/]+$/, '')
                                : undefined),
                          });
                          setPickingExe(false);
                          if (res.ok && res.path) {
                            setExeDraft(res.path);
                            onSetLaunchOptions(game.id, {
                              customExecutablePath: res.path,
                              launchArgs: argsDraft.trim(),
                            });
                          }
                        }}
                        className="flex h-9 cursor-pointer items-center gap-1.5 rounded-[10px] bg-white/95 px-4 text-xs font-bold text-[#07080B] transition hover:bg-white active:scale-95 disabled:opacity-50"
                      >
                        <FolderIcon size={13} />
                        <span>{pickingExe ? t.openingBtn : t.browse}</span>
                      </button>

                      {game.customExecutablePath && (
                        <button
                          type="button"
                          onClick={() => {
                            setExeDraft('');
                            onSetLaunchOptions(game.id, {
                              customExecutablePath: '',
                              launchArgs: argsDraft.trim(),
                            });
                          }}
                          className="h-9 cursor-pointer rounded-[10px] bg-white/[0.06] px-3.5 text-xs font-semibold text-white/70 transition hover:bg-white/[0.12] hover:text-white"
                        >
                          {t.resetBtn}
                        </button>
                      )}
                    </div>

                    <div className="mt-2 text-[11px] text-white/40">{t.launchExeHint}</div>
                    {game.platform === 'riot' && (
                      <div className="mt-3 rounded-[12px] bg-koma-accent/[0.08] px-3 py-2.5 text-[11px] leading-relaxed text-koma-accent/90">
                        {t.riotLaunchNote}
                      </div>
                    )}
                  </div>

                  {/* Launch Arguments (Steam-style) */}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      onSetLaunchOptions(game.id, {
                        customExecutablePath: exeDraft.trim(),
                        launchArgs: argsDraft.trim(),
                      });
                    }}
                    className="rounded-[16px] bg-white/[0.035] p-4"
                  >
                    <label className="mb-2 block text-[11px] font-semibold tracking-[0.08em] text-white/55">
                      {t.launchArgsLabel}
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={argsDraft}
                        onChange={(e) => setArgsDraft(e.target.value)}
                        placeholder={t.launchArgsPlaceholder}
                        className="h-9 flex-1 rounded-[10px] bg-[#07080B]/65 px-3 font-mono text-xs text-white/90 placeholder-white/28 outline-none focus:bg-[#07080B]/95"
                      />
                      <button
                        type="submit"
                        className="h-9 cursor-pointer rounded-[10px] bg-white/[0.08] px-3.5 text-xs font-semibold text-white/90 transition hover:bg-white/[0.15]"
                      >
                        {t.saveProcessBtn}
                      </button>
                    </div>
                  </form>

                  {/* Auto-tracked Process Override */}
                  {game.installed && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        onSetCustomProcessName(game.id, processDraft.trim());
                      }}
                      className="rounded-[16px] bg-white/[0.035] p-4"
                    >
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold tracking-[0.08em] text-white/55">
                          {t.processTrackingLabel}
                        </span>
                        <span className="flex items-center gap-1.5 rounded-full bg-[#4ADE80]/12 px-2 py-0.5 text-[10px] font-semibold text-[#4ADE80]">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#4ADE80]" />
                          {t.autoTrackBadge}
                        </span>
                      </div>
                      {(game.customExecutablePath || game.executablePath) && (
                        <div className="mb-2 truncate text-[11px] text-white/45">
                          Auto : {(game.customExecutablePath || game.executablePath)?.split(/[\\/]/).pop()}
                        </div>
                      )}
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={processDraft}
                          onChange={(e) => setProcessDraft(e.target.value)}
                          placeholder={t.processOverridePlaceholder}
                          className="h-9 flex-1 rounded-[10px] bg-[#07080B]/65 px-3 text-xs text-white/90 placeholder-white/28 outline-none focus:bg-[#07080B]/95"
                        />
                        <button
                          type="submit"
                          className="h-9 cursor-pointer rounded-[10px] bg-white/[0.08] px-3.5 text-xs font-semibold text-white/90 transition hover:bg-white/[0.15]"
                        >
                          {t.saveProcessBtn}
                        </button>
                      </div>
                      <div className="mt-1.5 text-[10px] text-white/35">
                        {t.processOverrideHint}
                      </div>
                    </form>
                  )}

                  {game.installPath && (
                    <div className="flex items-center justify-between gap-3 rounded-[14px] bg-[#07080B]/45 px-3.5 py-2.5">
                      <div className="min-w-0">
                        <div className="mb-0.5 text-[10px] font-semibold tracking-[0.06em] text-white/50">
                          {t.installFolder}
                        </div>
                        <div className="truncate text-[11px] text-white/55">{game.installPath}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void openGameFolder(game.installPath)}
                        className="flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-[9px] bg-white/[0.06] px-3 text-[11px] font-semibold text-white/80 transition hover:bg-white/[0.12] hover:text-white"
                      >
                        <FolderIcon size={12} />
                        <span>{t.openInstallFolderBtn}</span>
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => onToggleHidden(game.id)}
                    className="flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-[12px] bg-white/[0.045] text-xs font-semibold text-white/65 transition hover:bg-white/[0.09] hover:text-white"
                  >
                    <EyeOffIcon size={14} />
                    <span>{game.isHidden ? t.unhideGameAction : t.hideGameAction}</span>
                  </button>
                </div>
              ) : tab === 'playtime' ? (
                <div>
                  <div className="mb-5 flex items-center justify-between rounded-[16px] bg-white/[0.04] px-4 py-3.5">
                    <div className="flex items-center gap-2.5 text-xs font-medium text-white/60">
                      <ClockFilledIcon size={16} className="text-koma-accent" />
                      <span>{t.currentPlaytime}</span>
                    </div>
                    <span className="text-lg font-bold text-white/95">
                      {formatHours(game.playtimeHours)}
                    </span>
                  </div>

                  <div className="mb-4">
                    <div className="mb-2 text-[11px] font-semibold tracking-[0.08em] text-white/45">
                      {t.quickAdd}
                    </div>
                    <div className="grid grid-cols-4 gap-2">
                      {[0.5, 1, 5, 10].map((h) => (
                        <button
                          key={h}
                          type="button"
                          onClick={() => onAddHours(game.id, h)}
                          className="h-10 cursor-pointer rounded-[12px] bg-white/[0.05] text-xs font-semibold text-white/90 transition hover:bg-koma-accent hover:text-[#07080B] active:scale-95"
                        >
                          +{String(h).replace('.', ',')} h
                        </button>
                      ))}
                    </div>
                  </div>

                  <form onSubmit={handleSubmitAdd} className="mb-4">
                    <label className="mb-1.5 block text-[11px] font-semibold tracking-[0.08em] text-white/45">
                      {t.customAddLabel}
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={customAdd}
                        onChange={(e) => setCustomAdd(e.target.value)}
                        placeholder={t.customAddPlaceholder}
                        className="h-10 flex-1 rounded-[12px] bg-[#07080B]/65 px-3.5 text-sm text-white/95 placeholder-white/30 outline-none focus:bg-[#07080B]/95"
                      />
                      <button
                        type="submit"
                        className="h-10 cursor-pointer rounded-[12px] bg-white/95 px-5 text-xs font-bold text-[#07080B] transition hover:bg-white active:scale-95"
                      >
                        {t.addBtn}
                      </button>
                    </div>
                  </form>

                  <form onSubmit={handleSubmitExact} className="mb-4">
                    <label className="mb-1.5 block text-[11px] font-semibold tracking-[0.08em] text-white/45">
                      {t.exactTotalLabel}
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={exactTotal}
                        onChange={(e) => setExactTotal(e.target.value)}
                        className="h-10 flex-1 rounded-[12px] bg-[#07080B]/65 px-3.5 text-sm text-white/95 placeholder-white/30 outline-none focus:bg-[#07080B]/95"
                      />
                      <button
                        type="submit"
                        className="h-10 cursor-pointer rounded-[12px] bg-white/[0.08] px-4 text-xs font-semibold text-white/90 transition hover:bg-white/[0.15] active:scale-95"
                      >
                        {t.setBtn}
                      </button>
                    </div>
                  </form>
                </div>
              ) : (
                <div className="space-y-3.5">
                  {/* Automatic Artwork Downloader Card (SteamGridDB API v2 + Keyless IGDB/Steam) */}
                  <div className="rounded-[16px] bg-white/[0.045] p-4">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white/95">
                          {t.autoDownloadArtTitle}
                        </div>
                        <div className="mt-0.5 text-[11px] text-white/45">
                          {t.autoDownloadArtSub}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={autoFetching}
                        onClick={() => void handleAutoFetchArtworks()}
                        className="flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-koma-accent px-4 text-xs font-bold text-[#07080B] transition hover:brightness-105 active:scale-95 disabled:opacity-60"
                      >
                        {autoFetching ? (
                          <RefreshIcon size={13} className="animate-spin" />
                        ) : (
                          <DownloadIcon size={13} />
                        )}
                        <span>{autoFetching ? t.autoDownloadingBtn : t.autoDownloadArtBtn}</span>
                      </button>
                    </div>

                    {autoStatus && (
                      <div className="mt-2.5 rounded-[10px] bg-[#07080B]/50 px-3 py-1.5 text-[11px] font-medium text-koma-accent">
                        {autoStatus}
                      </div>
                    )}

                    {/* Quick inline SteamGridDB free API key setup when not yet configured */}
                    {!steamGridDbApiKey && onUpdateSteamGridDbKey && (
                      <div className="mt-3 rounded-[12px] bg-[#07080B]/45 p-3">
                        <div className="mb-1.5 flex items-center justify-between gap-2 text-[10.5px] text-white/50">
                          <span>{t.sgdbNoKeyHint}</span>
                          <button
                            type="button"
                            onClick={() =>
                              void openExternalUrl(
                                'https://www.steamgriddb.com/profile/preferences/api'
                              )
                            }
                            className="shrink-0 cursor-pointer font-semibold text-koma-accent hover:underline"
                          >
                            {t.sgdbGetKey}
                          </button>
                        </div>
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            const trimmed = sgdbKeyDraft.trim();
                            if (!trimmed) return;
                            onUpdateSteamGridDbKey(trimmed);
                            void handleAutoFetchArtworks(trimmed);
                          }}
                          className="flex gap-2"
                        >
                          <input
                            type="password"
                            value={sgdbKeyDraft}
                            onChange={(e) => setSgdbKeyDraft(e.target.value)}
                            placeholder={t.sgdbKeyPlaceholder}
                            className="h-8 flex-1 rounded-[9px] bg-[#07080B]/70 px-2.5 text-[11px] text-white/90 placeholder-white/25 outline-none"
                          />
                          <button
                            type="submit"
                            className="h-8 cursor-pointer rounded-[9px] bg-white/[0.1] px-3 text-[11px] font-semibold text-white/90 transition hover:bg-white/[0.18]"
                          >
                            {t.applyBtn}
                          </button>
                        </form>
                      </div>
                    )}
                  </div>

                  {ARTWORK_SLOTS.map(
                    ({
                      slot,
                      metaKey,
                      gameKey,
                      label,
                      hint,
                      previewClass,
                      sgdbSection,
                      googleSuffix,
                    }) => {
                      const currentVal = game[gameKey] || '';
                      const draft = urlDrafts[slot] ?? '';
                      const cleanTitle = game.title.replace(/[™®©]/g, '').trim();
                      const sgdbUrl = `https://www.steamgriddb.com/search/${sgdbSection}?term=${encodeURIComponent(cleanTitle)}`;
                      const googleUrl = `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(`${cleanTitle} ${googleSuffix}`)}`;
                      const slotChoices = sgdbOptions ? sgdbOptions[sgdbSection] : [];

                      return (
                        <div key={slot} className="rounded-[16px] bg-white/[0.035] p-3.5">
                          <div className="mb-2.5 flex items-center justify-between gap-3">
                            <div className="flex min-w-0 items-center gap-3">
                              {currentVal ? (
                                <img
                                  src={currentVal}
                                  alt={label}
                                  className={`shrink-0 bg-[#07080B]/60 ${previewClass}`}
                                />
                              ) : (
                                <div
                                  className={`flex shrink-0 items-center justify-center bg-[#07080B]/60 text-[10px] font-medium text-white/30 ${previewClass}`}
                                >
                                  {t.noneLabel}
                                </div>
                              )}
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-white/95">{label}</div>
                                <div className="mt-0.5 text-[11px] text-white/40">{hint}</div>
                              </div>
                            </div>

                            <button
                              type="button"
                              disabled={pickingSlot === slot}
                              onClick={() => void handlePickFile(slot, metaKey)}
                              className="h-8 shrink-0 cursor-pointer rounded-[10px] bg-white/95 px-3 text-[11px] font-bold text-[#07080B] transition hover:bg-white disabled:opacity-50"
                            >
                              {pickingSlot === slot ? t.openingBtn : t.importBtn}
                            </button>
                          </div>

                          {/* Quick 1-click artwork search buttons (SteamGridDB + Google Images) */}
                          <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void openExternalUrl(sgdbUrl)}
                              className="flex h-7 cursor-pointer items-center gap-1.5 rounded-[8px] bg-white/[0.06] px-2.5 text-[11px] font-medium text-koma-accent transition hover:bg-white/[0.12]"
                            >
                              <SearchIcon size={12} />
                              <span>{t.searchSteamGridDb}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void openExternalUrl(googleUrl)}
                              className="flex h-7 cursor-pointer items-center gap-1.5 rounded-[8px] bg-white/[0.05] px-2.5 text-[11px] font-medium text-white/75 transition hover:bg-white/[0.11] hover:text-white"
                            >
                              <SearchIcon size={12} />
                              <span>{t.searchGoogleImages}</span>
                            </button>
                          </div>

                          {/* In-app SteamGridDB visual thumbnail picker when SGDB results are loaded */}
                          {slotChoices.length > 0 && (
                            <div className="mb-2.5">
                              <div className="mb-1.5 text-[10px] font-semibold tracking-[0.06em] text-white/40">
                                {t.sgdbChoicesLabel}
                              </div>
                              <div className="flex gap-2 overflow-x-auto pb-1">
                                {slotChoices.map((item) => (
                                  <button
                                    key={item.id}
                                    type="button"
                                    onClick={() =>
                                      void handleSelectSgdbOption(slot, metaKey, item.url)
                                    }
                                    className="shrink-0 cursor-pointer overflow-hidden rounded-[9px] bg-[#07080B]/70 transition hover:scale-[1.03] hover:brightness-110"
                                  >
                                    <img
                                      src={item.thumb || item.url}
                                      alt=""
                                      loading="lazy"
                                      className={
                                        slot === 'cover'
                                          ? 'h-20 w-14 object-cover'
                                          : slot === 'hero'
                                            ? 'h-14 w-28 object-cover'
                                            : slot === 'icon'
                                              ? 'h-12 w-12 object-cover'
                                              : 'h-12 w-24 object-contain p-1'
                                      }
                                    />
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}

                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              onUpdateArtworks(game.id, { [metaKey]: draft.trim() });
                            }}
                            className="flex gap-2"
                          >
                            <input
                              type="text"
                              value={draft}
                              onChange={(e) =>
                                setUrlDrafts((prev) => ({ ...prev, [slot]: e.target.value }))
                              }
                              placeholder={t.urlPlaceholder}
                              className="h-8 flex-1 rounded-[10px] bg-[#07080B]/65 px-3 text-[11px] text-white/90 placeholder-white/25 outline-none focus:bg-[#07080B]/95"
                            />
                            <button
                              type="submit"
                              className="h-8 cursor-pointer rounded-[10px] bg-white/[0.08] px-3 text-[11px] font-semibold text-white/90 transition hover:bg-white/[0.15]"
                            >
                              {t.applyBtn}
                            </button>
                            {currentVal && (
                              <button
                                type="button"
                                onClick={() => {
                                  setUrlDrafts((prev) => ({ ...prev, [slot]: '' }));
                                  onUpdateArtworks(game.id, { [metaKey]: '' });
                                }}
                                className="h-8 cursor-pointer rounded-[10px] px-2 text-[11px] font-medium text-white/40 transition hover:text-white/80"
                              >
                                {t.resetBtn}
                              </button>
                            )}
                          </form>
                        </div>
                      );
                    }
                  )}
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
