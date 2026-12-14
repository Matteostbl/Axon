import { KomaLogo } from './KomaLogo';
import { RefreshIcon, WinCloseIcon, WinMaximizeIcon, WinMinimizeIcon } from './Icons';

interface TitlebarProps {
  subtitle?: string;
  scanning: boolean;
  scannedCount: number;
  onRescan: () => void;
  onToggleFullscreen: () => void;
}

export function Titlebar({
  subtitle,
  scanning,
  scannedCount,
  onRescan,
  onToggleFullscreen,
}: TitlebarProps) {
  const handleMinimize = () => {
    if (window.komaWindow?.isNativeApp) {
      void window.komaWindow.minimize();
    } else {
      onToggleFullscreen();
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

  return (
    <header
      data-tauri-drag-region
      onDoubleClick={handleMaximize}
      className="koma-drag-region relative z-40 flex h-[38px] w-full shrink-0 select-none items-center justify-between bg-[#08090C]/75 pl-5 backdrop-blur-2xl"
    >
      {/* Left: AXON Mark + Active context */}
      <div className="flex items-center gap-2.5 text-xs">
        <KomaLogo size={18} />
        <span className="font-bold tracking-[0.14em] text-white/85">AXON</span>
        {subtitle && (
          <>
            <span className="text-white/25">—</span>
            <span className="font-normal text-white/40">{subtitle}</span>
          </>
        )}
      </div>

      {/* Right: Scan status pill + Native Windows 11 Controls */}
      <div className="koma-no-drag flex h-full items-center">
        <button
          onClick={onRescan}
          disabled={scanning}
          title="Rescan installed PC games (Steam, Epic, GOG)"
          className="mr-3 flex cursor-pointer items-center gap-2 rounded-full bg-white/[0.04] px-3 py-1 text-[11px] font-medium text-white/55 transition hover:bg-white/[0.08] hover:text-white/90 disabled:opacity-50"
        >
          <RefreshIcon size={12} className={scanning ? 'animate-spin text-koma-accent' : ''} />
          <span>{scanning ? 'Scanning PC…' : `${scannedCount} PC games detected`}</span>
        </button>

        {/* Native Windows 11 Frameless Controls */}
        <button
          onClick={handleMinimize}
          title="Minimize"
          className="flex h-full w-[46px] cursor-pointer items-center justify-center text-white/65 transition hover:bg-white/[0.08] hover:text-white"
        >
          <WinMinimizeIcon />
        </button>
        <button
          onClick={handleMaximize}
          title="Maximize / Restore"
          className="flex h-full w-[46px] cursor-pointer items-center justify-center text-white/65 transition hover:bg-white/[0.08] hover:text-white"
        >
          <WinMaximizeIcon />
        </button>
        <button
          onClick={handleClose}
          title="Close"
          className="flex h-full w-[46px] cursor-pointer items-center justify-center text-white/65 transition hover:bg-rose-500/80 hover:text-white"
        >
          <WinCloseIcon />
        </button>
      </div>
    </header>
  );
}
