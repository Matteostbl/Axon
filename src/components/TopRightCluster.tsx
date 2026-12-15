import { getAvatarInitials } from '../data/avatars';
import type { TranslationDict } from '../i18n/translations';
import {
  GamepadIcon,
  TvModeIcon,
  WinCloseIcon,
  WinMaximizeIcon,
  WinMinimizeIcon,
} from './Icons';
import { useClock } from '../hooks/useClock';

interface TopRightClusterProps {
  mode: 'desktop' | 'tv';
  t: TranslationDict;
  gamepadConnected: boolean;
  gamepadBattery?: number | null;
  avatarUrl: string;
  avatarPosition?: 'center' | 'top';
  displayName?: string;
  clock24h?: boolean;
  focusedTarget?: 'mode' | 'profile' | null;
  onToggleMode: () => void;
  onOpenSettings: () => void;
}

export function TopRightCluster({
  mode,
  t,
  gamepadConnected,
  gamepadBattery,
  avatarUrl,
  avatarPosition = 'top',
  displayName = 'Profil',
  clock24h = true,
  focusedTarget = null,
  onToggleMode,
  onOpenSettings,
}: TopRightClusterProps) {
  const time = useClock(clock24h);

  const handleMinimize = () => {
    if (window.komaWindow?.isNativeApp) {
      void window.komaWindow.minimize();
    }
  };

  const handleMaximize = () => {
    if (window.komaWindow?.isNativeApp) {
      void window.komaWindow.toggleMaximize();
    } else if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const handleClose = () => {
    if (window.komaWindow?.isNativeApp) {
      void window.komaWindow.close();
    } else {
      window.close();
    }
  };

  const isTv = mode === 'tv';
  const isFr = t.play === 'Jouer';
  const hasAvatar = Boolean(avatarUrl && avatarUrl.trim());
  const initials = getAvatarInitials(displayName);
  const modePillFocused = focusedTarget === 'mode';
  const profileFocused = focusedTarget === 'profile';

  const modePillLabel = isTv
    ? isFr
      ? 'Retour au mode fenêtré'
      : 'Back to windowed mode'
    : isFr
      ? 'Mode plein écran'
      : 'Fullscreen mode';

  return (
    <div
      className={`koma-no-drag flex shrink-0 items-center ${
        isTv ? 'gap-[22px]' : 'gap-[10px] xl:gap-[14px]'
      }`}
    >
      {/* Pill Switch between Windowed Desktop & Fullscreen Console — 100% rounded pill matching gamepad badge */}
      <button
        type="button"
        onClick={onToggleMode}
        title={mode === 'desktop' ? t.switchToTv : t.switchToDesktop}
        className={`flex shrink-0 cursor-pointer items-center justify-center rounded-full font-semibold transition-all duration-200 ${
          isTv
            ? 'h-[48px] gap-3 px-6 text-[17px] xl:h-[54px] xl:px-7 xl:text-[19px]'
            : 'h-[38px] gap-2 px-4 text-[13.5px]'
        } ${
          modePillFocused
            ? 'bg-white text-[#07080B]'
            : 'bg-white/[0.06] text-white/90 hover:bg-white hover:text-[#07080B]'
        }`}
      >
        <TvModeIcon size={isTv ? 20 : 16} />
        <span className="whitespace-nowrap">{modePillLabel}</span>
      </button>

      {/* Gamepad Status Pill — only shown when a controller is actively connected */}
      {gamepadConnected && (
        <div
          title={t.controllerConnected}
          className={`flex shrink-0 items-center rounded-full bg-white/[0.04] font-semibold ${
            isTv
              ? 'h-[48px] gap-3 px-6 text-[19px] text-[#DFF7EE] xl:h-[56px] xl:text-[22px]'
              : 'h-[38px] gap-2 px-4 text-[14px] text-white/95'
          }`}
        >
          <GamepadIcon
            size={isTv ? 24 : 17}
            className={isTv ? 'text-[#DFF7EE]' : 'text-[#4ADE80]'}
          />
          <span>{`${gamepadBattery ?? 95}%`}</span>
        </div>
      )}

      {/* Live Clock (matches Figma 45:3967 Desktop & 45:4336 TV) */}
      <span
        className={`px-0.5 tracking-tight text-white/95 select-none ${
          isTv
            ? 'text-[28px] font-bold xl:text-[34px]'
            : 'text-[20px] font-semibold'
        }`}
      >
        {time}
      </span>

      {/* Clickable User Avatar — custom photo or subtle monogram fallback */}
      <button
        type="button"
        onClick={onOpenSettings}
        title={`${displayName} — ${t.settingsProfileTab}`}
        style={
          !hasAvatar
            ? {
                background:
                  'linear-gradient(135deg, rgba(var(--koma-accent-rgb), 0.34), rgba(255,255,255,0.08))',
              }
            : undefined
        }
        className={`koma-ps5-btn flex shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-full bg-white/[0.08] transition-all duration-200 ${
          isTv ? 'h-[50px] w-[50px] xl:h-[58px] xl:w-[58px]' : 'h-[40px] w-[40px]'
        } ${
          profileFocused
            ? 'scale-105 ring-2 ring-white'
            : ''
        }`}
      >
        {hasAvatar ? (
          <img
            src={avatarUrl}
            alt={displayName}
            className={`h-full w-full object-cover ${
              avatarPosition === 'top' ? 'object-top' : 'object-center'
            }`}
          />
        ) : (
          <span
            className={`font-semibold tracking-tight text-white/95 select-none ${
              isTv ? 'text-[18px] xl:text-[21px]' : 'text-[13.5px]'
            }`}
          >
            {initials}
          </span>
        )}
      </button>

      {/* Integrated Windows Controls (matches Figma 45:3969–45:3978) */}
      {mode === 'desktop' && (
        <>
          <div className="h-[20px] w-px shrink-0 bg-white/[0.14]" />
          <div className="flex items-center gap-[4px]">
            <button
              type="button"
              onClick={handleMinimize}
              title={t.minimize}
              className="flex h-[38px] w-[38px] cursor-pointer items-center justify-center rounded-[12px] text-white/75 transition hover:bg-white/[0.08] hover:text-white"
            >
              <WinMinimizeIcon />
            </button>
            <button
              type="button"
              onClick={handleMaximize}
              title={t.maximize}
              className="flex h-[38px] w-[38px] cursor-pointer items-center justify-center rounded-[12px] text-white/75 transition hover:bg-white/[0.08] hover:text-white"
            >
              <WinMaximizeIcon />
            </button>
            <button
              type="button"
              onClick={handleClose}
              title={t.close}
              className="flex h-[38px] w-[38px] cursor-pointer items-center justify-center rounded-[12px] text-white/75 transition hover:bg-rose-500/80 hover:text-white"
            >
              <WinCloseIcon />
            </button>
          </div>
        </>
      )}
    </div>
  );
}
