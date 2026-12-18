const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  dialog,
  ipcMain,
  nativeImage,
  net,
  protocol,
  screen,
  session,
  shell,
} = require('electron');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const { spawn } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const {
  scanInstalledPcGames,
  fetchSteamAchievementsForApp,
  syncSteamAccount,
  fetchBackloggdForTitle,
  autoFetchGameArtworks,
  fetchHltbForGame,
  searchGlobalGames,
  fetchBackloggdCoverBySlug,
} = require('./pcScanner.cjs');
const { PlaytimeTracker } = require('./playtimeTracker.cjs');
const { NativeXInputMonitor } = require('./xinputNative.cjs');
const { NativeSonyHidMonitor } = require('./sonyHidMonitor.cjs');
const { DisplayManager } = require('./displayManager.cjs');
const { AudioManager } = require('./audioManager.cjs');
const { WrappedStore } = require('./wrappedStore.cjs');
const { KomaAutoUpdater } = require('./autoUpdater.cjs');
const {
  loadUserData,
  saveUserData,
  getStorageStats,
  buildPortableBackup,
  restorePortableBackup,
} = require('./dataStore.cjs');

// ============================================================================
// SECURITY VALIDATION HELPERS (Anti-SSRF, Anti-UNC, Anti-Path-Traversal, IPC Origin)
// ============================================================================
const ALLOWED_LAUNCH_EXTS = new Set(['.exe', '.lnk', '.url', '.bat', '.cmd']);
const ALLOWED_RIOT_PRODUCTS = new Set(['league_of_legends', 'teamfighttactics', 'valorant']);

function isTrustedIpcSender(event) {
  try {
    if (!mainWindow || mainWindow.isDestroyed()) return false;
    if (event.sender !== mainWindow.webContents) return false;
    const frameUrl = event.senderFrame?.url || event.sender.getURL() || '';
    if (frameUrl.startsWith('file://')) return true;
    if (!app.isPackaged && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(frameUrl)) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function secureHandle(channel, handler) {
  ipcMain.handle(channel, (event, ...args) => {
    if (!isTrustedIpcSender(event)) {
      throw new Error('Unauthorized IPC origin');
    }
    return handler(event, ...args);
  });
}

function isPrivateOrLocalHost(hostname) {
  const h = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!h || h === 'localhost' || h === '::1' || h.endsWith('.local') || h.endsWith('.internal')) {
    return true;
  }
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
  }
  return false;
}

function parseSafeWebUrl(rawUrl, blockPrivate = false) {
  if (typeof rawUrl !== 'string' || rawUrl.length > 2048) return null;
  try {
    const u = new URL(rawUrl.trim());
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    if (blockPrivate && isPrivateOrLocalHost(u.hostname)) return null;
    return u.toString();
  } catch {
    return null;
  }
}

function isSafeLocalExecutablePath(exePath) {
  if (typeof exePath !== 'string' || !exePath.trim()) return false;
  const trimmed = exePath.trim();
  // Block UNC network shares (\\server\share\evil.exe) & device paths (\\.\...)
  if (trimmed.startsWith('\\\\') || trimmed.startsWith('//')) return false;
  if (!/^[A-Za-z]:\\/.test(trimmed)) return false;
  const ext = path.extname(trimmed).toLowerCase();
  if (!ALLOWED_LAUNCH_EXTS.has(ext)) return false;
  try {
    const st = fs.statSync(trimmed);
    return st.isFile();
  } catch {
    return false;
  }
}

function isValidImageSignature(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return false;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return true; // PNG
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true; // JPEG
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return true; // WEBP
  if (buf[0] === 0x00 && buf[1] === 0x00 && buf[2] === 0x01 && buf[3] === 0x00) return true; // ICO
  if (buf.toString('ascii', 4, 8) === 'ftyp') return true; // AVIF
  return false;
}

// Stable AppUserModelID so Windows Taskbar pinning, notifications & Jump Lists bind cleanly to AXON.exe
if (process.platform === 'win32') {
  app.setAppUserModelId('app.axon.launcher');
}

// Chromium low-memory & native Windows occlusion switches:
// lets Chromium pause painting whenever a fullscreen/borderless game covers AXON & caps V8 heap cleanly!
app.commandLine.appendSwitch('enable-features', 'CalculateNativeWinOcclusion');
app.commandLine.appendSwitch('js-flags', '--max-old-space-size=256');

// Register custom protocol for full-resolution local custom artworks (zero localStorage bloat!)
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'koma-art',
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
  },
]);

let mainWindow = null;
let tray = null;
let xinputMonitor = null;
let sonyHidMonitor = null;
let playtimeTracker = null;
let wrappedStore = null;
let komaUpdater = null;
const displayManager = new DisplayManager();
const audioManager = new AudioManager();

function getWrappedStore() {
  if (!wrappedStore) {
    wrappedStore = new WrappedStore(app.getPath('userData'));
  }
  return wrappedStore;
}
let isQuitting = false;
let keepInTray = true;
let xboxGuideGlobal = true;
let hideOnGameLaunch = false;
let reopenAfterGameExit = false;
let consoleDisplayId = 'auto';
let launchGamesOnConsoleDisplay = true;
let consoleAudioDeviceId = 'auto';
let isGameRunning = false;
let currentXInputMode = 'ACTIVE';
let lastLowPowerSent = null;
let autoEcoHideTimer = null;
let lastGamepadStatus = { connected: false, battery: 0 };
let lastGuideTriggerAt = 0;

function sendXInputMode(mode) {
  if (mode === currentXInputMode) return;
  currentXInputMode = mode;
  xinputMonitor?.setMode(mode);
  sonyHidMonitor?.setMode(mode);
}

function updatePowerState() {
  const hasWin = Boolean(mainWindow && !mainWindow.isDestroyed());
  const winVisible = hasWin && mainWindow.isVisible() && !mainWindow.isMinimized();
  const winFocused = winVisible && mainWindow.isFocused();

  // Adaptive XInput daemon cadence: ACTIVE (28ms) | BG (160ms) | GAMING (320ms, zero Bluetooth scans)
  const targetXInput =
    isGameRunning && !winFocused
      ? 'GAMING'
      : !winFocused
        ? 'BG'
        : 'ACTIVE';
  sendXInputMode(targetXInput);

  // Stop 15s IPC broadcasts to hidden renderer while still tracking 100% accurately on disk
  playtimeTracker?.setUiVisible(winVisible);

  const lowPower = !winVisible || (isGameRunning && !winFocused);
  if (hasWin) {
    try {
      mainWindow.webContents.setBackgroundThrottling(true);
      // Drop renderer frame rate to 1 fps while hidden/minimized to release GPU cycles cleanly
      if (typeof mainWindow.webContents.setFrameRate === 'function') {
        mainWindow.webContents.setFrameRate(winVisible ? 60 : 1);
      }
    } catch {
      // ignore on unsupported Electron builds
    }

    const stateKey = `${lowPower ? 1 : 0}:${isGameRunning ? 1 : 0}`;
    if (stateKey !== lastLowPowerSent) {
      lastLowPowerSent = stateKey;
      try {
        mainWindow.webContents.send('koma:power-mode', {
          lowPower,
          inGame: isGameRunning,
        });
      } catch {
        // ignore
      }
    }
  }

  if (lowPower) {
    playtimeTracker?.trimWatcherMemory();
  }
}

function scheduleHideForGameLaunch() {
  if (!hideOnGameLaunch) return;
  if (autoEcoHideTimer) clearTimeout(autoEcoHideTimer);
  autoEcoHideTimer = setTimeout(() => {
    autoEcoHideTimer = null;
    if (!hideOnGameLaunch || !mainWindow || mainWindow.isDestroyed() || isQuitting) return;
    if (!mainWindow.isVisible() || mainWindow.isMinimized()) return;
    if (keepInTray) {
      mainWindow.hide();
    } else {
      mainWindow.minimize();
    }
    updatePowerState();
  }, 1500);
}

function getArtworksDir() {
  const dir = path.join(app.getPath('userData'), 'artworks');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function getCacheFilePath() {
  return path.join(app.getPath('userData'), 'library-cache.json');
}

function createAppIcon() {
  const icoPath = path.join(__dirname, '..', 'build', 'icon.ico');
  const pngPath = path.join(__dirname, '..', 'build', 'icon.png');
  if (fs.existsSync(icoPath)) {
    const img = nativeImage.createFromPath(icoPath);
    if (!img.isEmpty()) return img;
  }
  if (fs.existsSync(pngPath)) {
    const img = nativeImage.createFromPath(pngPath);
    if (!img.isEmpty()) return img;
  }
  return undefined;
}

function createTrayIcon() {
  const trayPngPath = path.join(__dirname, '..', 'build', 'tray-icon.png');
  const iconPngPath = path.join(__dirname, '..', 'build', 'icon.png');
  const chosen = fs.existsSync(trayPngPath) ? trayPngPath : fs.existsSync(iconPngPath) ? iconPngPath : null;
  if (chosen) {
    const img = nativeImage.createFromPath(chosen);
    if (!img.isEmpty()) return img.resize({ width: 16, height: 16 });
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#0B0C10"/><path d="M16 6L25 26H20.8L16 14.5L11.2 26H7L16 6Z" fill="#9474FD"/></svg>`;
  const dataUrl = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
  return nativeImage.createFromDataURL(dataUrl).resize({ width: 16, height: 16 });
}

function getWindowsShortcutPaths() {
  const desktopDir = app.getPath('desktop');
  const startMenuPrograms = path.join(
    app.getPath('appData'),
    'Microsoft',
    'Windows',
    'Start Menu',
    'Programs'
  );
  const taskbarPinnedDir = path.join(
    app.getPath('appData'),
    'Microsoft',
    'Internet Explorer',
    'Quick Launch',
    'User Pinned',
    'TaskBar'
  );
  return {
    desktopLnk: path.join(desktopDir, 'AXON.lnk'),
    startMenuLnk: path.join(startMenuPrograms, 'AXON.lnk'),
    taskbarDir: taskbarPinnedDir,
  };
}

function getShortcutStatus() {
  if (process.platform !== 'win32') {
    return { desktopExists: false, startMenuExists: false, taskbarPinned: false };
  }
  const { desktopLnk, startMenuLnk, taskbarDir } = getWindowsShortcutPaths();
  let taskbarPinned = false;
  try {
    if (fs.existsSync(taskbarDir)) {
      const entries = fs.readdirSync(taskbarDir);
      taskbarPinned = entries.some((f) => /^axon.*\.lnk$/i.test(f));
    }
  } catch {
    taskbarPinned = false;
  }
  return {
    desktopExists: fs.existsSync(desktopLnk),
    startMenuExists: fs.existsSync(startMenuLnk),
    taskbarPinned,
  };
}

function createNativeAxonShortcut(targetLnkPath) {
  const targetExe = process.execPath;
  const iconPath = app.isPackaged ? targetExe : path.join(__dirname, '..', 'build', 'icon.ico');
  const dir = path.dirname(targetLnkPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const ok = shell.writeShortcutLink(targetLnkPath, fs.existsSync(targetLnkPath) ? 'replace' : 'create', {
    target: targetExe,
    cwd: path.dirname(targetExe),
    description: 'AXON',
    icon: iconPath,
    iconIndex: 0,
    appUserModelId: 'app.axon.launcher',
  });
  return { ok, path: targetLnkPath };
}

function setupTray() {
  if (tray) return;
  try {
    tray = new Tray(createTrayIcon());
    tray.setToolTip('AXON');
    const menu = Menu.buildFromTemplate([
      {
        label: 'Ouvrir AXON',
        click: () => {
          showAndFocusWindow(false);
        },
      },
      {
        label: 'Ouvrir en Mode Fullscreen TV',
        click: () => {
          showAndFocusWindow(true);
        },
      },
      { type: 'separator' },
      {
        label: 'Quitter AXON',
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]);
    tray.setContextMenu(menu);
    tray.on('double-click', () => showAndFocusWindow(false));
  } catch {
    // ignore tray init error on unsupported environments
  }
}

function showAndFocusWindow(enterTvMode) {
  if (!mainWindow) {
    createWindow();
  }
  if (!mainWindow) return;

  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.setAlwaysOnTop(true, 'screen-saver');
  mainWindow.focus();
  setTimeout(() => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setAlwaysOnTop(false);
    }
  }, 350);

  if (enterTvMode) {
    displayManager.enterConsoleDisplay(mainWindow, screen, consoleDisplayId);
    audioManager.activateConsoleAudioDevice(consoleAudioDeviceId);
    mainWindow.webContents.send('koma:xbox-guide', { forceTv: true });
  }
}

function handleGlobalGuideButton() {
  const now = Date.now();
  if (now - lastGuideTriggerAt < 450) return; // Debounce Xbox + Sony HID dual-mapping (e.g. DS4Windows / Steam Input)
  lastGuideTriggerAt = now;

  if (!mainWindow || mainWindow.isDestroyed()) return;
  const isVisibleFocused = mainWindow.isVisible() && mainWindow.isFocused();
  if (isVisibleFocused) {
    if (displayManager.isInConsoleMode) {
      // Already in Console Mode -> toggle the 10-foot Guide / Power overlay!
      mainWindow.webContents.send('koma:xbox-guide', { forceTv: true, toggleGuideMenu: true });
      return;
    }
    // Inside AXON Desktop Mode -> open Console Mode on the configured display
    displayManager.enterConsoleDisplay(mainWindow, screen, consoleDisplayId);
    audioManager.activateConsoleAudioDevice(consoleAudioDeviceId);
    mainWindow.webContents.send('koma:xbox-guide', { forceTv: true });
  } else if (xboxGuideGlobal) {
    showAndFocusWindow(true);
  }
}

function startXInputWatcher() {
  if (process.platform !== 'win32') return;
  if (!xinputMonitor) {
    try {
      xinputMonitor = new NativeXInputMonitor({
        onGuide: handleGlobalGuideButton,
        onAction: (action) => {
          if (
            mainWindow &&
            !mainWindow.isDestroyed() &&
            mainWindow.isVisible() &&
            mainWindow.isFocused()
          ) {
            mainWindow.webContents.send('koma:gamepad-action', action);
          }
        },
        onStatus: (st) => {
          lastGamepadStatus = st;
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('koma:gamepad-status', lastGamepadStatus);
          }
        },
      });
      currentXInputMode = 'ACTIVE';
      xinputMonitor.start();
    } catch {
      xinputMonitor = null;
    }
  }
  if (!sonyHidMonitor) {
    try {
      sonyHidMonitor = new NativeSonyHidMonitor({
        onGuide: handleGlobalGuideButton,
        onStatus: (st) => {
          // Only update UI status from Sony HID if XInput isn't already reporting a connected controller
          if (st.connected || !lastGamepadStatus.connected) {
            lastGamepadStatus = { connected: Boolean(st.connected), battery: st.battery ?? 100 };
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.webContents.send('koma:gamepad-status', lastGamepadStatus);
            }
          }
        },
      });
      sonyHidMonitor.start();
    } catch {
      sonyHidMonitor = null;
    }
  }
}

function stopXInputWatcher() {
  if (xinputMonitor) {
    try {
      xinputMonitor.stop();
    } catch {
      // ignore
    }
    xinputMonitor = null;
  }
  if (sonyHidMonitor) {
    try {
      sonyHidMonitor.stop();
    } catch {
      // ignore
    }
    sonyHidMonitor = null;
  }
}

function startPlaytimeTracker() {
  if (playtimeTracker) return;
  playtimeTracker = new PlaytimeTracker({
    userDataDir: app.getPath('userData'),
    scriptSourcePath: path.join(__dirname, 'processWatcher.ps1'),
    wrappedStore: getWrappedStore(),
    onStateChange: (state) => {
      const confirmedRunning = Array.isArray(state?.sessions)
        ? state.sessions.some((s) => s.confirmed)
        : Boolean(state?.confirmed);
      if (confirmedRunning !== isGameRunning) {
        const wasRunning = isGameRunning;
        isGameRunning = confirmedRunning;
        updatePowerState();
        if (wasRunning && !confirmedRunning) {
          if (displayManager.hasSwitchedPrimary() && !displayManager.isInConsoleMode) {
            displayManager.restoreOriginalPrimaryDisplay();
          }
          if (
            reopenAfterGameExit &&
            mainWindow &&
            !mainWindow.isDestroyed() &&
            (!mainWindow.isVisible() || mainWindow.isMinimized())
          ) {
            showAndFocusWindow(false);
          }
        }
      }
      if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible() && !mainWindow.isMinimized()) {
        mainWindow.webContents.send('koma:playtime-update', state);
      }
    },
    onSessionRecorded: (record) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('koma:session-recorded', record);
      }
    },
    onTrayHint: (text) => {
      try {
        tray?.setToolTip(text);
      } catch {
        // ignore
      }
    },
  });
  playtimeTracker.start();
}

function stopPlaytimeTracker() {
  if (!playtimeTracker) return;
  playtimeTracker.stop();
  playtimeTracker = null;
}

async function hydrateNativeExeIcons(games) {
  await Promise.all(
    games.map(async (game) => {
      if (game.iconUrl || !game.executablePath || !fs.existsSync(game.executablePath)) return;
      try {
        const icon = await app.getFileIcon(game.executablePath, { size: 'normal' });
        if (icon && !icon.isEmpty()) {
          game.iconUrl = icon.toDataURL();
        }
      } catch {
        // fallback cleanly to cover/initials
      }
    })
  );
}

function createWindow() {
  mainWindow = new BrowserWindow({
    title: 'AXON',
    icon: createAppIcon(),
    width: 1480,
    height: 920,
    minWidth: 1080,
    minHeight: 680,
    frame: false,
    backgroundColor: '#07080B',
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      additionalArguments: [`--axon-version=${app.getVersion()}`],
      contextIsolation: true,
      nodeIntegration: false,
      nodeIntegrationInWorker: false,
      nodeIntegrationInSubFrames: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      navigateOnDragDrop: false,
      webviewTag: false,
      backgroundThrottling: true,
    },
  });

  const startMinimizedArg = process.argv.includes('--minimized');
  mainWindow.once('ready-to-show', () => {
    if (!startMinimizedArg) {
      mainWindow?.show();
    }
    if (lastGamepadStatus.connected) {
      mainWindow?.webContents.send('koma:gamepad-status', lastGamepadStatus);
    }
    updatePowerState();
  });

  mainWindow.on('show', () => {
    if (autoEcoHideTimer) {
      clearTimeout(autoEcoHideTimer);
      autoEcoHideTimer = null;
    }
    updatePowerState();
  });
  mainWindow.on('hide', () => updatePowerState());
  mainWindow.on('minimize', () => updatePowerState());
  mainWindow.on('restore', () => updatePowerState());
  mainWindow.on('focus', () => updatePowerState());
  mainWindow.on('blur', () => updatePowerState());

  mainWindow.on('close', (e) => {
    if (!isQuitting && keepInTray) {
      e.preventDefault();
      mainWindow?.hide();
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    const safeUrl = parseSafeWebUrl(url, false);
    if (safeUrl) {
      shell.openExternal(safeUrl);
    }
    return { action: 'deny' };
  });

  // Security lockdown: prevent mainWindow from ever navigating or redirecting to untrusted remote origins
  const isAllowedAppNav = (url) => {
    if (url.startsWith('file://')) return true;
    if (!app.isPackaged && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(url)) return true;
    return false;
  };
  mainWindow.webContents.on('will-navigate', (e, url) => {
    if (!isAllowedAppNav(url)) {
      e.preventDefault();
      const safeUrl = parseSafeWebUrl(url, false);
      if (safeUrl) shell.openExternal(safeUrl);
    }
  });
  mainWindow.webContents.on('will-redirect', (e, url) => {
    if (!isAllowedAppNav(url)) {
      e.preventDefault();
    }
  });
  mainWindow.webContents.on('will-attach-webview', (e) => {
    e.preventDefault();
  });

  const distIndex = path.join(__dirname, '..', 'dist', 'index.html');
  if (app.isPackaged || (!process.env.KOMA_DEV_URL && fs.existsSync(distIndex))) {
    mainWindow.loadFile(distIndex);
  } else {
    mainWindow.loadURL(process.env.KOMA_DEV_URL || 'http://localhost:5173');
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// Single-instance lock so launching KOMA again focuses the existing window
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showAndFocusWindow(false);
  });
}

// Native Windows Frameless Controls + Built-in Standalone PC Scanner IPC (origin-verified via secureHandle)
secureHandle('koma:window-minimize', () => {
  mainWindow?.minimize();
});

secureHandle('koma:window-toggle-maximize', () => {
  if (!mainWindow) return false;
  if (mainWindow.isMaximized()) {
    mainWindow.unmaximize();
    return false;
  }
  mainWindow.maximize();
  return true;
});

secureHandle('koma:window-close', () => {
  if (keepInTray) {
    mainWindow?.hide();
  } else {
    isQuitting = true;
    mainWindow?.close();
  }
});

secureHandle('koma:app-quit', () => {
  displayManager.restoreOriginalPrimaryDisplay();
  audioManager.restoreOriginalAudioDevice();
  isQuitting = true;
  app.quit();
  return true;
});

secureHandle('koma:system-shutdown', () => {
  if (process.platform !== 'win32') return false;
  displayManager.restoreOriginalPrimaryDisplay();
  audioManager.restoreOriginalAudioDevice();
  try {
    const child = spawn('shutdown.exe', ['/s', '/t', '0'], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    child.unref();
    return true;
  } catch {
    return false;
  }
});

secureHandle('koma:window-set-fullscreen', (_event, enabled) => {
  if (!mainWindow) return;
  if (enabled) {
    displayManager.enterConsoleDisplay(mainWindow, screen, consoleDisplayId);
    audioManager.activateConsoleAudioDevice(consoleAudioDeviceId);
  } else {
    displayManager.exitConsoleDisplay(mainWindow);
    audioManager.restoreOriginalAudioDevice();
  }
});

secureHandle('koma:get-displays', () => {
  return displayManager.getAvailableDisplays(screen);
});

secureHandle('koma:get-audio-devices', () => {
  return audioManager.getAvailableAudioDevices();
});

secureHandle('koma:set-background-prefs', (_event, prefs) => {
  if (typeof prefs?.keepInTray === 'boolean') keepInTray = prefs.keepInTray;
  if (typeof prefs?.xboxGuideGlobal === 'boolean') xboxGuideGlobal = prefs.xboxGuideGlobal;
  if (typeof prefs?.hideOnGameLaunch === 'boolean') {
    hideOnGameLaunch = prefs.hideOnGameLaunch;
  }
  if (typeof prefs?.reopenAfterGameExit === 'boolean') {
    reopenAfterGameExit = prefs.reopenAfterGameExit;
  }
  if (typeof prefs?.consoleDisplayId === 'string') {
    consoleDisplayId = prefs.consoleDisplayId || 'auto';
  }
  if (typeof prefs?.launchGamesOnConsoleDisplay === 'boolean') {
    launchGamesOnConsoleDisplay = prefs.launchGamesOnConsoleDisplay;
    if (!launchGamesOnConsoleDisplay) {
      displayManager.restoreOriginalPrimaryDisplay();
    }
  }
  if (typeof prefs?.consoleAudioDeviceId === 'string') {
    consoleAudioDeviceId = prefs.consoleAudioDeviceId || 'auto';
    if (displayManager.isInConsoleMode) {
      if (consoleAudioDeviceId === 'auto') {
        audioManager.restoreOriginalAudioDevice();
      } else {
        audioManager.activateConsoleAudioDevice(consoleAudioDeviceId);
      }
    }
  }
  updatePowerState();
  return true;
});

secureHandle('koma:get-login-item-status', () => {
  if (process.platform !== 'win32') {
    return { openAtLogin: false, packaged: app.isPackaged };
  }
  try {
    const st = app.getLoginItemSettings({ path: process.execPath });
    return {
      openAtLogin: Boolean(st.openAtLogin),
      packaged: app.isPackaged,
    };
  } catch {
    return { openAtLogin: false, packaged: app.isPackaged };
  }
});

secureHandle('koma:set-login-item', (_event, payload) => {
  if (process.platform !== 'win32') {
    return { ok: false, openAtLogin: false };
  }
  try {
    const openAtLogin = Boolean(payload?.openAtLogin);
    const startMinimized = Boolean(payload?.startMinimized);
    app.setLoginItemSettings({
      openAtLogin,
      path: process.execPath,
      args: startMinimized ? ['--minimized'] : [],
    });
    const st = app.getLoginItemSettings({ path: process.execPath });
    return { ok: true, openAtLogin: Boolean(st.openAtLogin) };
  } catch (err) {
    return {
      ok: false,
      openAtLogin: false,
      error: err instanceof Error ? err.message : 'Erreur démarrage Windows',
    };
  }
});

secureHandle('koma:get-gamepad-status', () => lastGamepadStatus);

secureHandle('koma:tracker-sync-games', (_event, games) => {
  playtimeTracker?.syncGames(games || []);
  return true;
});

secureHandle('koma:tracker-notify-launch', (_event, payload) => {
  if (payload?.gameId) {
    playtimeTracker?.notifyLaunch(payload.gameId, payload.title);
  }
  return playtimeTracker?.getState() || null;
});

secureHandle('koma:tracker-stop', (_event, gameId) => {
  if (typeof gameId !== 'string' || !gameId || !playtimeTracker) return null;
  const closeRequested = playtimeTracker.closeAndStop(gameId);
  return { ...playtimeTracker.getState(), closeRequested };
});

secureHandle('koma:tracker-get-state', () => {
  return playtimeTracker?.getState() || null;
});

secureHandle('koma:tracker-get-db', () => {
  return playtimeTracker?.getDb() || { version: 1, games: {} };
});

secureHandle('koma:tracker-set-enabled', (_event, enabled) => {
  playtimeTracker?.setEnabled(Boolean(enabled));
  return true;
});

secureHandle('koma:shortcuts-status', () => {
  return getShortcutStatus();
});

secureHandle('koma:shortcuts-create-desktop', () => {
  if (process.platform !== 'win32') {
    return { ok: false, error: 'Disponible uniquement sous Windows.' };
  }
  try {
    const { desktopLnk, startMenuLnk } = getWindowsShortcutPaths();
    const res = createNativeAxonShortcut(desktopLnk);
    // Also ensure Start Menu entry exists so Windows Search & Taskbar pinning recognize AXON cleanly
    try {
      createNativeAxonShortcut(startMenuLnk);
    } catch {
      // non-fatal
    }
    return { ok: res.ok, path: desktopLnk, status: getShortcutStatus() };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Erreur création raccourci' };
  }
});

secureHandle('koma:shortcuts-pin-taskbar', () => {
  if (process.platform !== 'win32') {
    return { ok: false, error: 'Disponible uniquement sous Windows.' };
  }
  try {
    const { startMenuLnk } = getWindowsShortcutPaths();
    // Ensure a valid Start Menu .lnk with AXON's AppUserModelID exists
    createNativeAxonShortcut(startMenuLnk);
    const st = getShortcutStatus();
    if (st.taskbarPinned) {
      return {
        ok: true,
        alreadyPinned: true,
        status: st,
        message: 'AXON est déjà épinglé à la barre des tâches.',
      };
    }
    // Windows 10/11 blocks silent programmatic taskbar pinning for security;
    // highlight AXON on the taskbar AND open Start Menu shortcut selected so user can pin in 1 right-click!
    try {
      mainWindow?.flashFrame(true);
    } catch {
      // ignore
    }
    shell.showItemInFolder(startMenuLnk);
    return {
      ok: true,
      alreadyPinned: false,
      status: st,
      message:
        'Clic droit sur l’icône AXON dans la barre des tâches (ou sur le raccourci sélectionné) → « Épingler à la barre des tâches ».',
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Erreur épinglage' };
  }
});

secureHandle('koma:load-cache', () => {
  try {
    const file = getCacheFilePath();
    if (!fs.existsSync(file)) return null;
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
});

secureHandle('koma:save-cache', (_event, payload) => {
  try {
    fs.writeFileSync(getCacheFilePath(), JSON.stringify(payload), 'utf8');
    return true;
  } catch {
    return false;
  }
});

// Unified Single-File User Data Store (%APPDATA%/koma-launcher/koma-data.json) + Portable Export/Import
secureHandle('koma:data-load', () => {
  return loadUserData(app.getPath('userData'));
});

secureHandle('koma:data-save', (_event, payload) => {
  try {
    return saveUserData(app.getPath('userData'), payload);
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Erreur sauvegarde' };
  }
});

secureHandle('koma:data-stats', () => {
  return getStorageStats(app.getPath('userData'));
});

secureHandle('koma:data-open-dir', async () => {
  const dir = app.getPath('userData');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const err = await shell.openPath(dir);
  return !err;
});

secureHandle('koma:data-export', async (_event, payload) => {
  try {
    const today = new Date().toISOString().slice(0, 10);
    const defaultPath = path.join(app.getPath('documents'), `axon-backup-${today}.axon.json`);
    const res = await dialog.showSaveDialog(mainWindow || undefined, {
      title: 'Exporter toutes mes données AXON',
      defaultPath,
      filters: [
        { name: 'Sauvegarde AXON (.axon.json)', extensions: ['axon.json', 'koma.json', 'json'] },
        { name: 'Tous les fichiers', extensions: ['*'] },
      ],
    });
    if (res.canceled || !res.filePath) {
      return { ok: false, canceled: true };
    }

    const backup = buildPortableBackup(app.getPath('userData'), payload?.liveData, {
      includeApiKeys: payload?.includeApiKeys !== false,
      includeArtworks: payload?.includeArtworks !== false,
    });
    const jsonStr = JSON.stringify(backup, null, 2);
    fs.writeFileSync(res.filePath, jsonStr, 'utf8');

    return {
      ok: true,
      filePath: res.filePath,
      sizeBytes: Buffer.byteLength(jsonStr, 'utf8'),
      artworksCount: Object.keys(backup.embeddedArtworks || {}).length,
      gamesCount: Object.keys(backup.data?.gamesMeta || {}).length,
      manualCount: (backup.data?.manualGames || []).length,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Erreur export sauvegarde' };
  }
});

secureHandle('koma:data-import', async () => {
  try {
    const res = await dialog.showOpenDialog(mainWindow || undefined, {
      title: 'Importer une sauvegarde AXON',
      properties: ['openFile'],
      filters: [
        { name: 'Sauvegarde AXON (.axon.json, .koma.json, .json)', extensions: ['json'] },
        { name: 'Tous les fichiers', extensions: ['*'] },
      ],
    });
    if (res.canceled || !res.filePaths?.[0]) {
      return { ok: false, canceled: true };
    }

    const stat = fs.statSync(res.filePaths[0]);
    if (stat.size > 60 * 1024 * 1024) {
      return { ok: false, error: 'Fichier de sauvegarde trop volumineux (max 60 Mo).' };
    }
    const raw = fs.readFileSync(res.filePaths[0], 'utf8');
    const parsed = JSON.parse(raw);
    const restored = restorePortableBackup(app.getPath('userData'), parsed);
    getWrappedStore().reload();
    return restored;
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Erreur import sauvegarde' };
  }
});

secureHandle('koma:scan-games', async () => {
  const summary = await scanInstalledPcGames();
  await hydrateNativeExeIcons(summary.games);
  return summary;
});

function parseLaunchArgs(raw) {
  if (!raw || typeof raw !== 'string') return [];
  const args = [];
  const regex = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let m;
  while ((m = regex.exec(raw)) !== null) {
    args.push(m[1] ?? m[2] ?? m[3]);
  }
  return args;
}

async function launchExecutableFile(exePath, rawArgs) {
  if (!isSafeLocalExecutablePath(exePath)) {
    return { ok: false, message: `Exécutable local invalide ou introuvable : ${exePath || 'non défini'}` };
  }
  const ext = path.extname(exePath).toLowerCase();
  const args = parseLaunchArgs(rawArgs);

  // Shortcuts (.lnk, .url) and scripts (.bat, .cmd) MUST use native Windows ShellExecute (shell.openPath)
  if (ext === '.lnk' || ext === '.url' || ext === '.bat' || ext === '.cmd') {
    const err = await shell.openPath(exePath);
    return err
      ? { ok: false, message: `Impossible d’ouvrir ${path.basename(exePath)} (${err})` }
      : { ok: true, message: `Lancement de ${path.basename(exePath)}` };
  }

  // Direct .exe launch: fast detached spawn without ELECTRON_RUN_AS_NODE, with automatic UAC shell.openPath fallback
  const cleanEnv = { ...process.env };
  delete cleanEnv.ELECTRON_RUN_AS_NODE;

  const spawnResult = await new Promise((resolve) => {
    let settled = false;
    try {
      const child = spawn(exePath, args, {
        cwd: path.dirname(exePath),
        detached: true,
        stdio: 'ignore',
        windowsHide: false,
        env: cleanEnv,
      });

      child.once('error', (err) => {
        if (settled) return;
        settled = true;
        resolve({ ok: false, code: err?.code || 'SPAWN_ERR', error: err?.message });
      });

      // Give OS 80ms to catch immediate EACCES/ENOEXEC/ENOENT before unreffing cleanly
      setTimeout(() => {
        if (settled) return;
        settled = true;
        try {
          child.unref();
        } catch {
          // ignore
        }
        resolve({ ok: true });
      }, 80);
    } catch (err) {
      if (!settled) {
        settled = true;
        resolve({ ok: false, code: err?.code || 'THROW', error: err?.message });
      }
    }
  });

  if (spawnResult.ok) {
    return { ok: true, message: `Lancement de ${path.basename(exePath)}` };
  }

  // Fallback to Windows ShellExecuteW (handles UAC admin-elevated games & special manifests seamlessly!)
  const openErr = await shell.openPath(exePath);
  if (!openErr) {
    return { ok: true, message: `Lancement de ${path.basename(exePath)}` };
  }
  return {
    ok: false,
    message: `Échec du lancement (${spawnResult.error || openErr})`,
  };
}

async function launchGameFastNative(payload) {
  try {
    // 0. Steam install protocol (instant ShellExecuteExW — no slow cmd.exe wrapper!)
    if (
      payload.action === 'install' &&
      payload.platform === 'steam' &&
      payload.steamAppId &&
      /^\d+$/.test(payload.steamAppId)
    ) {
      await shell.openExternal(`steam://install/${payload.steamAppId}`);
      return { ok: true, message: `Ouverture de Steam pour installer (${payload.steamAppId})` };
    }

    // 1. User-chosen custom executable ALWAYS takes top priority!
    if (payload.customExecutablePath) {
      return launchExecutableFile(payload.customExecutablePath, payload.launchArgs);
    }

    // 2. Steam native protocol via ShellExecuteExW (< 5ms, no cmd.exe!)
    if (payload.platform === 'steam' && payload.steamAppId && /^\d+$/.test(payload.steamAppId)) {
      const uri = payload.launchArgs
        ? `steam://run/${payload.steamAppId}//${encodeURIComponent(payload.launchArgs)}/`
        : `steam://rungameid/${payload.steamAppId}`;
      await shell.openExternal(uri);
      return { ok: true, message: `Lancement via Steam (${payload.steamAppId})` };
    }

    // 3. Epic Games native protocol via ShellExecuteExW (zero cmd.exe '&' escaping bugs!)
    if (
      payload.platform === 'epic' &&
      payload.epicAppName &&
      /^[a-zA-Z0-9._-]+$/.test(payload.epicAppName)
    ) {
      await shell.openExternal(
        `com.epicgames.launcher://apps/${payload.epicAppName}?action=launch&silent=true`
      );
      return { ok: true, message: `Lancement via Epic (${payload.epicAppName})` };
    }

    // 4. Riot Games: Vanguard blocks launching LeagueClient.exe directly (requires dynamic session tokens
    // + vanguard_spawn from RiotClientServices.exe), and Riot Client v144+ enforces server-side
    // `keystone.client.feature_flags.autoLaunch.disabled = true` (ignoring deprecated --allow-direct-launch).
    // Use the exact official Riot Client launch invocation so Riot Client opens directly on the game page.
    if (payload.platform === 'riot') {
      const rawRiotProduct =
        payload.riotProduct ||
        (/teamfight/i.test(payload.title || '')
          ? 'teamfighttactics'
          : /valorant/i.test(payload.title || '')
            ? 'valorant'
            : 'league_of_legends');
      const riotProduct = ALLOWED_RIOT_PRODUCTS.has(rawRiotProduct)
        ? rawRiotProduct
        : 'league_of_legends';

      let riotExe = payload.riotClientExe;
      if (!riotExe || !fs.existsSync(riotExe)) {
        const installsJson = 'C:\\ProgramData\\Riot Games\\RiotClientInstalls.json';
        if (fs.existsSync(installsJson)) {
          try {
            const parsed = JSON.parse(fs.readFileSync(installsJson, 'utf8'));
            const candidate = parsed.rc_live || parsed.rc_default;
            if (candidate && fs.existsSync(path.normalize(candidate))) {
              riotExe = path.normalize(candidate);
            }
          } catch {
            // ignore
          }
        }
      }

      if (riotExe && fs.existsSync(riotExe)) {
        const cleanEnv = { ...process.env };
        delete cleanEnv.ELECTRON_RUN_AS_NODE;
        const args = [
          `--launch-product=${riotProduct}`,
          '--launch-patchline=live',
          ...parseLaunchArgs(payload.launchArgs),
        ];
        spawn(riotExe, args, {
          cwd: path.dirname(riotExe),
          detached: true,
          stdio: 'ignore',
          env: cleanEnv,
        }).unref();
        return {
          ok: true,
          message: `Ouverture de ${payload.title || riotProduct} dans Riot Client`,
        };
      }

      const startMenuDir = 'C:\\ProgramData\\Microsoft\\Windows\\Start Menu\\Programs\\Riot Games';
      const fallbackLnk = payload.title ? path.join(startMenuDir, `${payload.title}.lnk`) : '';
      if (fallbackLnk && fs.existsSync(fallbackLnk)) {
        const err = await shell.openPath(fallbackLnk);
        if (!err) {
          return { ok: true, message: `Ouverture de ${payload.title} dans Riot Client` };
        }
      }
    }

    // 5. Direct scanned or manual executable (.exe / .lnk / .bat / .url)
    if (payload.executablePath) {
      return launchExecutableFile(payload.executablePath, payload.launchArgs);
    }

    return {
      ok: false,
      message: 'Aucun exécutable valide — choisis un .exe dans Propriétés → Lancement.',
    };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : 'Échec du lancement' };
  }
}

secureHandle('koma:launch-game', async (_event, payload) => {
  if (payload?.action !== 'install') {
    const switched = displayManager.preparePrimaryForConsoleGameLaunch(
      screen,
      consoleDisplayId,
      launchGamesOnConsoleDisplay
    );
    if (switched) {
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  const res = await launchGameFastNative(payload || {});
  if (res?.ok && payload?.action !== 'install') {
    scheduleHideForGameLaunch();
  }
  return res;
});

secureHandle('koma:steam-achievements', async (_event, appId, opts) => {
  const res = await fetchSteamAchievementsForApp(appId, opts || {});
  try {
    if (res && res.personalSynced && res.totalCount > 0 && res.unlockedCount >= res.totalCount) {
      let latestSec = 0;
      for (const it of res.items || []) {
        if (it?.unlocked && it.unlockTimestamp && it.unlockTimestamp > latestSec) {
          latestSec = it.unlockTimestamp;
        }
      }
      const ws = getWrappedStore();
      const gameId = `steam-${appId}`;
      const catalogTitle = ws.db?.gamesCatalog?.[gameId]?.title || opts?.title || gameId;
      ws.recordPerfect100Game({
        gameId,
        title: catalogTitle,
        steamAppId: String(appId),
        totalAchievements: res.totalCount,
        completedAtMs: latestSec > 0 ? latestSec * 1000 : Date.now(),
      });
    }
  } catch {
    // ignore wrapped 100% logging errors
  }
  return res;
});

secureHandle('koma:wrapped-overview', () => {
  return getWrappedStore().getOverviewStats();
});

secureHandle('koma:wrapped-report', (_event, year) => {
  return getWrappedStore().computeWrappedReport(year);
});

secureHandle('koma:wrapped-activity', (_event, period, year) => {
  if (['week', 'month', 'year', 'alltime'].includes(period)) return getWrappedStore().getStats(period, year);
  return getWrappedStore().getRecentActivitySummary();
});

secureHandle('koma:updater-get-state', () => {
  return komaUpdater ? komaUpdater.getState() : null;
});

secureHandle('koma:updater-check', () => {
  return komaUpdater ? komaUpdater.checkForUpdates(false) : null;
});

secureHandle('koma:updater-download', () => {
  return komaUpdater ? komaUpdater.downloadUpdate() : { ok: false };
});

secureHandle('koma:updater-install', () => {
  return komaUpdater ? komaUpdater.quitAndInstall() : false;
});

secureHandle('koma:sync-steam', (_event, opts) => syncSteamAccount(opts || {}));

secureHandle('koma:backloggd', (_event, title) => fetchBackloggdForTitle(title));
secureHandle('koma:hltb', (_event, payload) => fetchHltbForGame(payload || {}));
secureHandle('koma:search-global-games', (_event, query) => searchGlobalGames(query));
secureHandle('koma:global-game-cover', (_event, slug) => fetchBackloggdCoverBySlug(slug));

async function downloadRemoteArtworkToLocal(remoteUrl, gameId, slot) {
  const safeRemote = parseSafeWebUrl(remoteUrl, true);
  if (!safeRemote) {
    return '';
  }
  try {
    const res = await fetch(safeRemote, {
      headers: { 'User-Agent': 'AXON-Launcher/1.0' },
      redirect: 'follow',
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) return safeRemote;
    const lenHeader = Number(res.headers.get('content-length') || 0);
    if (lenHeader > 15 * 1024 * 1024) return safeRemote;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 256 || buf.length > 15 * 1024 * 1024 || !isValidImageSignature(buf)) {
      return safeRemote;
    }

    const ct = (res.headers.get('content-type') || '').toLowerCase();
    let ext = '.jpg';
    if (ct.includes('png') || /\.png(\?|$)/i.test(safeRemote)) ext = '.png';
    else if (ct.includes('webp') || /\.webp(\?|$)/i.test(safeRemote)) ext = '.webp';
    else if (ct.includes('icon') || /\.ico(\?|$)/i.test(safeRemote)) ext = '.ico';

    const safeId = String(gameId || 'game').replace(/[^a-z0-9_-]/gi, '_');
    const safeSlot = String(slot || 'art').replace(/[^a-z0-9_-]/gi, '_');
    const fileName = `${safeId}-${safeSlot}-${Date.now()}${ext}`;
    fs.writeFileSync(path.join(getArtworksDir(), fileName), buf);
    return `koma-art://local/${fileName}`;
  } catch {
    return safeRemote;
  }
}

secureHandle('koma:auto-fetch-artworks', async (_event, payload) => {
  const res = await autoFetchGameArtworks(payload || {});
  if (!res.ok || payload?.downloadLocal === false) {
    return res;
  }
  const gameId = payload?.gameId || 'game';
  const [coverUrl, heroUrl, iconUrl, logoUrl] = await Promise.all([
    res.coverUrl ? downloadRemoteArtworkToLocal(res.coverUrl, gameId, 'cover') : Promise.resolve(''),
    res.heroUrl ? downloadRemoteArtworkToLocal(res.heroUrl, gameId, 'hero') : Promise.resolve(''),
    res.iconUrl ? downloadRemoteArtworkToLocal(res.iconUrl, gameId, 'icon') : Promise.resolve(''),
    res.logoUrl ? downloadRemoteArtworkToLocal(res.logoUrl, gameId, 'logo') : Promise.resolve(''),
  ]);
  return {
    ...res,
    coverUrl,
    heroUrl,
    iconUrl,
    logoUrl,
  };
});

secureHandle('koma:download-artwork-url', async (_event, payload) => {
  const url = await downloadRemoteArtworkToLocal(
    payload?.url,
    payload?.gameId || 'game',
    payload?.slot || 'art'
  );
  return { ok: Boolean(url), url };
});

let featuresCache = { fetchedAt: 0, items: [], repoSlug: 'Matteostbl/Axon' };

function getFeedbackRepoSlug() {
  try {
    const pkgPath = path.join(__dirname, '..', 'package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    const pub = Array.isArray(pkg?.build?.publish) ? pkg.build.publish[0] : pkg?.build?.publish;
    if (pub?.owner && pub?.repo) return `${pub.owner}/${pub.repo}`;
  } catch {
    // fallback
  }
  return 'Matteostbl/Axon';
}

secureHandle('koma:get-diagnostics', () => {
  return {
    appVersion: app.getVersion(),
    electronVersion: process.versions.electron,
    platform: process.platform,
    arch: process.arch,
    osRelease: os.release(),
    repoSlug: getFeedbackRepoSlug(),
  };
});

secureHandle('koma:feedback-list-features', async (_event, opts) => {
  const force = Boolean(opts?.force);
  const repoSlug = getFeedbackRepoSlug();
  const now = Date.now();
  if (!force && featuresCache.repoSlug === repoSlug && now - featuresCache.fetchedAt < 5 * 60 * 1000 && featuresCache.items.length > 0) {
    return { ok: true, repoSlug, items: featuresCache.items, cached: true };
  }
  try {
    const url = `https://api.github.com/repos/${repoSlug}/issues?state=open&labels=enhancement&per_page=40`;
    const resp = await net.fetch(url, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': `AXON/${app.getVersion()}`,
      },
    });
    if (!resp.ok) {
      return {
        ok: false,
        repoSlug,
        items: featuresCache.items,
        error: `GitHub API (${resp.status})`,
      };
    }
    const raw = await resp.json();
    const items = (Array.isArray(raw) ? raw : [])
      .filter((it) => it && !it.pull_request)
      .map((it) => {
        const labels = Array.isArray(it.labels)
          ? it.labels.map((l) => (typeof l === 'string' ? l : String(l?.name || ''))).filter(Boolean)
          : [];
        const lowerLabels = labels.map((l) => l.toLowerCase());
        const status = lowerLabels.includes('in-progress') || lowerLabels.includes('in progress')
          ? 'in-progress'
          : lowerLabels.includes('planned')
            ? 'planned'
            : 'open';
        const votes =
          (typeof it.reactions?.['+1'] === 'number' ? it.reactions['+1'] : 0) +
          (typeof it.reactions?.heart === 'number' ? it.reactions.heart : 0);
        const bodyClean = String(it.body || '')
          .replace(/<!--[\s\S]*?-->/g, '')
          .replace(/^#+\s*/gm, '')
          .replace(/\r/g, '')
          .trim()
          .slice(0, 320);
        return {
          id: Number(it.id) || 0,
          number: Number(it.number) || 0,
          title: String(it.title || '').slice(0, 160),
          body: bodyClean,
          url: typeof it.html_url === 'string' ? it.html_url : `https://github.com/${repoSlug}/issues`,
          author: String(it.user?.login || 'community'),
          votes,
          comments: Number(it.comments) || 0,
          status,
          labels,
          createdAt: String(it.created_at || ''),
        };
      });
    featuresCache = { fetchedAt: now, items, repoSlug };
    return { ok: true, repoSlug, items, cached: false };
  } catch (err) {
    return {
      ok: false,
      repoSlug,
      items: featuresCache.items,
      error: err instanceof Error ? err.message : 'Erreur réseau GitHub',
    };
  }
});

secureHandle('koma:open-external', async (_event, url) => {
  const safeUrl = parseSafeWebUrl(url, false);
  if (safeUrl) {
    await shell.openExternal(safeUrl);
    return true;
  }
  return false;
});

secureHandle('koma:open-folder', async (_event, folderPath) => {
  if (typeof folderPath === 'string' && /^[A-Za-z]:\\/.test(folderPath) && !folderPath.startsWith('\\\\')) {
    try {
      if (fs.statSync(folderPath).isDirectory()) {
        const err = await shell.openPath(folderPath);
        return !err;
      }
    } catch {
      return false;
    }
  }
  return false;
});

secureHandle('koma:pick-executable', async (_event, opts) => {
  try {
    const defaultPath =
      opts?.defaultPath && typeof opts.defaultPath === 'string' && fs.existsSync(opts.defaultPath)
        ? opts.defaultPath
        : undefined;
    const res = await dialog.showOpenDialog(mainWindow || undefined, {
      title: 'Sélectionner l’exécutable du jeu',
      defaultPath,
      properties: ['openFile'],
      filters: [
        { name: 'Exécutables & Raccourcis', extensions: ['exe', 'lnk', 'bat', 'cmd', 'url'] },
        { name: 'Tous les fichiers', extensions: ['*'] },
      ],
    });
    if (res.canceled || !res.filePaths?.[0]) {
      return { ok: false, canceled: true };
    }
    const exePath = res.filePaths[0];
    let iconUrl = '';
    try {
      const icon = await app.getFileIcon(exePath, { size: 'normal' });
      if (icon && !icon.isEmpty()) iconUrl = icon.toDataURL();
    } catch {
      // ignore
    }
    const baseName = path.basename(exePath, path.extname(exePath));
    const folderName = path.basename(path.dirname(exePath));
    const suggestedTitle =
      baseName.length <= 4 || /^(game|launcher|start|play|client|shipping)/i.test(baseName)
        ? folderName
        : baseName.replace(/[_-]+/g, ' ');
    return { ok: true, path: exePath, suggestedTitle, iconUrl };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Erreur sélection fichier' };
  }
});

secureHandle('koma:pick-artwork', async (_event, payload) => {
  try {
    const res = await dialog.showOpenDialog(mainWindow || undefined, {
      title: 'Choisir une image pour AXON',
      properties: ['openFile'],
      filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'avif', 'ico'] }],
    });
    if (res.canceled || !res.filePaths?.[0]) {
      return { ok: false, canceled: true };
    }
    const srcPath = res.filePaths[0];
    const ext = path.extname(srcPath).toLowerCase() || '.png';
    if (!['.png', '.jpg', '.jpeg', '.webp', '.avif', '.ico'].includes(ext)) {
      return { ok: false, error: 'Format image non supporté.' };
    }
    const safeId = String(payload?.gameId || 'game').replace(/[^a-z0-9_-]/gi, '_');
    const safeSlot = String(payload?.slot || 'hero').replace(/[^a-z0-9_-]/gi, '_');
    const fileName = `${safeId}-${safeSlot}-${Date.now()}${ext}`;
    const destPath = path.join(getArtworksDir(), fileName);
    fs.copyFileSync(srcPath, destPath);
    return { ok: true, url: `koma-art://local/${fileName}` };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Erreur import image' };
  }
});

function migrateLegacyUserDataDir() {
  try {
    const currentDir = app.getPath('userData');
    const legacyDir = path.join(app.getPath('appData'), 'koma-launcher');
    if (path.resolve(currentDir).toLowerCase() === path.resolve(legacyDir).toLowerCase()) return;
    if (!fs.existsSync(legacyDir)) return;
    const markerFile = path.join(currentDir, 'axon-data.json');
    if (fs.existsSync(markerFile)) return;

    fs.mkdirSync(currentDir, { recursive: true });
    const filePairs = [
      ['koma-data.json', 'axon-data.json'],
      ['wrapped-history.json', 'wrapped-history.json'],
      ['playtime-db.json', 'playtime-db.json'],
      ['library-cache.json', 'library-cache.json'],
    ];
    for (const [srcName, dstName] of filePairs) {
      const src = path.join(legacyDir, srcName);
      const dst = path.join(currentDir, dstName);
      if (fs.existsSync(src) && !fs.existsSync(dst)) {
        fs.copyFileSync(src, dst);
      }
    }
    const legacyArtDir = path.join(legacyDir, 'artworks');
    const currentArtDir = path.join(currentDir, 'artworks');
    if (fs.existsSync(legacyArtDir)) {
      fs.mkdirSync(currentArtDir, { recursive: true });
      for (const entry of fs.readdirSync(legacyArtDir)) {
        const src = path.join(legacyArtDir, entry);
        const dst = path.join(currentArtDir, entry);
        try {
          if (fs.statSync(src).isFile() && !fs.existsSync(dst)) {
            fs.copyFileSync(src, dst);
          }
        } catch {
          // ignore individual file errors
        }
      }
    }
  } catch {
    // non-fatal migration guard
  }
}

app.whenReady().then(() => {
  migrateLegacyUserDataDir();
  if (process.platform === 'win32' && app.isPackaged &&
      fs.existsSync(path.join(path.dirname(process.execPath), 'Uninstall AXON.exe'))) {
    require('./shortcutRepair.cjs').repairShortcuts({
      shell, fs, paths: getWindowsShortcutPaths(), exe: process.execPath,
    });
  }
  // Security lockdown: deny all browser device/hardware permission prompts globally
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => {
    callback(false);
  });
  session.defaultSession.setPermissionCheckHandler(() => false);

  // Enforce strict Content-Security-Policy on packaged app frames
  if (app.isPackaged) {
    session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
      if (details.url.startsWith('file://')) {
        callback({
          responseHeaders: {
            ...details.responseHeaders,
            'Content-Security-Policy': [
              "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' koma-art: https: data: blob:; connect-src 'self' https:; object-src 'none'; base-uri 'none'; frame-ancestors 'none';",
            ],
          },
        });
        return;
      }
      callback({ responseHeaders: details.responseHeaders });
    });
  }

  const steamCover = require('./coverCache.cjs').createCoverCache(
    path.join(app.getPath('userData'), 'steam-covers'),
    (url, options) => net.fetch(url, options),
    () => ['C:/Games/Steam', 'C:/Program Files (x86)/Steam', 'C:/Program Files/Steam', 'D:/Steam', 'E:/Steam'].filter(root=>fs.existsSync(root))
  );
  protocol.handle('koma-art', (request) => {
    try {
      const parsed = new URL(request.url);
      if (parsed.hostname === 'steam') return steamCover(parsed.searchParams.get('src'));
      const fileName = path.basename(decodeURIComponent(parsed.pathname));
      const artworksDir = path.resolve(getArtworksDir());
      const fullPath = path.resolve(artworksDir, fileName);
      // Strict path-traversal protection
      if (!fullPath.startsWith(artworksDir + path.sep) || !fs.existsSync(fullPath)) {
        return new Response('Not found', { status: 404 });
      }
      return net.fetch(pathToFileURL(fullPath).toString());
    } catch {
      return new Response('Invalid URL', { status: 400 });
    }
  });

  setupTray();
  startXInputWatcher();
  startPlaytimeTracker();
  komaUpdater = new KomaAutoUpdater({
    app,
    onStatusChange: (state) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('koma:updater-status', state);
      }
    },
    onBeforeInstall: () => {
      isQuitting = true;
      displayManager.restoreOriginalPrimaryDisplay();
      audioManager.restoreOriginalAudioDevice();
      stopPlaytimeTracker();
      stopXInputWatcher();
    },
  });
  createWindow();
  // Respect user's autoCheckUpdates preference stored in local user data
  let shouldAutoCheckUpdates = true;
  try {
    const savedDoc = loadUserData(app.getPath('userData'));
    if (savedDoc?.profile && savedDoc.profile.autoCheckUpdates === false) {
      shouldAutoCheckUpdates = false;
    }
    if (savedDoc?.profile && typeof savedDoc.profile.reopenAfterGameExit === 'boolean') {
      reopenAfterGameExit = savedDoc.profile.reopenAfterGameExit;
    }
    if (savedDoc?.profile && typeof savedDoc.profile.consoleDisplayId === 'string') {
      consoleDisplayId = savedDoc.profile.consoleDisplayId || 'auto';
    }
    if (savedDoc?.profile && typeof savedDoc.profile.launchGamesOnConsoleDisplay === 'boolean') {
      launchGamesOnConsoleDisplay = savedDoc.profile.launchGamesOnConsoleDisplay;
    }
    if (savedDoc?.profile && typeof savedDoc.profile.consoleAudioDeviceId === 'string') {
      consoleAudioDeviceId = savedDoc.profile.consoleAudioDeviceId || 'auto';
    }
  } catch {
    // default true
  }
  if (shouldAutoCheckUpdates) {
    komaUpdater.scheduleStartupCheck(12_000);
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => {
  isQuitting = true;
  displayManager.restoreOriginalPrimaryDisplay();
  audioManager.restoreOriginalAudioDevice();
  komaUpdater?.dispose();
  stopPlaytimeTracker();
  stopXInputWatcher();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && !keepInTray) {
    displayManager.restoreOriginalPrimaryDisplay();
    audioManager.restoreOriginalAudioDevice();
    stopPlaytimeTracker();
    stopXInputWatcher();
    app.quit();
  }
});
