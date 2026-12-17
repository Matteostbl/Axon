import { appVersion } from '../services/appVersion';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useGamepad, type GamepadAction } from '../hooks/useGamepad';
import {
  DEFAULT_SETTINGS,
  getAvatarInitials,
  type AppSettings,
} from '../data/avatars';
import { komaSound } from '../services/soundService';
import type { Game } from '../types/game';
import type {
  AudioDeviceInfo,
  DisplayOptionInfo,
  KomaDataDocument,
  KomaStorageStats,
  KomaUpdaterState,
  SteamSyncResult,
} from '../types/electron';
import type { TranslationDict } from '../i18n/translations';
import {
  exportKomaBackup,
  flushUnifiedDiskSaveNow,
  formatHours,
  getKomaStorageStats,
  importKomaBackup,
  openExternalUrl,
  openKomaDataDirectory,
} from '../services/scannerService';
import { DownloadIcon, FolderIcon, RefreshIcon, WinCloseIcon } from './Icons';
import { FeedbackPanel, type FeedbackSubTab } from './FeedbackPanel';
import { KomaLogo } from './KomaLogo';

export type SettingsTab = 'profile' | 'library' | 'app' | 'integrations' | 'feedback';

interface SettingsModalProps {
  open: boolean;
  initialTab?: SettingsTab;
  initialFeedbackSubTab?: FeedbackSubTab;
  currentMode?: 'desktop' | 'tv';
  t: TranslationDict;
  settings: AppSettings;
  games: Game[];
  scanning: boolean;
  steamSyncing: boolean;
  steamSyncInfo: SteamSyncResult | null;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onAddHours: (gameId: string, deltaHours: number) => void;
  onSetTotalHours: (gameId: string, totalHours: number) => void;
  onToggleHidden: (gameId: string) => void;
  onClearLibraryCache: () => void;
  onOpenOnboarding?: () => void;
  onRescan: () => void;
  onSyncSteam: () => void;
  onImportBackup: (
    doc: KomaDataDocument,
    summary: { restoredArtworks: number; restoredGamesCount: number }
  ) => void;
  onShowToast: (msg: string) => void;
  onClose: () => void;
}

function ToggleSwitch({
  checked,
  disabled,
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onChange}
      className={`relative h-7 w-12 shrink-0 cursor-pointer rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
        checked ? 'bg-koma-accent' : 'bg-white/[0.12]'
      }`}
    >
      <span
        className={`absolute top-1 left-1 h-5 w-5 rounded-full bg-[#07080B] transition-transform ${
          checked ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  );
}

export function SettingsModal({
  open,
  initialTab = 'profile',
  initialFeedbackSubTab = 'features',
  currentMode = 'desktop',
  t,
  settings,
  games,
  scanning,
  steamSyncing,
  steamSyncInfo,
  onUpdateSettings,
  onAddHours,
  onSetTotalHours,
  onToggleHidden,
  onClearLibraryCache,
  onOpenOnboarding,
  onRescan,
  onSyncSteam,
  onImportBackup,
  onShowToast,
  onClose,
}: SettingsModalProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  const [editingGameId, setEditingGameId] = useState<string | null>(null);
  const [customHoursInput, setCustomHoursInput] = useState('');
  const [storageStats, setStorageStats] = useState<KomaStorageStats | null>(null);
  const [includeBackupArtworks, setIncludeBackupArtworks] = useState(true);
  const [includeBackupKeys, setIncludeBackupKeys] = useState(true);
  const [exportingData, setExportingData] = useState(false);
  const [importingData, setImportingData] = useState(false);
  const [backupMessage, setBackupMessage] = useState<string | null>(null);
  const [updaterState, setUpdaterState] = useState<KomaUpdaterState | null>(null);
  const [displays, setDisplays] = useState<DisplayOptionInfo[]>([]);
  const [audioDevices, setAudioDevices] = useState<AudioDeviceInfo[]>([]);
  const [loginItemEnabled, setLoginItemEnabled] = useState<boolean>(settings.launchAtLogin);
  const [shortcutStatus, setShortcutStatus] = useState<{
    desktopExists: boolean;
    startMenuExists: boolean;
    taskbarPinned: boolean;
  } | null>(null);
  const [shortcutHint, setShortcutHint] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [gpZone, setGpZone] = useState<'sidebar' | 'content'>('sidebar');
  const [gpActive, setGpActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const contentScrollRef = useRef<HTMLDivElement | null>(null);
  const gpFocusedElRef = useRef<HTMLElement | null>(null);

  const isFr = settings.language === 'fr';
  const isTv = currentMode === 'tv';

  const tabOrder: SettingsTab[] = useMemo(
    () => ['profile', 'library', 'app', 'integrations', 'feedback'],
    []
  );

  const clearGpFocus = useCallback(() => {
    if (gpFocusedElRef.current) {
      gpFocusedElRef.current.removeAttribute('data-gp-focus');
      gpFocusedElRef.current = null;
    }
  }, []);

  const getFocusableControls = useCallback((): HTMLElement[] => {
    const root = contentScrollRef.current;
    if (!root) return [];
    const nodes = Array.from(
      root.querySelectorAll<HTMLElement>(
        'button:not(:disabled), input:not([type="file"]):not(:disabled), select:not(:disabled), textarea:not(:disabled)'
      )
    );
    return nodes.filter((el) => el.offsetParent !== null && el.getBoundingClientRect().width > 0);
  }, []);

  const focusControlAt = useCallback(
    (index: number) => {
      const list = getFocusableControls();
      clearGpFocus();
      if (list.length === 0) return false;
      const clamped = Math.max(0, Math.min(index, list.length - 1));
      const el = list[clamped];
      el.setAttribute('data-gp-focus', 'true');
      el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      gpFocusedElRef.current = el;
      return true;
    },
    [getFocusableControls, clearGpFocus]
  );

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
      setGpZone('sidebar');
      setGpActive(currentMode === 'tv');
      clearGpFocus();
    } else {
      clearGpFocus();
    }
  }, [open, initialTab, currentMode, clearGpFocus]);

  useEffect(() => {
    clearGpFocus();
    if (gpZone === 'content' && open) {
      const timer = setTimeout(() => {
        focusControlAt(0);
      }, 60);
      return () => clearTimeout(timer);
    }
  }, [activeTab, gpZone, open, clearGpFocus, focusControlAt]);

  const handleSettingsGamepad = useCallback(
    (action: GamepadAction) => {
      if (!open) return;
      setGpActive(true);

      if (action === 'TAB_PREV') {
        komaSound.playTabSwitch();
        setActiveTab((cur) => {
          const idx = tabOrder.indexOf(cur);
          return tabOrder[(idx - 1 + tabOrder.length) % tabOrder.length];
        });
        return;
      }
      if (action === 'TAB_NEXT') {
        komaSound.playTabSwitch();
        setActiveTab((cur) => {
          const idx = tabOrder.indexOf(cur);
          return tabOrder[(idx + 1) % tabOrder.length];
        });
        return;
      }

      if (gpZone === 'sidebar') {
        if (action === 'UP') {
          komaSound.playTabSwitch();
          setActiveTab((cur) => {
            const idx = tabOrder.indexOf(cur);
            return tabOrder[Math.max(0, idx - 1)];
          });
        } else if (action === 'DOWN') {
          komaSound.playTabSwitch();
          setActiveTab((cur) => {
            const idx = tabOrder.indexOf(cur);
            return tabOrder[Math.min(tabOrder.length - 1, idx + 1)];
          });
        } else if (action === 'RIGHT' || action === 'CONFIRM') {
          komaSound.playNavTick();
          setGpZone('content');
        } else if (action === 'BACK') {
          komaSound.playBack();
          onClose();
        }
        return;
      }

      // Inside right content pane
      const list = getFocusableControls();
      const curIdx = gpFocusedElRef.current ? list.indexOf(gpFocusedElRef.current) : -1;
      const activeEl = curIdx >= 0 ? list[curIdx] : list[0] ?? null;

      if (action === 'BACK') {
        komaSound.playNavTick();
        clearGpFocus();
        setGpZone('sidebar');
        return;
      }

      if (action === 'UP') {
        komaSound.playNavTick();
        focusControlAt(curIdx <= 0 ? 0 : curIdx - 1);
      } else if (action === 'DOWN') {
        komaSound.playNavTick();
        focusControlAt(curIdx < 0 ? 0 : Math.min(list.length - 1, curIdx + 1));
      } else if (action === 'LEFT') {
        if (activeEl instanceof HTMLInputElement && activeEl.type === 'range') {
          const curVal = Number(activeEl.value || 0);
          const nextVal = Math.max(0, curVal - 10);
          onUpdateSettings({ uiSoundVolume: nextVal });
          komaSound.playNavTick();
          return;
        }
        komaSound.playNavTick();
        clearGpFocus();
        setGpZone('sidebar');
      } else if (action === 'RIGHT') {
        if (activeEl instanceof HTMLInputElement && activeEl.type === 'range') {
          const curVal = Number(activeEl.value || 0);
          const nextVal = Math.min(100, curVal + 10);
          onUpdateSettings({ uiSoundVolume: nextVal });
          komaSound.playNavTick();
          return;
        }
        komaSound.playNavTick();
        focusControlAt(curIdx < 0 ? 0 : Math.min(list.length - 1, curIdx + 1));
      } else if (action === 'CONFIRM' && activeEl) {
        komaSound.playConfirm();
        if (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA') {
          activeEl.focus();
        } else {
          activeEl.click();
        }
      }
    },
    [
      open,
      gpZone,
      tabOrder,
      getFocusableControls,
      focusControlAt,
      clearGpFocus,
      onClose,
      onUpdateSettings,
    ]
  );

  useGamepad(handleSettingsGamepad, open);

  useEffect(() => {
    if (!open || activeTab !== 'app') return;
    let active = true;
    setConfirmReset(false);
    void window.komaWindow?.updaterGetState?.().then((st) => {
      if (active && st) setUpdaterState(st);
    }).catch(() => { if (active) setUpdaterState(null); });
    void window.komaWindow?.getShortcutStatus?.().then((st) => {
      if (active && st) setShortcutStatus(st);
    });
    void window.komaWindow?.getLoginItemStatus?.().then((st) => {
      if (active && st) {
        setLoginItemEnabled(Boolean(st.openAtLogin));
      }
    });
    void window.komaWindow?.getDisplays?.().then((list) => {
      if (active && Array.isArray(list)) {
        setDisplays(list);
      }
    });
    void window.komaWindow?.getAudioDevices?.().then((list) => {
      if (active && Array.isArray(list)) {
        setAudioDevices(list);
      }
    });
    const unsub = window.komaWindow?.onUpdaterStatus?.((st) => {
      if (active) setUpdaterState(st);
    });
    return () => {
      active = false;
      unsub?.();
    };
  }, [open, activeTab]);

  useEffect(() => {
    if (!open || activeTab !== 'library') return;
    let active = true;
    void flushUnifiedDiskSaveNow().then(() =>
      getKomaStorageStats().then((st) => {
        if (active && st) setStorageStats(st);
      })
    );
    return () => {
      active = false;
    };
  }, [open, activeTab, games.length]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const hasAvatar = Boolean(settings.avatarUrl && settings.avatarUrl.trim());
  const avatarInitials = useMemo(
    () => getAvatarInitials(settings.displayName),
    [settings.displayName]
  );

  const hiddenGames = useMemo(() => games.filter((g) => g.isHidden), [games]);

  const platformBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    for (const g of games) {
      map.set(g.platform, (map.get(g.platform) ?? 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [games]);

  const handleRemoveAvatar = () => {
    onUpdateSettings({
      avatarId: 'none',
      avatarUrl: '',
      avatarPosition: 'center',
    });
  };

  const handleToggleLaunchAtLogin = async () => {
    const next = !loginItemEnabled;
    setLoginItemEnabled(next);
    onUpdateSettings({ launchAtLogin: next });
    const res = await window.komaWindow?.setLoginItem?.({
      openAtLogin: next,
      startMinimized: settings.startMinimized,
    });
    if (res && !res.ok && res.error) {
      onShowToast(res.error);
    }
  };

  const handleToggleStartMinimized = async () => {
    const next = !settings.startMinimized;
    onUpdateSettings({ startMinimized: next });
    if (loginItemEnabled) {
      await window.komaWindow?.setLoginItem?.({
        openAtLogin: true,
        startMinimized: next,
      });
    }
  };

  const handleResetPreferences = async () => {
    if (!confirmReset) {
      setConfirmReset(true);
      setTimeout(() => setConfirmReset(false), 4500);
      return;
    }
    setConfirmReset(false);
    setLoginItemEnabled(false);
    await window.komaWindow?.setLoginItem?.({ openAtLogin: false, startMinimized: false });
    onUpdateSettings({
      ...DEFAULT_SETTINGS,
      displayName: settings.displayName,
      avatarId: settings.avatarId,
      avatarUrl: settings.avatarUrl,
      avatarPosition: settings.avatarPosition,
      steamId64: settings.steamId64,
      steamApiKey: settings.steamApiKey,
      steamGridDbApiKey: settings.steamGridDbApiKey,
    });
    onShowToast(isFr ? 'Paramètres réinitialisés par défaut' : 'Preferences reset to defaults');
  };

  const handleUploadCustomAvatar = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 256;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        const dataUrl = canvas.toDataURL('image/webp', 0.88);
        onUpdateSettings({
          avatarId: 'custom',
          avatarUrl: dataUrl,
          avatarPosition: 'center',
        });
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const tabs: { id: SettingsTab; label: string }[] = [
    { id: 'profile', label: t.settingsProfileTab },
    { id: 'library', label: t.settingsLibraryTab },
    { id: 'app', label: t.settingsAppTab },
    { id: 'integrations', label: isFr ? 'Intégrations' : 'Integrations' },
    { id: 'feedback', label: isFr ? 'Retours & idées' : 'Feedback & ideas' },
  ];

  const headerTitle =
    activeTab === 'profile'
      ? t.settingsProfileTab
      : activeTab === 'library'
        ? t.settingsLibraryTab
        : activeTab === 'app'
          ? t.settingsAppTab
          : activeTab === 'integrations'
            ? isFr
              ? 'Intégrations'
              : 'Integrations'
            : isFr
              ? 'Retours & idées'
              : 'Feedback & ideas';

  const headerSub =
    activeTab === 'profile'
      ? t.settingsProfileSub
      : activeTab === 'library'
        ? t.settingsLibrarySub
        : activeTab === 'app'
          ? t.settingsAppSub
          : activeTab === 'integrations'
            ? isFr
              ? 'Connecte ton compte Steam et SteamGridDB pour les succès, le temps de jeu et les artworks HD.'
              : 'Connect Steam and SteamGridDB for achievements, playtime sync, and HD artworks.'
            : isFr
              ? 'Découvre les fonctionnalités demandées par la communauté, propose une idée ou signale un bug.'
              : 'Browse community feature requests, suggest new ideas, or report an issue.';

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-6 backdrop-blur-md"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 10 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            style={isTv ? { zoom: 1.24 } : undefined}
            className={`flex overflow-hidden rounded-[24px] bg-[#121318]/96 shadow-[0_32px_90px_rgba(0,0,0,0.85)] backdrop-blur-2xl ${
              isTv
                ? 'h-[640px] max-h-[76vh] w-full max-w-[940px]'
                : 'h-[660px] max-h-[88vh] w-full max-w-[880px]'
            }`}
          >
            {/* Left Settings Rail */}
            <aside className="flex w-[228px] shrink-0 flex-col justify-between bg-white/[0.025] p-5">
              <div>
                {/* Mini Profile Summary */}
                <div className="mb-6 flex items-center gap-3 px-1">
                  <div
                    className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white/[0.08]"
                    style={
                      !hasAvatar
                        ? {
                            background:
                              'linear-gradient(135deg, rgba(var(--koma-accent-rgb), 0.34), rgba(255,255,255,0.08))',
                          }
                        : undefined
                    }
                  >
                    {hasAvatar ? (
                      <img
                        src={settings.avatarUrl}
                        alt={settings.displayName}
                        className={`h-full w-full object-cover ${
                          settings.avatarPosition === 'top' ? 'object-top' : 'object-center'
                        }`}
                      />
                    ) : (
                      <span className="text-sm font-semibold text-white/95 select-none">
                        {avatarInitials}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-white/95">
                      {settings.displayName || 'Player'}
                    </div>
                    <div className="truncate text-[11px] text-white/45">
                      {!hasAvatar
                        ? isFr
                          ? 'Aucune photo'
                          : 'No photo'
                        : settings.avatarId === 'steam-profile'
                          ? isFr
                            ? 'Avatar Steam'
                            : 'Steam avatar'
                          : isFr
                            ? 'Photo personnalisée'
                            : 'Custom photo'}
                    </div>
                  </div>
                </div>

                {/* Nav Tabs */}
                <nav className="space-y-1">
                  {tabs.map((tab) => {
                    const active = activeTab === tab.id;
                    const sidebarFocused = active && gpActive && gpZone === 'sidebar';
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          komaSound.playTabSwitch();
                          setActiveTab(tab.id);
                          setGpZone('content');
                        }}
                        className={`relative flex w-full cursor-pointer items-center rounded-[12px] px-3.5 py-2.5 text-left text-[13.5px] transition-colors ${
                          sidebarFocused
                            ? 'bg-white font-semibold text-[#07080B]'
                            : active
                              ? 'font-semibold text-white'
                              : 'font-medium text-white/55 hover:bg-white/[0.04] hover:text-white/90'
                        }`}
                      >
                        {active && !sidebarFocused && (
                          <motion.span
                            layoutId="koma-settings-tab"
                            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                            className="pointer-events-none absolute inset-0 rounded-[12px] bg-white/[0.095]"
                          />
                        )}
                        <span className="relative z-10">{tab.label}</span>
                      </button>
                    );
                  })}
                </nav>
              </div>

              <div className="flex items-center gap-2 px-2 text-[11px] font-medium text-white/40">
                <KomaLogo size={16} />
                <span>AXON • v{appVersion}</span>
              </div>
            </aside>

            {/* Right Settings Content */}
            <div className="flex flex-1 flex-col overflow-hidden">
              {/* Modal Header */}
              <div className="flex shrink-0 items-center justify-between px-7 pt-6 pb-4">
                <div>
                  <h2 className="text-lg font-bold tracking-tight text-white/95">{headerTitle}</h2>
                  <p className="mt-0.5 text-xs text-white/45">{headerSub}</p>
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  title={isFr ? 'Fermer' : 'Close'}
                  className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-[12px] bg-white/[0.05] text-white/70 transition hover:bg-white/[0.11] hover:text-white"
                >
                  <WinCloseIcon />
                </button>
              </div>

              {/* Scrollable Tab Body */}
              <div ref={contentScrollRef} className="flex-1 overflow-y-auto px-7 pb-7">
                {/* ======================== TAB 1: PROFILE ======================== */}
                {activeTab === 'profile' && (
                  <div className="space-y-4">
                    <div className="rounded-[20px] bg-white/[0.035] p-6">
                      <div className="flex flex-wrap items-center gap-5">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          title={
                            hasAvatar
                              ? isFr
                                ? 'Changer la photo de profil'
                                : 'Change profile picture'
                              : isFr
                                ? 'Ajouter une photo de profil'
                                : 'Add profile picture'
                          }
                          style={
                            !hasAvatar
                              ? {
                                  background:
                                    'linear-gradient(135deg, rgba(var(--koma-accent-rgb), 0.36), rgba(255,255,255,0.08))',
                                }
                              : undefined
                          }
                          className="group relative flex h-24 w-24 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-full bg-white/[0.08] shadow-[0_12px_32px_rgba(0,0,0,0.55)] transition hover:scale-[1.03]"
                        >
                          {hasAvatar ? (
                            <img
                              src={settings.avatarUrl}
                              alt={settings.displayName}
                              className={`h-full w-full object-cover ${
                                settings.avatarPosition === 'top' ? 'object-top' : 'object-center'
                              }`}
                            />
                          ) : (
                            <span className="text-2xl font-bold tracking-tight text-white/95 select-none">
                              {avatarInitials}
                            </span>
                          )}
                          <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/55 text-[11px] font-semibold text-white opacity-0 transition group-hover:opacity-100">
                            {hasAvatar
                              ? isFr
                                ? 'Modifier'
                                : 'Edit'
                              : isFr
                                ? 'Ajouter'
                                : 'Add'}
                          </span>
                        </button>

                        <div className="min-w-[220px] flex-1 space-y-3">
                          <div>
                            <label className="mb-1.5 block text-[12px] font-medium text-white/55">
                              {t.pseudoLabel}
                            </label>
                            <input
                              type="text"
                              value={settings.displayName}
                              onChange={(e) => onUpdateSettings({ displayName: e.target.value })}
                              placeholder={t.pseudoPlaceholder}
                              maxLength={24}
                              className="h-10 w-full rounded-[12px] bg-[#07080B]/60 px-3.5 text-sm font-medium text-white/95 outline-none transition focus:bg-[#07080B]/85"
                            />
                          </div>

                          <div className="flex flex-wrap items-center gap-2.5">
                            <input
                              ref={fileInputRef}
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              onChange={handleUploadCustomAvatar}
                              className="hidden"
                            />
                            <button
                              type="button"
                              onClick={() => fileInputRef.current?.click()}
                              className="h-9 cursor-pointer rounded-full bg-white/95 px-4 text-xs font-semibold text-[#07080B] transition hover:bg-white"
                            >
                              {hasAvatar
                                ? isFr
                                  ? 'Changer la photo'
                                  : 'Change photo'
                                : t.importImage}
                            </button>

                            {hasAvatar && (
                              <button
                                type="button"
                                onClick={handleRemoveAvatar}
                                className="h-9 cursor-pointer rounded-full bg-white/[0.06] px-4 text-xs font-medium text-white/75 transition hover:bg-white/[0.12] hover:text-white"
                              >
                                {isFr ? 'Supprimer la photo' : 'Remove photo'}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      <p className="mt-5 text-xs leading-relaxed text-white/45">
                        {isFr
                          ? 'Formats PNG, JPG ou WebP — recadrage carré automatique en local. Tu peux aussi utiliser ton avatar Steam dans l’onglet Intégrations.'
                          : 'PNG, JPG, or WebP formats — automatic local square crop. You can also use your Steam avatar in the Integrations tab.'}
                      </p>
                    </div>
                  </div>
                )}

                {/* ======================== TAB 2: LIBRARY ======================== */}
                {activeTab === 'library' && (
                  <div className="space-y-4">
                    {/* Scan Summary Card */}
                    <div className="rounded-[18px] bg-white/[0.035] p-5">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <div className="text-sm font-semibold text-white/95">
                            {t.autoScanTitle}
                          </div>
                          <div className="mt-0.5 text-xs text-white/45">{t.autoScanSub}</div>
                        </div>
                        <button
                          type="button"
                          onClick={onRescan}
                          disabled={scanning}
                          className="flex h-9 cursor-pointer items-center gap-2 rounded-full bg-white/95 px-4 text-xs font-bold text-[#07080B] transition hover:bg-white disabled:opacity-50"
                        >
                          <RefreshIcon size={13} className={scanning ? 'animate-spin' : ''} />
                          <span>
                            {scanning
                              ? isFr
                                ? 'Scan en cours…'
                                : 'Scanning…'
                              : isFr
                                ? 'Rescanner le PC'
                                : 'Rescan PC'}
                          </span>
                        </button>
                      </div>

                      <div className="mt-4 flex flex-wrap gap-2">
                        {platformBreakdown.map(([plat, count]) => (
                          <span
                            key={plat}
                            className="rounded-full bg-white/[0.05] px-3 py-1 text-xs font-medium text-white/80 capitalize"
                          >
                            {plat} · <strong className="text-white">{count}</strong>
                          </span>
                        ))}
                      </div>
                    </div>

                    {/* Library Toggles Card */}
                    <div className="space-y-3 rounded-[18px] bg-white/[0.035] p-5">
                      <div className="flex items-center justify-between gap-4">
                        <div>
                          <div className="text-sm font-semibold text-white/95">
                            {isFr
                              ? 'Scanner automatiquement au démarrage'
                              : 'Scan automatically on startup'}
                          </div>
                          <div className="mt-0.5 text-xs text-white/45">
                            {isFr
                              ? 'Détecte les nouveaux jeux installés en arrière-plan à l’ouverture d’AXON.'
                              : 'Detects newly installed games in the background when AXON opens.'}
                          </div>
                        </div>
                        <ToggleSwitch
                          checked={settings.autoScanOnStartup}
                          onChange={() =>
                            onUpdateSettings({ autoScanOnStartup: !settings.autoScanOnStartup })
                          }
                        />
                      </div>

                      <div className="h-px bg-white/[0.06]" />

                      <div className="flex items-center justify-between gap-4">
                        <div>
                          <div className="text-sm font-semibold text-white/95">
                            {t.autoTrackTitle}
                          </div>
                          <div className="mt-0.5 text-xs text-white/45">{t.autoTrackSub}</div>
                        </div>
                        <ToggleSwitch
                          checked={settings.autoTrackPlaytime}
                          onChange={() =>
                            onUpdateSettings({ autoTrackPlaytime: !settings.autoTrackPlaytime })
                          }
                        />
                      </div>

                      <div className="h-px bg-white/[0.06]" />

                      <div className="flex items-center justify-between gap-4">
                        <div>
                          <div className="text-sm font-semibold text-white/95">
                            {t.hltbToggleTitle}
                          </div>
                          <div className="mt-0.5 text-xs text-white/45">{t.hltbToggleSub}</div>
                        </div>
                        <ToggleSwitch
                          checked={settings.hideHltbOnMultiplayer}
                          onChange={() =>
                            onUpdateSettings({
                              hideHltbOnMultiplayer: !settings.hideHltbOnMultiplayer,
                            })
                          }
                        />
                      </div>
                    </div>

                    {/* Hidden Games Manager */}
                    <div className="rounded-[18px] bg-white/[0.035] p-5">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <div className="text-sm font-semibold text-white/95">
                            {isFr ? 'Jeux masqués' : 'Hidden games'}
                          </div>
                          <div className="mt-0.5 text-xs text-white/45">
                            {hiddenGames.length === 0
                              ? isFr
                                ? 'Aucun jeu masqué dans ta bibliothèque.'
                                : 'No hidden games in your library.'
                              : isFr
                                ? `${hiddenGames.length} jeu${hiddenGames.length > 1 ? 'x' : ''} masqué${hiddenGames.length > 1 ? 's' : ''} — réaffiche-les en un clic.`
                                : `${hiddenGames.length} hidden game${hiddenGames.length > 1 ? 's' : ''} — restore them in one click.`}
                          </div>
                        </div>
                      </div>

                      {hiddenGames.length > 0 && (
                        <div className="mt-3 max-h-[160px] space-y-1.5 overflow-y-auto pr-1">
                          {hiddenGames.map((g) => (
                            <div
                              key={g.id}
                              className="flex items-center justify-between rounded-[12px] bg-[#07080B]/45 px-3.5 py-2"
                            >
                              <span className="truncate text-xs font-medium text-white/85">
                                {g.title}
                              </span>
                              <button
                                type="button"
                                onClick={() => onToggleHidden(g.id)}
                                className="shrink-0 cursor-pointer rounded-full bg-white/[0.08] px-3 py-1 text-[11px] font-semibold text-white/90 transition hover:bg-white/[0.16]"
                              >
                                {isFr ? 'Réafficher' : 'Unhide'}
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Manual Playtime Editor per Game */}
                    <div className="rounded-[18px] bg-white/[0.035] p-5">
                      <div className="mb-3">
                        <div className="text-sm font-semibold text-white/95">
                          {isFr ? 'Temps de jeu manuel' : 'Manual playtime'}
                        </div>
                        <div className="mt-0.5 text-xs text-white/45">
                          {isFr
                            ? 'Clique sur un jeu pour ajuster manuellement son nombre d’heures.'
                            : 'Click any game to manually adjust its total playtime.'}
                        </div>
                      </div>

                      <div className="max-h-[200px] space-y-1.5 overflow-y-auto pr-1">
                        {games.map((g) => {
                          const expanded = editingGameId === g.id;
                          return (
                            <div
                              key={g.id}
                              className="overflow-hidden rounded-[12px] bg-[#07080B]/45"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingGameId(expanded ? null : g.id);
                                  setCustomHoursInput('');
                                }}
                                className="flex w-full cursor-pointer items-center justify-between px-3.5 py-2.5 text-left transition hover:bg-white/[0.04]"
                              >
                                <div className="flex min-w-0 items-center gap-2.5">
                                  <div className="h-6 w-6 shrink-0 overflow-hidden rounded-[6px] bg-white/[0.08]">
                                    {(g.coverUrl || g.coverFallbackUrl) && (
                                      <img
                                        src={g.coverUrl || g.coverFallbackUrl}
                                        alt=""
                                        className="h-full w-full object-cover"
                                      />
                                    )}
                                  </div>
                                  <span className="truncate text-xs font-medium text-white/90">
                                    {g.title}
                                  </span>
                                </div>
                                <span className="shrink-0 text-xs font-semibold text-koma-accent">
                                  {formatHours(g.playtimeHours)}
                                </span>
                              </button>

                              {expanded && (
                                <div className="flex flex-wrap items-center gap-2 bg-white/[0.025] px-3.5 py-2.5">
                                  {[1, 5, 10].map((h) => (
                                    <button
                                      key={h}
                                      type="button"
                                      onClick={() => onAddHours(g.id, h)}
                                      className="h-7 cursor-pointer rounded-[8px] bg-white/[0.07] px-2.5 text-[11px] font-semibold text-white/90 transition hover:bg-koma-accent hover:text-[#07080B]"
                                    >
                                      +{h} h
                                    </button>
                                  ))}
                                  <form
                                    onSubmit={(e) => {
                                      e.preventDefault();
                                      const val = Number(customHoursInput.replace(',', '.'));
                                      if (Number.isFinite(val) && val > 0) {
                                        onAddHours(g.id, val);
                                        setCustomHoursInput('');
                                      }
                                    }}
                                    className="flex flex-1 items-center gap-1.5"
                                  >
                                    <input
                                      type="text"
                                      inputMode="decimal"
                                      value={customHoursInput}
                                      onChange={(e) => setCustomHoursInput(e.target.value)}
                                      placeholder={isFr ? '+ heures…' : '+ hours…'}
                                      className="h-7 w-24 rounded-[8px] bg-[#07080B]/70 px-2.5 text-[11px] text-white/90 placeholder-white/30 outline-none"
                                    />
                                    <button
                                      type="submit"
                                      className="h-7 cursor-pointer rounded-[8px] bg-white/95 px-2.5 text-[11px] font-bold text-[#07080B] transition hover:bg-white"
                                    >
                                      {isFr ? 'Ajouter' : 'Add'}
                                    </button>
                                    {g.playtimeHours > 0 && (
                                      <button
                                        type="button"
                                        onClick={() => onSetTotalHours(g.id, 0)}
                                        className="ml-auto cursor-pointer text-[11px] font-medium text-white/35 transition hover:text-white/75"
                                      >
                                        {isFr ? 'Réinitialiser' : 'Reset'}
                                      </button>
                                    )}
                                  </form>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Unified File Storage & Portable Backup */}
                    <div className="space-y-3.5 rounded-[18px] bg-white/[0.035] p-5">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-semibold text-white/95">
                            {t.backupDataTitle}
                          </div>
                          <div className="mt-0.5 text-xs text-white/45">{t.backupDataSub}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void openKomaDataDirectory()}
                          className="flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-[10px] bg-white/[0.06] px-3 text-[11px] font-semibold text-white/80 transition hover:bg-white/[0.12] hover:text-white"
                        >
                          <FolderIcon size={13} />
                          <span>{t.backupOpenFolderBtn}</span>
                        </button>
                      </div>

                      {storageStats && (
                        <div className="rounded-[12px] bg-[#07080B]/50 p-3">
                          <div className="mb-1 text-[11px] font-medium text-white/40">
                            {t.backupFilePathLabel}
                          </div>
                          <div className="truncate font-mono text-[11px] text-white/75">
                            {storageStats.dataFilePath}
                          </div>
                          <div className="mt-2 flex flex-wrap gap-2 text-[11px] text-white/55">
                            <span className="rounded-full bg-white/[0.05] px-2.5 py-0.5">
                              <strong className="text-white/90">
                                {storageStats.trackedGamesCount}
                              </strong>{' '}
                              {t.backupStatsTracked}
                            </span>
                            <span className="rounded-full bg-white/[0.05] px-2.5 py-0.5">
                              <strong className="text-white/90">
                                {storageStats.sessionsCount}
                              </strong>{' '}
                              {t.backupStatsSessions}
                            </span>
                            <span className="rounded-full bg-white/[0.05] px-2.5 py-0.5">
                              <strong className="text-white/90">
                                {storageStats.artworkCount}
                              </strong>{' '}
                              {t.backupStatsArtworks}
                              {storageStats.artworkBytes > 0
                                ? ` (${(storageStats.artworkBytes / (1024 * 1024)).toFixed(1)} Mo)`
                                : ''}
                            </span>
                            <span className="rounded-full bg-koma-accent/[0.1] px-2.5 py-0.5 text-koma-accent">
                              <strong className="font-bold">
                                {storageStats.wrappedDaysCount ?? 0}
                              </strong>{' '}
                              {t.backupStatsWrappedDays}
                            </span>
                          </div>
                        </div>
                      )}

                      <div className="space-y-2 text-xs text-white/75">
                        <label className="flex cursor-pointer items-center gap-2.5 select-none">
                          <input
                            type="checkbox"
                            checked={includeBackupArtworks}
                            onChange={(e) => setIncludeBackupArtworks(e.target.checked)}
                            className="h-3.5 w-3.5 accent-koma-accent"
                          />
                          <span>{t.backupIncludeArtworks}</span>
                        </label>
                        <label className="flex cursor-pointer items-center gap-2.5 select-none">
                          <input
                            type="checkbox"
                            checked={includeBackupKeys}
                            onChange={(e) => setIncludeBackupKeys(e.target.checked)}
                            className="h-3.5 w-3.5 accent-koma-accent"
                          />
                          <span>{t.backupIncludeApiKeys}</span>
                        </label>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          disabled={exportingData}
                          onClick={async () => {
                            setExportingData(true);
                            setBackupMessage(null);
                            const res = await exportKomaBackup({
                              includeArtworks: includeBackupArtworks,
                              includeApiKeys: includeBackupKeys,
                            });
                            setExportingData(false);
                            if (res.ok && 'filePath' in res) {
                              const mb = ((res.sizeBytes || 0) / (1024 * 1024)).toFixed(2);
                              const msg = isFr
                                ? `Sauvegarde exportée (${mb} Mo · ${res.artworksCount ?? 0} artworks)`
                                : `Backup exported (${mb} MB · ${res.artworksCount ?? 0} artworks)`;
                              setBackupMessage(msg);
                              onShowToast(msg);
                              void getKomaStorageStats().then((st) => st && setStorageStats(st));
                            } else if (!('canceled' in res && res.canceled) && res.error) {
                              setBackupMessage(res.error);
                            }
                          }}
                          className="flex h-9 cursor-pointer items-center gap-2 rounded-full bg-koma-accent px-4 text-xs font-bold text-[#07080B] transition hover:brightness-105 active:scale-95 disabled:opacity-50"
                        >
                          <DownloadIcon size={13} />
                          <span>{exportingData ? t.backupExportingBtn : t.backupExportBtn}</span>
                        </button>

                        <button
                          type="button"
                          disabled={importingData}
                          onClick={async () => {
                            setImportingData(true);
                            setBackupMessage(null);
                            const res = await importKomaBackup();
                            setImportingData(false);
                            if (res.ok && 'data' in res && res.data) {
                              onImportBackup(res.data, {
                                restoredArtworks: res.restoredArtworks ?? 0,
                                restoredGamesCount: res.restoredGamesCount ?? 0,
                              });
                              setBackupMessage(
                                isFr
                                  ? `Sauvegarde importée (${res.restoredGamesCount ?? 0} jeux, ${res.restoredArtworks ?? 0} artworks)`
                                  : `Backup imported (${res.restoredGamesCount ?? 0} games, ${res.restoredArtworks ?? 0} artworks)`
                              );
                              void getKomaStorageStats().then((st) => st && setStorageStats(st));
                            } else if (!('canceled' in res && res.canceled) && res.error) {
                              setBackupMessage(res.error);
                            }
                          }}
                          className="flex h-9 cursor-pointer items-center gap-2 rounded-full bg-white/[0.08] px-4 text-xs font-semibold text-white/90 transition hover:bg-white/[0.15] active:scale-95 disabled:opacity-50"
                        >
                          <span>{importingData ? t.backupImportingBtn : t.backupImportBtn}</span>
                        </button>

                        <button
                          type="button"
                          onClick={onClearLibraryCache}
                          className="ml-auto flex h-9 cursor-pointer items-center gap-2 rounded-full bg-white/[0.05] px-4 text-xs font-medium text-white/70 transition hover:bg-white/[0.11] hover:text-white"
                        >
                          <span>{isFr ? 'Vider le cache' : 'Clear cache'}</span>
                        </button>
                      </div>

                      {backupMessage && (
                        <div className="rounded-[10px] bg-[#07080B]/55 px-3 py-2 text-[11px] font-medium text-koma-accent">
                          {backupMessage}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* ======================== TAB 3: SYSTEM & DISPLAY ======================== */}
                {activeTab === 'app' && (
                  <div className="space-y-4">
                    {/* Language */}
                    <div className="flex items-center justify-between rounded-[18px] bg-white/[0.035] px-5 py-4">
                      <div>
                        <div className="text-sm font-semibold text-white/95">{t.languageTitle}</div>
                        <div className="mt-0.5 text-xs text-white/45">{t.languageSub}</div>
                      </div>
                      <div className="flex items-center gap-1 rounded-[12px] bg-[#07080B]/60 p-1">
                        <button
                          type="button"
                          onClick={() => onUpdateSettings({ language: 'fr' })}
                          className={`cursor-pointer rounded-[8px] px-3 py-1.5 text-xs font-semibold transition ${
                            settings.language === 'fr'
                              ? 'bg-white/95 text-[#07080B]'
                              : 'text-white/55 hover:text-white'
                          }`}
                        >
                          Français
                        </button>
                        <button
                          type="button"
                          onClick={() => onUpdateSettings({ language: 'en' })}
                          className={`cursor-pointer rounded-[8px] px-3 py-1.5 text-xs font-semibold transition ${
                            settings.language === 'en'
                              ? 'bg-white/95 text-[#07080B]'
                              : 'text-white/55 hover:text-white'
                          }`}
                        >
                          English
                        </button>
                      </div>
                    </div>

                    {/* Windows Startup & Boot Behavior */}
                    <div className="space-y-3 rounded-[18px] bg-white/[0.035] p-5">
                      <div className="flex items-center justify-between gap-4">
                        <div>
                          <div className="text-sm font-semibold text-white/95">
                            {isFr
                              ? 'Lancer AXON au démarrage de Windows'
                              : 'Launch AXON on Windows startup'}
                          </div>
                          <div className="mt-0.5 text-xs text-white/45">
                            {isFr
                              ? 'Ouvre automatiquement AXON à la connexion Windows pour garder le bouton Xbox et le suivi prêts.'
                              : 'Starts AXON automatically at Windows sign-in so controller wake and playtime tracking stay ready.'}
                          </div>
                        </div>
                        <ToggleSwitch
                          checked={loginItemEnabled}
                          onChange={() => void handleToggleLaunchAtLogin()}
                        />
                      </div>

                      <div className="h-px bg-white/[0.06]" />

                      <div className="flex items-center justify-between gap-4">
                        <div>
                          <div className="text-sm font-semibold text-white/95">
                            {isFr
                              ? 'Démarrer réduit dans la zone de notification'
                              : 'Start minimized to system tray'}
                          </div>
                          <div className="mt-0.5 text-xs text-white/45">
                            {isFr
                              ? 'Au démarrage de Windows, AXON reste discret en arrière-plan jusqu’à ce que tu l’ouvres.'
                              : 'On Windows startup, AXON stays quietly in the tray until opened.'}
                          </div>
                        </div>
                        <ToggleSwitch
                          checked={settings.startMinimized}
                          disabled={!loginItemEnabled}
                          onChange={() => void handleToggleStartMinimized()}
                        />
                      </div>

                      <div className="h-px bg-white/[0.06]" />

                      <div className="flex items-center justify-between gap-4">
                        <div>
                          <div className="text-sm font-semibold text-white/95">
                            {isFr ? 'Mode au démarrage' : 'Startup mode'}
                          </div>
                          <div className="mt-0.5 text-xs text-white/45">
                            {isFr
                              ? 'Choisis entre l’interface bureau ou le mode console TV à l’ouverture.'
                              : 'Choose between Desktop or 10-foot Console TV mode on launch.'}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 rounded-[12px] bg-[#07080B]/60 p-1">
                          <button
                            type="button"
                            onClick={() => onUpdateSettings({ startupMode: 'desktop' })}
                            className={`cursor-pointer rounded-[8px] px-3 py-1.5 text-xs font-semibold transition ${
                              settings.startupMode === 'desktop'
                                ? 'bg-white/95 text-[#07080B]'
                                : 'text-white/55 hover:text-white'
                            }`}
                          >
                            {isFr ? 'Bureau' : 'Desktop'}
                          </button>
                          <button
                            type="button"
                            onClick={() => onUpdateSettings({ startupMode: 'tv' })}
                            className={`cursor-pointer rounded-[8px] px-3 py-1.5 text-xs font-semibold transition ${
                              settings.startupMode === 'tv'
                                ? 'bg-white/95 text-[#07080B]'
                                : 'text-white/55 hover:text-white'
                            }`}
                          >
                            Console TV
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Console Mode Display & Game Launch Target */}
                    <div className="space-y-3.5 rounded-[18px] bg-white/[0.035] p-5">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="text-sm font-semibold text-white/95">
                            {isFr ? 'Écran du mode Console' : 'Console mode display'}
                          </div>
                          <div className="mt-0.5 text-xs text-white/45">
                            {isFr
                              ? 'Choisis sur quel écran AXON passe en mode Console (bouton Guide Xbox / PS ou bouton TV).'
                              : 'Choose which monitor opens Console mode (Xbox / PlayStation Guide button or TV button).'}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            void window.komaWindow?.getDisplays?.().then((list) => {
                              if (Array.isArray(list)) setDisplays(list);
                            });
                          }}
                          title={isFr ? 'Actualiser les écrans' : 'Refresh displays'}
                          className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/[0.06] text-white/70 transition hover:bg-white/[0.12] hover:text-white"
                        >
                          <RefreshIcon size={13} />
                        </button>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            komaSound.playTabSwitch();
                            onUpdateSettings({ consoleDisplayId: 'auto' });
                          }}
                          className={`cursor-pointer rounded-[12px] px-3.5 py-2 text-left text-xs transition ${
                            (settings.consoleDisplayId || 'auto') === 'auto'
                              ? 'bg-koma-accent font-bold text-[#07080B]'
                              : 'bg-[#07080B]/55 font-medium text-white/80 hover:bg-white/[0.08] hover:text-white'
                          }`}
                        >
                          <div>{isFr ? 'Écran actuel (auto)' : 'Current display (auto)'}</div>
                          <div
                            className={`mt-0.5 text-[10px] ${
                              (settings.consoleDisplayId || 'auto') === 'auto'
                                ? 'text-[#07080B]/70'
                                : 'text-white/40'
                            }`}
                          >
                            {isFr ? 'Suit la fenêtre AXON' : 'Follows AXON window'}
                          </div>
                        </button>

                        {displays.map((d, idx) => {
                          const active = settings.consoleDisplayId === d.id;
                          return (
                            <button
                              key={d.id}
                              type="button"
                              onClick={() => {
                                komaSound.playTabSwitch();
                                onUpdateSettings({ consoleDisplayId: d.id });
                              }}
                              className={`cursor-pointer rounded-[12px] px-3.5 py-2 text-left text-xs transition ${
                                active
                                  ? 'bg-koma-accent font-bold text-[#07080B]'
                                  : 'bg-[#07080B]/55 font-medium text-white/80 hover:bg-white/[0.08] hover:text-white'
                              }`}
                            >
                              <div className="flex items-center gap-1.5">
                                <span>{d.label || `${isFr ? 'Écran' : 'Display'} ${idx + 1}`}</span>
                                {d.isPrimary && (
                                  <span
                                    className={`rounded-full px-1.5 py-0.5 text-[9px] font-semibold ${
                                      active
                                        ? 'bg-[#07080B]/15 text-[#07080B]'
                                        : 'bg-white/[0.08] text-white/60'
                                    }`}
                                  >
                                    {isFr ? 'Principal' : 'Primary'}
                                  </span>
                                )}
                              </div>
                              <div
                                className={`mt-0.5 text-[10px] tabular-nums ${
                                  active ? 'text-[#07080B]/70' : 'text-white/40'
                                }`}
                              >
                                {d.nativeWidth} × {d.nativeHeight}
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      <div className="h-px bg-white/[0.06]" />

                      <div className="flex items-center justify-between gap-4">
                        <div>
                          <div className="text-sm font-semibold text-white/95">
                            {isFr
                              ? 'Lancer les jeux sur l’écran du mode Console'
                              : 'Launch games on the Console mode display'}
                          </div>
                          <div className="mt-0.5 text-xs text-white/45">
                            {isFr
                              ? 'Définit temporairement cet écran en écran principal Windows pendant le mode Console (et rétablit ton écran bureau automatiquement à la sortie).'
                              : 'Temporarily sets this monitor as the Windows primary display while in Console mode (automatically restored on exit).'}
                          </div>
                        </div>
                        <ToggleSwitch
                          checked={settings.launchGamesOnConsoleDisplay}
                          disabled={(settings.consoleDisplayId || 'auto') === 'auto'}
                          onChange={() =>
                            onUpdateSettings({
                              launchGamesOnConsoleDisplay: !settings.launchGamesOnConsoleDisplay,
                            })
                          }
                        />
                      </div>

                      <div className="h-px bg-white/[0.06]" />

                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="text-sm font-semibold text-white/95">
                            {isFr ? 'Périphérique audio en mode Console' : 'Console mode audio output'}
                          </div>
                          <div className="mt-0.5 text-xs text-white/45">
                            {isFr
                              ? 'Bascule automatiquement le son Windows vers ta télé ou tes enceintes dès que le mode Console s’ouvre, puis rétablit ton casque à la sortie.'
                              : 'Automatically switches Windows audio output to your TV or speakers in Console mode, and restores your desktop audio on exit.'}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            void window.komaWindow?.getAudioDevices?.().then((list) => {
                              if (Array.isArray(list)) setAudioDevices(list);
                            });
                          }}
                          title={isFr ? 'Actualiser les sorties audio' : 'Refresh audio devices'}
                          className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/[0.06] text-white/70 transition hover:bg-white/[0.12] hover:text-white"
                        >
                          <RefreshIcon size={13} />
                        </button>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            komaSound.playTabSwitch();
                            onUpdateSettings({ consoleAudioDeviceId: 'auto' });
                          }}
                          className={`cursor-pointer rounded-[12px] px-3.5 py-2 text-left text-xs transition ${
                            (settings.consoleAudioDeviceId || 'auto') === 'auto'
                              ? 'bg-koma-accent font-bold text-[#07080B]'
                              : 'bg-[#07080B]/55 font-medium text-white/80 hover:bg-white/[0.08] hover:text-white'
                          }`}
                        >
                          <div>{isFr ? 'Par défaut Windows (ne pas changer)' : 'Windows default (keep)'}</div>
                        </button>

                        {audioDevices.map((dev) => {
                          const active = settings.consoleAudioDeviceId === dev.id;
                          return (
                            <button
                              key={dev.id}
                              type="button"
                              onClick={() => {
                                komaSound.playTabSwitch();
                                onUpdateSettings({ consoleAudioDeviceId: dev.id });
                              }}
                              className={`cursor-pointer rounded-[12px] px-3.5 py-2 text-left text-xs transition ${
                                active
                                  ? 'bg-koma-accent font-bold text-[#07080B]'
                                  : 'bg-[#07080B]/55 font-medium text-white/80 hover:bg-white/[0.08] hover:text-white'
                              }`}
                            >
                              <div className="flex items-center gap-1.5">
                                <span>{dev.name}</span>
                                {dev.isDefault && (
                                  <span
                                    className={`rounded-full px-1.5 py-0.5 text-[9px] font-semibold ${
                                      active
                                        ? 'bg-[#07080B]/15 text-[#07080B]'
                                        : 'bg-white/[0.08] text-white/60'
                                    }`}
                                  >
                                    {isFr ? 'Actuel' : 'Current'}
                                  </span>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Behavior, Controller & Performance */}
                    <div className="space-y-3 rounded-[18px] bg-white/[0.035] p-5">
                      <div className="flex items-center justify-between gap-4">
                        <div>
                          <div className="text-sm font-semibold text-white/95">
                            {t.xboxGuideTitle}
                          </div>
                          <div className="mt-0.5 text-xs text-white/45">{t.xboxGuideSub}</div>
                        </div>
                        <ToggleSwitch
                          checked={settings.xboxGuideGlobal}
                          onChange={() =>
                            onUpdateSettings({ xboxGuideGlobal: !settings.xboxGuideGlobal })
                          }
                        />
                      </div>

                      <div className="h-px bg-white/[0.06]" />

                      <div className="flex items-center justify-between gap-4">
                        <div>
                          <div className="text-sm font-semibold text-white/95">
                            {t.keepInTrayTitle}
                          </div>
                          <div className="mt-0.5 text-xs text-white/45">{t.keepInTraySub}</div>
                        </div>
                        <ToggleSwitch
                          checked={settings.keepInTray}
                          onChange={() => onUpdateSettings({ keepInTray: !settings.keepInTray })}
                        />
                      </div>

                      <div className="h-px bg-white/[0.06]" />

                      <div className="flex items-center justify-between gap-4">
                        <div>
                          <div className="text-sm font-semibold text-white/95">
                            {isFr
                              ? 'Masquer AXON au lancement d’un jeu'
                              : 'Hide AXON when launching a game'}
                          </div>
                          <div className="mt-0.5 text-xs text-white/45">
                            {isFr
                              ? 'Désactivé, AXON reste ouvert derrière le jeu. Le mode éco reste automatique.'
                              : 'When off, AXON stays open behind your game. Power saving remains automatic.'}
                          </div>
                        </div>
                        <ToggleSwitch
                          checked={settings.hideOnGameLaunch}
                          onChange={() =>
                            onUpdateSettings({
                              hideOnGameLaunch: !settings.hideOnGameLaunch,
                            })
                          }
                        />
                      </div>

                      <div className="h-px bg-white/[0.06]" />

                      <div className="flex items-center justify-between gap-4">
                        <div>
                          <div className="text-sm font-semibold text-white/95">
                            {isFr
                              ? 'Réouvrir AXON à la fermeture d’un jeu'
                              : 'Reopen AXON after exiting a game'}
                          </div>
                          <div className="mt-0.5 text-xs text-white/45">
                            {isFr
                              ? 'Ramène automatiquement AXON au premier plan dès que tu quittes ta session.'
                              : 'Automatically brings AXON back into focus when your game session ends.'}
                          </div>
                        </div>
                        <ToggleSwitch
                          checked={settings.reopenAfterGameExit}
                          onChange={() =>
                            onUpdateSettings({
                              reopenAfterGameExit: !settings.reopenAfterGameExit,
                            })
                          }
                        />
                      </div>
                    </div>

                    {/* Interface, Audio & Accessibility */}
                    <div className="space-y-3 rounded-[18px] bg-white/[0.035] p-5">
                      <div className="flex items-center justify-between gap-4">
                        <div>
                          <div className="text-sm font-semibold text-white/95">
                            {t.clockFormatTitle}
                          </div>
                          <div className="mt-0.5 text-xs text-white/45">{t.clockFormatSub}</div>
                        </div>
                        <div className="flex items-center gap-1 rounded-[12px] bg-[#07080B]/60 p-1">
                          <button
                            type="button"
                            onClick={() => onUpdateSettings({ clock24h: true })}
                            className={`cursor-pointer rounded-[8px] px-3 py-1.5 text-xs font-semibold transition ${
                              settings.clock24h
                                ? 'bg-white/95 text-[#07080B]'
                                : 'text-white/55 hover:text-white'
                            }`}
                          >
                            24h
                          </button>
                          <button
                            type="button"
                            onClick={() => onUpdateSettings({ clock24h: false })}
                            className={`cursor-pointer rounded-[8px] px-3 py-1.5 text-xs font-semibold transition ${
                              !settings.clock24h
                                ? 'bg-white/95 text-[#07080B]'
                                : 'text-white/55 hover:text-white'
                            }`}
                          >
                            12h
                          </button>
                        </div>
                      </div>

                      <div className="h-px bg-white/[0.06]" />

                      <div className="flex items-center justify-between gap-4">
                        <div>
                          <div className="text-sm font-semibold text-white/95">
                            {t.uiSoundsTitle}
                          </div>
                          <div className="mt-0.5 text-xs text-white/45">{t.uiSoundsSub}</div>
                        </div>
                        <ToggleSwitch
                          checked={settings.uiSounds}
                          onChange={() => onUpdateSettings({ uiSounds: !settings.uiSounds })}
                        />
                      </div>

                      {settings.uiSounds && (
                        <div className="flex items-center justify-between gap-4 rounded-[12px] bg-[#07080B]/45 px-3.5 py-2.5">
                          <span className="text-xs font-medium text-white/65">
                            {isFr ? 'Volume des effets sonores' : 'Sound effects volume'}
                          </span>
                          <div className="flex items-center gap-3">
                            <input
                              type="range"
                              min={0.15}
                              max={1}
                              step={0.05}
                              value={settings.uiSoundVolume}
                              onChange={(e) => {
                                const v = Number(e.target.value);
                                komaSound.setVolume(v);
                                onUpdateSettings({ uiSoundVolume: v });
                              }}
                              onMouseUp={() => komaSound.playNavTick()}
                              onKeyUp={() => komaSound.playNavTick()}
                              className="h-1.5 w-28 cursor-pointer accent-koma-accent"
                            />
                            <span className="w-9 text-right text-xs font-semibold text-white/80 tabular-nums">
                              {Math.round(settings.uiSoundVolume * 100)}%
                            </span>
                          </div>
                        </div>
                      )}

                      <div className="h-px bg-white/[0.06]" />

                      <div className="flex items-center justify-between gap-4">
                        <div>
                          <div className="text-sm font-semibold text-white/95">
                            {isFr
                              ? 'Animation d’ouverture'
                              : 'Startup splash animation'}
                          </div>
                          <div className="mt-0.5 text-xs text-white/45">
                            {isFr
                              ? 'Affiche le logo AXON au lancement de l’application.'
                              : 'Displays the AXON logo intro when launching the app.'}
                          </div>
                        </div>
                        <ToggleSwitch
                          checked={settings.showStartupSplash}
                          onChange={() =>
                            onUpdateSettings({ showStartupSplash: !settings.showStartupSplash })
                          }
                        />
                      </div>

                      <div className="h-px bg-white/[0.06]" />

                      <div className="flex items-center justify-between gap-4">
                        <div>
                          <div className="text-sm font-semibold text-white/95">
                            {isFr ? 'Réduire les animations' : 'Reduce motion'}
                          </div>
                          <div className="mt-0.5 text-xs text-white/45">
                            {isFr
                              ? 'Désactive les transitions prolongées pour une navigation instantanée.'
                              : 'Minimizes motion and transitions for instant navigation.'}
                          </div>
                        </div>
                        <ToggleSwitch
                          checked={settings.reducedMotion}
                          onChange={() =>
                            onUpdateSettings({ reducedMotion: !settings.reducedMotion })
                          }
                        />
                      </div>
                    </div>

                    {/* Windows Quick Shortcuts — Desktop & Taskbar Pin */}
                    <div className="space-y-3.5 rounded-[18px] bg-white/[0.035] p-5">
                      <div>
                        <div className="text-sm font-semibold text-white/95">
                          {isFr ? 'Raccourcis Windows' : 'Windows shortcuts'}
                        </div>
                        <div className="mt-0.5 text-xs text-white/45">
                          {isFr
                            ? 'Accède à AXON en un clic depuis ton Bureau ou ta barre des tâches Windows.'
                            : 'Launch AXON in one click from your Desktop or Windows Taskbar.'}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          onClick={async () => {
                            komaSound.playConfirm();
                            const res = await window.komaWindow?.createDesktopShortcut?.();
                            if (res?.ok) {
                              if (res.status) setShortcutStatus(res.status);
                              const msg = isFr
                                ? 'Raccourci AXON créé sur le Bureau.'
                                : 'AXON Desktop shortcut created.';
                              setShortcutHint(msg);
                              onShowToast(msg);
                            } else if (res?.error) {
                              setShortcutHint(res.error);
                            }
                          }}
                          className="koma-ps5-btn flex h-9 cursor-pointer items-center gap-2 rounded-full bg-white/[0.09] px-4 text-xs font-semibold text-white/95 transition hover:bg-white/[0.16]"
                        >
                          <span>
                            {shortcutStatus?.desktopExists
                              ? isFr
                                ? '✓ Raccourci Bureau (mettre à jour)'
                                : '✓ Desktop shortcut (update)'
                              : isFr
                                ? 'Créer un raccourci sur le Bureau'
                                : 'Create desktop shortcut'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={async () => {
                            komaSound.playConfirm();
                            const res = await window.komaWindow?.pinToTaskbar?.();
                            if (res?.ok) {
                              if (res.status) setShortcutStatus(res.status);
                              const msg =
                                res.message ||
                                (isFr
                                  ? 'Clic droit sur AXON dans la barre des tâches → Épingler à la barre des tâches.'
                                  : 'Right-click AXON on the taskbar → Pin to taskbar.');
                              setShortcutHint(msg);
                              onShowToast(
                                res.alreadyPinned
                                  ? isFr
                                    ? 'AXON est déjà épinglé à la barre des tâches.'
                                    : 'AXON is already pinned to taskbar.'
                                  : isFr
                                    ? 'Raccourci prêt — clic droit → Épingler à la barre des tâches'
                                    : 'Shortcut ready — right-click → Pin to taskbar'
                              );
                            } else if (res?.error) {
                              setShortcutHint(res.error);
                            }
                          }}
                          className={`koma-ps5-btn flex h-9 cursor-pointer items-center gap-2 rounded-full px-4 text-xs font-semibold transition ${
                            shortcutStatus?.taskbarPinned
                              ? 'bg-[#4ADE80]/15 text-[#4ADE80]'
                              : 'bg-koma-accent text-[#07080B] hover:brightness-105'
                          }`}
                        >
                          <span>
                            {shortcutStatus?.taskbarPinned
                              ? isFr
                                ? '✓ Épinglé à la barre des tâches'
                                : '✓ Pinned to taskbar'
                              : isFr
                                ? 'Épingler à la barre des tâches'
                                : 'Pin to taskbar'}
                          </span>
                        </button>
                      </div>

                      {shortcutHint && (
                        <div className="rounded-[12px] bg-[#07080B]/50 px-3.5 py-2.5 text-[11px] leading-relaxed text-white/70">
                          {shortcutHint}
                        </div>
                      )}
                    </div>

                    {/* Automatic Updates */}
                    <div className="space-y-3 rounded-[18px] bg-white/[0.035] p-5">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-white/95">
                              {t.updatesTitle}
                            </span>
                            <span className="rounded-full bg-white/[0.06] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-white/75">
                              v{appVersion}
                            </span>
                            {updaterState && (
                              <span
                                className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                                  updaterState.status === 'downloaded' ||
                                  updaterState.status === 'available'
                                    ? 'bg-koma-accent/15 text-koma-accent'
                                    : updaterState.status === 'up-to-date'
                                      ? 'bg-[#4ADE80]/12 text-[#4ADE80]'
                                      : updaterState.status === 'error'
                                        ? 'bg-red-500/15 text-red-300'
                                        : 'bg-white/[0.06] text-white/60'
                                }`}
                              >
                                {updaterState.status === 'not-configured'
                                  ? t.updatesNotConfigured
                                  : updaterState.status === 'checking'
                                    ? t.updatesChecking
                                    : updaterState.status === 'available'
                                      ? `v${updaterState.availableVersion} ${t.updatesAvailable}`
                                      : updaterState.status === 'downloading'
                                        ? `${Math.round(updaterState.percent)}%`
                                        : updaterState.status === 'downloaded'
                                          ? t.updatesReadyToInstall
                                          : updaterState.status === 'error'
                                            ? isFr
                                              ? 'Erreur'
                                              : 'Error'
                                            : t.updatesUpToDate}
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 text-xs text-white/45">{t.updatesSub}</div>
                        </div>

                        <div className="flex items-center gap-2">
                          {updaterState?.status === 'available' ? (
                            <button
                              type="button"
                              onClick={() => void window.komaWindow?.updaterDownload?.()}
                              className="koma-ps5-btn flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-koma-accent px-4 text-xs font-bold text-[#07080B] hover:brightness-105"
                            >
                              <DownloadIcon size={13} />
                              <span>{t.updatesDownloadBtn}</span>
                            </button>
                          ) : updaterState?.status === 'downloaded' ? (
                            <button
                              type="button"
                              onClick={() => void window.komaWindow?.updaterInstall?.()}
                              className="koma-ps5-btn flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-[#4ADE80] px-4 text-xs font-bold text-[#07080B] hover:brightness-105"
                            >
                              <span>{t.updatesInstallBtn}</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={
                                updaterState?.status === 'checking' ||
                                updaterState?.status === 'downloading'
                              }
                              onClick={() => void window.komaWindow?.updaterCheck?.()}
                              className="flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-white/[0.07] px-4 text-xs font-semibold text-white/90 transition hover:bg-white/[0.14] disabled:opacity-45"
                            >
                              <RefreshIcon
                                size={13}
                                className={
                                  updaterState?.status === 'checking' ? 'animate-spin' : ''
                                }
                              />
                              <span>
                                {updaterState?.status === 'checking'
                                  ? t.updatesChecking
                                  : t.updatesCheckBtn}
                              </span>
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between rounded-[12px] bg-[#07080B]/45 px-3.5 py-2.5">
                        <span className="text-xs font-medium text-white/75">
                          {isFr
                            ? 'Vérifier automatiquement les mises à jour au démarrage'
                            : 'Check for updates automatically on startup'}
                        </span>
                        <ToggleSwitch
                          checked={settings.autoCheckUpdates}
                          onChange={() =>
                            onUpdateSettings({ autoCheckUpdates: !settings.autoCheckUpdates })
                          }
                        />
                      </div>

                      {updaterState?.status === 'downloading' && (
                        <div className="h-[5px] w-full overflow-hidden rounded-full bg-white/[0.08]">
                          <div
                            className="h-full rounded-full bg-koma-accent transition-all duration-300"
                            style={{ width: `${Math.min(100, Math.max(2, updaterState.percent))}%` }}
                          />
                        </div>
                      )}

                      {updaterState?.status === 'not-configured' && (
                        <div className="rounded-[12px] bg-[#07080B]/50 px-3.5 py-2.5 text-[11px] leading-relaxed text-white/55">
                          {t.updatesNotConfiguredHint}
                        </div>
                      )}

                      {updaterState?.status === 'error' && updaterState.error && (
                        <div className="rounded-[12px] bg-red-500/10 px-3.5 py-2 text-[11px] text-red-300">
                          {updaterState.error}
                        </div>
                      )}
                    </div>

                    {/* Reset Preferences & Welcome Guide */}
                    <div className="flex flex-wrap items-center justify-between gap-4 rounded-[18px] bg-white/[0.025] px-5 py-4">
                      <div>
                        <div className="text-sm font-semibold text-white/85">
                          {isFr
                            ? 'Réinitialiser les préférences'
                            : 'Reset preferences'}
                        </div>
                        <div className="mt-0.5 text-xs text-white/40">
                          {isFr
                            ? 'Remet les paramètres système par défaut sans toucher à tes jeux ni à ton temps de jeu.'
                            : 'Restores default app settings without affecting your games or playtime.'}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {onOpenOnboarding && (
                          <button
                            type="button"
                            onClick={onOpenOnboarding}
                            className="h-9 shrink-0 cursor-pointer rounded-full bg-white/[0.05] px-4 text-xs font-medium text-white/70 transition hover:bg-white/[0.11] hover:text-white"
                          >
                            {isFr ? 'Guide de bienvenue' : 'Welcome guide'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleResetPreferences()}
                          className={`h-9 shrink-0 cursor-pointer rounded-full px-4 text-xs font-semibold transition ${
                            confirmReset
                              ? 'bg-rose-500 text-white hover:bg-rose-400'
                              : 'bg-white/[0.06] text-white/75 hover:bg-white/[0.12] hover:text-white'
                          }`}
                        >
                          {confirmReset
                            ? isFr
                              ? 'Confirmer'
                              : 'Confirm'
                            : isFr
                              ? 'Réinitialiser'
                              : 'Reset'}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* ======================== TAB 4: INTEGRATIONS ======================== */}
                {activeTab === 'integrations' && (
                  <div className="space-y-4">
                    {/* Live Steam Sync Card */}
                    <div className="space-y-4 rounded-[18px] bg-white/[0.035] p-5">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold text-white/95">
                              {isFr ? 'Synchronisation Steam' : 'Steam sync'}
                            </span>
                            {steamSyncInfo && (
                              <span
                                className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                                  !steamSyncInfo.ok
                                    ? 'bg-rose-500/20 text-rose-300'
                                    : steamSyncInfo.source === 'steam-web-api'
                                      ? 'bg-[#4ADE80]/20 text-[#4ADE80]'
                                      : 'bg-koma-accent/20 text-koma-accent'
                                }`}
                              >
                                {!steamSyncInfo.ok
                                  ? isFr
                                    ? 'Erreur API'
                                    : 'API error'
                                  : steamSyncInfo.source === 'steam-web-api'
                                    ? isFr
                                      ? 'Steam Web API actif'
                                      : 'Steam Web API active'
                                    : isFr
                                      ? 'Sync locale + publique active'
                                      : 'Local + public sync active'}
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 text-xs text-white/45">
                            {isFr
                              ? 'Synchronise ton temps de jeu, tes succès débloqués et leurs dates directement sur AXON.'
                              : 'Sync your Steam playtime, unlocked achievements, and unlock dates directly inside AXON.'}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={onSyncSteam}
                          disabled={steamSyncing}
                          className="flex h-9 cursor-pointer items-center gap-2 rounded-full bg-white/95 px-4 text-xs font-bold text-[#07080B] transition hover:bg-white disabled:opacity-50"
                        >
                          <RefreshIcon size={13} className={steamSyncing ? 'animate-spin' : ''} />
                          <span>
                            {steamSyncing
                              ? isFr
                                ? 'Synchronisation…'
                                : 'Syncing…'
                              : isFr
                                ? 'Synchroniser maintenant'
                                : 'Sync now'}
                          </span>
                        </button>
                      </div>

                      {/* Auto-detected local Steam accounts on this PC */}
                      {steamSyncInfo && steamSyncInfo.localUsers.length > 0 && (
                        <div>
                          <div className="mb-1.5 text-[11px] font-semibold text-white/45">
                            {isFr
                              ? 'Comptes Steam détectés sur ce PC'
                              : 'Detected local Steam accounts'}
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {steamSyncInfo.localUsers.map((u) => {
                              const active = settings.steamId64 === u.steamId64;
                              return (
                                <button
                                  key={u.steamId64}
                                  type="button"
                                  onClick={() =>
                                    onUpdateSettings({
                                      steamId64: u.steamId64,
                                      displayName: u.personaName,
                                    })
                                  }
                                  className={`cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                                    active
                                      ? 'bg-koma-accent text-[#07080B]'
                                      : 'bg-white/[0.06] text-white/80 hover:bg-white/[0.12] hover:text-white'
                                  }`}
                                >
                                  {u.personaName}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-white/45">
                            SteamID64
                          </label>
                          <input
                            type="text"
                            value={settings.steamId64}
                            onChange={(e) => onUpdateSettings({ steamId64: e.target.value })}
                            placeholder="76561198..."
                            className="h-9 w-full rounded-[10px] bg-[#07080B]/60 px-3 text-xs text-white/90 placeholder-white/25 outline-none focus:bg-[#07080B]/90"
                          />
                        </div>
                        <div>
                          <div className="mb-1 flex items-center justify-between">
                            <label className="text-[11px] font-semibold text-white/45">
                              {isFr ? 'Clé Steam Web API' : 'Steam Web API key'}
                            </label>
                            <button
                              type="button"
                              onClick={() =>
                                void openExternalUrl('https://steamcommunity.com/dev/apikey')
                              }
                              className="cursor-pointer text-[10px] font-semibold text-koma-accent hover:underline"
                            >
                              {isFr ? 'Obtenir une clé →' : 'Get a key →'}
                            </button>
                          </div>
                          <input
                            type="password"
                            value={settings.steamApiKey}
                            onChange={(e) => onUpdateSettings({ steamApiKey: e.target.value })}
                            placeholder={
                              isFr ? 'Optionnel (clé Valve API)…' : 'Optional (Valve API key)…'
                            }
                            className="h-9 w-full rounded-[10px] bg-[#07080B]/60 px-3 text-xs text-white/90 placeholder-white/25 outline-none focus:bg-[#07080B]/90"
                          />
                        </div>
                      </div>

                      {/* Toggle: Import full Steam owned library */}
                      <div className="flex items-center justify-between rounded-[12px] bg-[#07080B]/45 px-3.5 py-3">
                        <div className="pr-3">
                          <div className="text-xs font-semibold text-white/90">
                            {isFr
                              ? 'Importer toute ma bibliothèque Steam (jeux non installés inclus)'
                              : 'Import full Steam library (including uninstalled games)'}
                          </div>
                          <div className="mt-0.5 text-[11px] text-white/45">
                            {isFr
                              ? 'Affiche tous tes jeux Steam via l’API avec un bouton « Installer » sur ceux non présents sur le PC.'
                              : 'Lists all owned Steam titles with an Install button for uninstalled ones.'}
                          </div>
                        </div>
                        <ToggleSwitch
                          checked={settings.importFullSteamLibrary}
                          onChange={() =>
                            onUpdateSettings({
                              importFullSteamLibrary: !settings.importFullSteamLibrary,
                            })
                          }
                        />
                      </div>

                      {steamSyncInfo?.error && (
                        <div className="rounded-[10px] bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
                          {steamSyncInfo.error}
                        </div>
                      )}

                      {steamSyncInfo?.profile?.avatarUrl && (
                        <div className="flex items-center justify-between rounded-[12px] bg-[#07080B]/45 px-3.5 py-2.5">
                          <div className="flex items-center gap-2.5">
                            <img
                              src={steamSyncInfo.profile.avatarUrl}
                              alt={steamSyncInfo.profile.personaName}
                              className="h-8 w-8 rounded-full object-cover"
                            />
                            <div className="text-xs">
                              <div className="font-semibold text-white/90">
                                {steamSyncInfo.profile.personaName}
                              </div>
                              <div className="text-[11px] text-white/45">
                                {isFr ? 'Profil Steam connecté' : 'Connected Steam profile'}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateSettings({
                                avatarId: 'steam-profile',
                                avatarUrl: steamSyncInfo.profile!.avatarUrl,
                                avatarPosition: 'center',
                                displayName: steamSyncInfo.profile!.personaName,
                              })
                            }
                            className="cursor-pointer rounded-[10px] bg-white/[0.08] px-3 py-1.5 text-[11px] font-semibold text-white/90 transition hover:bg-white/[0.15]"
                          >
                            {isFr ? 'Utiliser cet avatar' : 'Use this avatar'}
                          </button>
                        </div>
                      )}
                    </div>

                    {/* SteamGridDB API Card */}
                    <div className="space-y-3 rounded-[18px] bg-white/[0.035] p-5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2 text-sm font-semibold text-white/95">
                            <span>{t.sgdbKeyTitle}</span>
                            {settings.steamGridDbApiKey && (
                              <span className="rounded-full bg-[#4ADE80]/15 px-2.5 py-0.5 text-[10px] font-semibold text-[#4ADE80]">
                                {t.sgdbKeyActive}
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 text-xs text-white/45">{t.sgdbKeySub}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            void openExternalUrl(
                              'https://www.steamgriddb.com/profile/preferences/api'
                            )
                          }
                          className="cursor-pointer text-[11px] font-semibold text-koma-accent hover:underline"
                        >
                          {t.sgdbGetKey}
                        </button>
                      </div>
                      <input
                        type="password"
                        value={settings.steamGridDbApiKey}
                        onChange={(e) => onUpdateSettings({ steamGridDbApiKey: e.target.value })}
                        placeholder={t.sgdbKeyPlaceholder}
                        className="h-9 w-full rounded-[10px] bg-[#07080B]/60 px-3 text-xs text-white/90 placeholder-white/25 outline-none focus:bg-[#07080B]/90"
                      />
                    </div>
                  </div>
                )}

                {/* ======================== TAB 5: FEEDBACK & IDEAS ======================== */}
                {activeTab === 'feedback' && (
                  <FeedbackPanel
                    language={settings.language}
                    initialSubTab={initialFeedbackSubTab}
                    gamesCount={games.length}
                    currentMode={currentMode}
                    onShowToast={onShowToast}
                  />
                )}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
