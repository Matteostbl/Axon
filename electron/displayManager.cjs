/**
 * Native Windows Display Manager via Electron `screen` + Win32 `user32.dll` (koffi).
 * - Lists all connected monitors with friendly names & native resolutions
 * - Moves AXON Console Mode cleanly onto the user's chosen monitor (e.g. 4K living-room TV)
 * - Optionally switches the Windows Primary Display while in Console Mode (exact Steam Big Picture
 *   behavior) so DirectX/Vulkan games launch directly on the Console TV, and ALWAYS restores the
 *   original desktop primary display on exit or app quit!
 * - ZERO PowerShell, ZERO external binaries, ZERO anti-cheat hooks.
 */
const koffi = require('koffi');

const DISPLAY_DEVICE_ATTACHED_TO_DESKTOP = 0x00000001;
const DISPLAY_DEVICE_PRIMARY_DEVICE = 0x00000004;
const ENUM_CURRENT_SETTINGS = 0xffffffff;
const DM_POSITION = 0x00000020;
const CDS_UPDATEREGISTRY = 0x00000001;
const CDS_SET_PRIMARY = 0x00000010;
const CDS_NORESET = 0x10000000;
const DISP_CHANGE_SUCCESSFUL = 0;

const DEVMODE_SIZE = 220;
const OFF_DMSIZE = 68;
const OFF_DMFIELDS = 72;
const OFF_POS_X = 76;
const OFF_POS_Y = 80;
const OFF_PELS_W = 172;
const OFF_PELS_H = 176;

let DISPLAY_DEVICEW = null;
let EnumDisplayDevicesW = null;
let EnumDisplaySettingsW = null;
let ChangeDisplaySettingsExW = null;

function initWin32DisplayApi() {
  if (process.platform !== 'win32' || EnumDisplayDevicesW) return;
  try {
    const user32 = koffi.load('user32.dll');
    DISPLAY_DEVICEW = koffi.struct('AXON_DISPLAY_DEVICEW', {
      cb: 'uint32',
      DeviceName: koffi.array('uint16', 32),
      DeviceString: koffi.array('uint16', 128),
      StateFlags: 'uint32',
      DeviceID: koffi.array('uint16', 128),
      DeviceKey: koffi.array('uint16', 128),
    });
    EnumDisplayDevicesW = user32.func('EnumDisplayDevicesW', 'bool', [
      'str16',
      'uint32',
      koffi.inout(koffi.pointer(DISPLAY_DEVICEW)),
      'uint32',
    ]);
    EnumDisplaySettingsW = user32.func('EnumDisplaySettingsW', 'bool', [
      'str16',
      'uint32',
      'uint8 *',
    ]);
    ChangeDisplaySettingsExW = user32.func('ChangeDisplaySettingsExW', 'int32', [
      'str16',
      'uint8 *',
      'void *',
      'uint32',
      'void *',
    ]);
  } catch {
    EnumDisplayDevicesW = null;
  }
}

function utf16ArrayToString(arr) {
  return Buffer.from(new Uint16Array(arr).buffer)
    .toString('utf16le')
    .replace(/\0.*$/, '');
}

function listWin32ActiveDisplays() {
  initWin32DisplayApi();
  if (!EnumDisplayDevicesW || !EnumDisplaySettingsW) return [];

  const out = [];
  const cbSize = koffi.sizeof(DISPLAY_DEVICEW);
  for (let i = 0; i < 16; i++) {
    const dd = {
      cb: cbSize,
      DeviceName: new Array(32).fill(0),
      DeviceString: new Array(128).fill(0),
      StateFlags: 0,
      DeviceID: new Array(128).fill(0),
      DeviceKey: new Array(128).fill(0),
    };
    if (!EnumDisplayDevicesW(null, i, dd, 0)) break;
    if (!(dd.StateFlags & DISPLAY_DEVICE_ATTACHED_TO_DESKTOP)) continue;

    const deviceName = utf16ArrayToString(dd.DeviceName);
    const dm = Buffer.alloc(DEVMODE_SIZE);
    dm.writeUInt16LE(DEVMODE_SIZE, OFF_DMSIZE);
    if (!EnumDisplaySettingsW(deviceName, ENUM_CURRENT_SETTINGS, dm)) continue;

    out.push({
      deviceName,
      isPrimary: Boolean(dd.StateFlags & DISPLAY_DEVICE_PRIMARY_DEVICE),
      x: dm.readInt32LE(OFF_POS_X),
      y: dm.readInt32LE(OFF_POS_Y),
      w: dm.readUInt32LE(OFF_PELS_W),
      h: dm.readUInt32LE(OFF_PELS_H),
      devMode: dm,
    });
  }
  return out;
}

class DisplayManager {
  constructor() {
    this.savedPrimarySnapshot = null; // { primaryDeviceName, positions: Map<deviceName, { x, y }> }
    this.activeSwitchedDevice = null;
    this.savedDesktopBounds = null;
    this.savedDesktopMaximized = false;
    this.isInConsoleMode = false;
    this.activeConsoleDisplayId = null;
    this.pendingMoveTimer = null;
  }

  hasSwitchedPrimary() {
    return Boolean(this.savedPrimarySnapshot);
  }

  getAvailableDisplays(screen) {
    try {
      const primary = screen.getPrimaryDisplay();
      const all = screen.getAllDisplays();
      return all.map((d, idx) => {
        const sf = d.scaleFactor || 1;
        const nativeW = Math.round(d.bounds.width * sf);
        const nativeH = Math.round(d.bounds.height * sf);
        const rawLabel = typeof d.label === 'string' && d.label.trim() ? d.label.trim() : '';
        return {
          id: String(d.id),
          label: rawLabel || `Écran ${idx + 1}`,
          nativeWidth: nativeW,
          nativeHeight: nativeH,
          bounds: { ...d.bounds },
          scaleFactor: sf,
          isPrimary: d.id === primary.id,
        };
      });
    } catch {
      return [];
    }
  }

  findTargetDisplay(screen, consoleDisplayId, mainWindow) {
    const all = screen.getAllDisplays();
    if (consoleDisplayId && consoleDisplayId !== 'auto') {
      const match = all.find((d) => String(d.id) === String(consoleDisplayId));
      if (match) return match;
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      try {
        return screen.getDisplayMatching(mainWindow.getBounds());
      } catch {
        // fallback to primary
      }
    }
    return screen.getPrimaryDisplay();
  }

  /**
   * Matches an Electron Display object to its Win32 `\\.\DISPLAYx` device.
   */
  matchWin32Display(electronDisplay, winDisplays) {
    if (!electronDisplay || !winDisplays.length) return null;
    const sf = electronDisplay.scaleFactor || 1;
    const targetPhysW = Math.round(electronDisplay.bounds.width * sf);
    const targetPhysH = Math.round(electronDisplay.bounds.height * sf);

    // 1. Exact primary match if Electron says it's primary (bounds 0,0)
    if (electronDisplay.bounds.x === 0 && electronDisplay.bounds.y === 0) {
      const prim = winDisplays.find((d) => d.isPrimary);
      if (prim) return prim;
    }

    // 2. Match by exact physical resolution & closest scaled coordinates
    let best = null;
    let bestScore = Infinity;
    for (const wd of winDisplays) {
      const sizeDiff = Math.abs(wd.w - targetPhysW) + Math.abs(wd.h - targetPhysH);
      const posDiffDirect =
        Math.abs(wd.x - electronDisplay.bounds.x) + Math.abs(wd.y - electronDisplay.bounds.y);
      const posDiffScaled =
        Math.abs(wd.x - Math.round(electronDisplay.bounds.x * sf)) +
        Math.abs(wd.y - Math.round(electronDisplay.bounds.y * sf));
      const score = sizeDiff * 4 + Math.min(posDiffDirect, posDiffScaled);
      if (score < bestScore) {
        bestScore = score;
        best = wd;
      }
    }
    return best;
  }

  /**
   * Temporarily sets the Console Mode monitor as Windows Primary Display so games launch on it.
   * Always records the original primary layout for guaranteed restore.
   */
  activatePrimaryDisplayForConsole(electronDisplay) {
    if (process.platform !== 'win32') return false;
    initWin32DisplayApi();
    if (!ChangeDisplaySettingsExW) return false;

    const winDisplays = listWin32ActiveDisplays();
    if (winDisplays.length < 2) return false;

    const target = this.matchWin32Display(electronDisplay, winDisplays);
    if (!target || target.isPrimary) return false;

    // Already switched to this display
    if (this.activeSwitchedDevice === target.deviceName) return true;

    // Save original primary layout once (never overwrite saved original with a temporary switch!)
    if (!this.savedPrimarySnapshot) {
      const currentPrimary = winDisplays.find((d) => d.isPrimary);
      if (!currentPrimary) return false;
      const positions = new Map();
      for (const wd of winDisplays) {
        positions.set(wd.deviceName, { x: wd.x, y: wd.y });
      }
      this.savedPrimarySnapshot = {
        primaryDeviceName: currentPrimary.deviceName,
        positions,
      };
    }

    const offsetX = target.x;
    const offsetY = target.y;

    try {
      for (const wd of winDisplays) {
        const dm = Buffer.from(wd.devMode);
        dm.writeUInt32LE(DM_POSITION, OFF_DMFIELDS);
        dm.writeInt32LE(wd.x - offsetX, OFF_POS_X);
        dm.writeInt32LE(wd.y - offsetY, OFF_POS_Y);
        const flags =
          CDS_UPDATEREGISTRY |
          CDS_NORESET |
          (wd.deviceName === target.deviceName ? CDS_SET_PRIMARY : 0);
        ChangeDisplaySettingsExW(wd.deviceName, dm, null, flags, null);
      }
      const res = ChangeDisplaySettingsExW(null, null, null, 0, null);
      if (res === DISP_CHANGE_SUCCESSFUL) {
        this.activeSwitchedDevice = target.deviceName;
        return true;
      }
    } catch {
      // non-fatal
    }
    return false;
  }

  /**
   * Restores the user's original Windows Primary Display and exact desktop monitor positions.
   */
  restoreOriginalPrimaryDisplay() {
    if (process.platform !== 'win32' || !this.savedPrimarySnapshot) return false;
    initWin32DisplayApi();
    if (!ChangeDisplaySettingsExW) {
      this.savedPrimarySnapshot = null;
      this.activeSwitchedDevice = null;
      return false;
    }

    const { primaryDeviceName, positions } = this.savedPrimarySnapshot;
    const winDisplays = listWin32ActiveDisplays();
    const origTarget = winDisplays.find((d) => d.deviceName === primaryDeviceName);
    if (!origTarget) {
      this.savedPrimarySnapshot = null;
      this.activeSwitchedDevice = null;
      return false;
    }

    try {
      for (const wd of winDisplays) {
        const savedPos = positions.get(wd.deviceName);
        if (!savedPos) continue;
        const dm = Buffer.from(wd.devMode);
        dm.writeUInt32LE(DM_POSITION, OFF_DMFIELDS);
        dm.writeInt32LE(savedPos.x, OFF_POS_X);
        dm.writeInt32LE(savedPos.y, OFF_POS_Y);
        const flags =
          CDS_UPDATEREGISTRY |
          CDS_NORESET |
          (wd.deviceName === primaryDeviceName ? CDS_SET_PRIMARY : 0);
        ChangeDisplaySettingsExW(wd.deviceName, dm, null, flags, null);
      }
      ChangeDisplaySettingsExW(null, null, null, 0, null);
    } catch {
      // ignore
    } finally {
      this.savedPrimarySnapshot = null;
      this.activeSwitchedDevice = null;
    }
    return true;
  }

  enterConsoleDisplay(mainWindow, screen, consoleDisplayId) {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (this.pendingMoveTimer) {
      clearTimeout(this.pendingMoveTimer);
      this.pendingMoveTimer = null;
    }

    const target = this.findTargetDisplay(screen, consoleDisplayId, mainWindow);
    const targetId = String(target.id);

    // Already fullscreen on the exact requested Console monitor — avoid redundant flicker
    if (this.isInConsoleMode && this.activeConsoleDisplayId === targetId && mainWindow.isFullScreen()) {
      return;
    }

    // Remember desktop window geometry once before entering Console Mode
    if (!this.isInConsoleMode && !mainWindow.isFullScreen() && !this.savedDesktopBounds) {
      try {
        this.savedDesktopMaximized = mainWindow.isMaximized();
        this.savedDesktopBounds = mainWindow.getNormalBounds
          ? mainWindow.getNormalBounds()
          : mainWindow.getBounds();
      } catch {
        this.savedDesktopBounds = null;
      }
    }

    this.isInConsoleMode = true;
    this.activeConsoleDisplayId = targetId;

    try {
      // CRITICAL on Windows: unmaximize & leave fullscreen BEFORE moving across monitors,
      // otherwise SetWindowPos / setBounds stays trapped on the previous monitor!
      if (mainWindow.isFullScreen()) {
        mainWindow.setFullScreen(false);
      }
      if (mainWindow.isMaximized()) {
        mainWindow.unmaximize();
      }

      const b = target.bounds;
      const stageW = Math.max(640, Math.min(1280, b.width - 80));
      const stageH = Math.max(400, Math.min(720, b.height - 80));
      const stageX = b.x + Math.round((b.width - stageW) / 2);
      const stageY = b.y + Math.round((b.height - stageH) / 2);

      // Step 1: Move window center onto the target monitor so Windows updates its per-monitor DPI context
      mainWindow.setBounds({ x: stageX, y: stageY, width: stageW, height: stageH }, false);

      // Step 2: After Windows settles the cross-monitor DPI move (~45ms), snap to full bounds & enter fullscreen
      this.pendingMoveTimer = setTimeout(() => {
        this.pendingMoveTimer = null;
        if (!mainWindow || mainWindow.isDestroyed() || !this.isInConsoleMode) return;
        try {
          mainWindow.setBounds({ x: b.x, y: b.y, width: b.width, height: b.height }, false);
          mainWindow.setFullScreen(true);
        } catch {
          try {
            mainWindow.setFullScreen(true);
          } catch {
            // ignore
          }
        }
      }, 45);
    } catch {
      try {
        mainWindow.setFullScreen(true);
      } catch {
        // ignore
      }
    }
  }

  /**
   * Switches Windows Primary Display ONLY when actually launching a game from Console Mode
   * on a secondary monitor — so entering/exiting Console Mode NEVER causes a black screen flash!
   */
  preparePrimaryForConsoleGameLaunch(screen, consoleDisplayId, switchPrimaryForGames) {
    if (!this.isInConsoleMode || !switchPrimaryForGames) return false;
    if (!consoleDisplayId || consoleDisplayId === 'auto') return false;
    const all = screen.getAllDisplays();
    const target = all.find((d) => String(d.id) === String(consoleDisplayId));
    if (!target) return false;
    if (target.id === screen.getPrimaryDisplay().id) return false;
    return this.activatePrimaryDisplayForConsole(target);
  }

  exitConsoleDisplay(mainWindow) {
    if (this.pendingMoveTimer) {
      clearTimeout(this.pendingMoveTimer);
      this.pendingMoveTimer = null;
    }
    this.isInConsoleMode = false;
    this.activeConsoleDisplayId = null;

    const restoredPrimary = this.restoreOriginalPrimaryDisplay();

    const restoreWindow = () => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      try {
        if (mainWindow.isFullScreen()) {
          mainWindow.setFullScreen(false);
        }
        if (this.savedDesktopBounds) {
          mainWindow.setBounds(this.savedDesktopBounds, false);
          if (this.savedDesktopMaximized) {
            mainWindow.maximize();
          }
        }
      } catch {
        // ignore
      } finally {
        this.savedDesktopBounds = null;
        this.savedDesktopMaximized = false;
      }
    };

    if (restoredPrimary) {
      setTimeout(restoreWindow, 220);
    } else {
      restoreWindow();
    }
  }
}

module.exports = { DisplayManager };
