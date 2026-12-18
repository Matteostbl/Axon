const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('komaWindow', {
  isNativeApp: true,
  appVersion: process.argv.findLast(arg => arg.startsWith('--axon-version='))?.slice('--axon-version='.length),
  minimize: () => ipcRenderer.invoke('koma:window-minimize'),
  toggleMaximize: () => ipcRenderer.invoke('koma:window-toggle-maximize'),
  close: () => ipcRenderer.invoke('koma:window-close'),
  quitApp: () => ipcRenderer.invoke('koma:app-quit'),
  shutdownPc: () => ipcRenderer.invoke('koma:system-shutdown'),
  setFullscreen: (enabled) => ipcRenderer.invoke('koma:window-set-fullscreen', enabled),
  getDisplays: () => ipcRenderer.invoke('koma:get-displays'),
  getAudioDevices: () => ipcRenderer.invoke('koma:get-audio-devices'),
  setBackgroundPrefs: (prefs) => ipcRenderer.invoke('koma:set-background-prefs', prefs),
  getLoginItemStatus: () => ipcRenderer.invoke('koma:get-login-item-status'),
  setLoginItem: (payload) => ipcRenderer.invoke('koma:set-login-item', payload),
  getShortcutStatus: () => ipcRenderer.invoke('koma:shortcuts-status'),
  createDesktopShortcut: () => ipcRenderer.invoke('koma:shortcuts-create-desktop'),
  pinToTaskbar: () => ipcRenderer.invoke('koma:shortcuts-pin-taskbar'),
  getGamepadStatus: () => ipcRenderer.invoke('koma:get-gamepad-status'),
  loadLibraryCache: () => ipcRenderer.invoke('koma:load-cache'),
  saveLibraryCache: (payload) => ipcRenderer.invoke('koma:save-cache', payload),
  dataLoad: () => ipcRenderer.invoke('koma:data-load'),
  dataSave: (payload) => ipcRenderer.invoke('koma:data-save', payload),
  dataStats: () => ipcRenderer.invoke('koma:data-stats'),
  dataOpenDir: () => ipcRenderer.invoke('koma:data-open-dir'),
  dataExport: (payload) => ipcRenderer.invoke('koma:data-export', payload),
  dataImport: () => ipcRenderer.invoke('koma:data-import'),
  wrappedOverview: () => ipcRenderer.invoke('koma:wrapped-overview'),
  wrappedReport: (year) => ipcRenderer.invoke('koma:wrapped-report', year),
  wrappedActivity: (period, year) => ipcRenderer.invoke('koma:wrapped-activity', period, year),
  updaterGetState: () => ipcRenderer.invoke('koma:updater-get-state'),
  updaterCheck: () => ipcRenderer.invoke('koma:updater-check'),
  updaterDownload: () => ipcRenderer.invoke('koma:updater-download'),
  updaterInstall: () => ipcRenderer.invoke('koma:updater-install'),
  onUpdaterStatus: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on('koma:updater-status', handler);
    return () => ipcRenderer.removeListener('koma:updater-status', handler);
  },
  scanGames: () => ipcRenderer.invoke('koma:scan-games'),
  launchGame: (payload) => ipcRenderer.invoke('koma:launch-game', payload),
  getSteamAchievements: (appId, opts) =>
    ipcRenderer.invoke('koma:steam-achievements', appId, opts),
  syncSteam: (opts) => ipcRenderer.invoke('koma:sync-steam', opts),
  getBackloggd: (title) => ipcRenderer.invoke('koma:backloggd', title),
  getHltb: (payload) => ipcRenderer.invoke('koma:hltb', payload),
  searchGlobalGames: (query) => ipcRenderer.invoke('koma:search-global-games', query),
  getGlobalGameCover: (slug) => ipcRenderer.invoke('koma:global-game-cover', slug),
  openExternal: (url) => ipcRenderer.invoke('koma:open-external', url),
  getDiagnostics: () => ipcRenderer.invoke('koma:get-diagnostics'),
  listFeatureRequests: (opts) => ipcRenderer.invoke('koma:feedback-list-features', opts),
  openFolder: (folderPath) => ipcRenderer.invoke('koma:open-folder', folderPath),
  pickExecutable: (opts) => ipcRenderer.invoke('koma:pick-executable', opts),
  pickArtwork: (payload) => ipcRenderer.invoke('koma:pick-artwork', payload),
  autoFetchArtworks: (payload) => ipcRenderer.invoke('koma:auto-fetch-artworks', payload),
  downloadArtworkUrl: (payload) => ipcRenderer.invoke('koma:download-artwork-url', payload),
  trackerSyncGames: (games) => ipcRenderer.invoke('koma:tracker-sync-games', games),
  trackerNotifyLaunch: (payload) => ipcRenderer.invoke('koma:tracker-notify-launch', payload),
  trackerStop: (gameId) => ipcRenderer.invoke('koma:tracker-stop', gameId),
  trackerGetState: () => ipcRenderer.invoke('koma:tracker-get-state'),
  trackerGetDb: () => ipcRenderer.invoke('koma:tracker-get-db'),
  trackerSetEnabled: (enabled) => ipcRenderer.invoke('koma:tracker-set-enabled', enabled),
  onPlaytimeUpdate: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on('koma:playtime-update', handler);
    return () => ipcRenderer.removeListener('koma:playtime-update', handler);
  },
  onSessionRecorded: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on('koma:session-recorded', handler);
    return () => ipcRenderer.removeListener('koma:session-recorded', handler);
  },
  onXboxGuide: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on('koma:xbox-guide', handler);
    return () => ipcRenderer.removeListener('koma:xbox-guide', handler);
  },
  onGamepadAction: (cb) => {
    const handler = (_e, action) => cb(action);
    ipcRenderer.on('koma:gamepad-action', handler);
    return () => ipcRenderer.removeListener('koma:gamepad-action', handler);
  },
  onGamepadStatus: (cb) => {
    const handler = (_e, status) => cb(status);
    ipcRenderer.on('koma:gamepad-status', handler);
    return () => ipcRenderer.removeListener('koma:gamepad-status', handler);
  },
  onPowerMode: (cb) => {
    const handler = (_e, state) => cb(state);
    ipcRenderer.on('koma:power-mode', handler);
    return () => ipcRenderer.removeListener('koma:power-mode', handler);
  },
});
