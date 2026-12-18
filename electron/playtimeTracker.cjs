const { visiblePids, processImage, closeGame } = require('./gameWindow.cjs');
const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');

// A client can acknowledge an explicit launch, but is never a match or a stop target.
const LEAGUE_CLIENTS = new Set([
  'riotclientservices.exe',
  'riotclientux.exe',
  'leagueclient.exe',
  'leagueclientux.exe',
]);
const LEAGUE_TITLE = /\bleague of legends\b/i;

// Noise / helper executables that live inside game or launcher folders but are NOT the game itself
const IGNORED_SUBPROCESS_EXES = new Set([
  ...LEAGUE_CLIENTS,
  'crashpad_handler.exe',
  'crashreporter.exe',
  'unitycrashhandler64.exe',
  'unitycrashhandler32.exe',
  'ue4prereqsetup_x64.exe',
  'ueprereqsetup_x64.exe',
  'dxsetup.exe',
  'vc_redist.x64.exe',
  'vc_redist.x86.exe',
  'vcredist_x64.exe',
  'vcredist_x86.exe',
  'unins000.exe',
  'unins001.exe',
  'uninstall.exe',
  'uninst.exe',
  'setup.exe',
  'installer.exe',
  'relinker.exe',
  'steam.exe',
  'steamwebhelper.exe',
  'steamservice.exe',
  'gameoverlayui.exe',
  'epicgameslauncher.exe',
  'epicwebhelper.exe',
  'riotclientuxrender.exe',
  'riotclientcrashhandler.exe',
  'riotcrashhandler.exe',
  // Lobby clients can stay open between matches. Only the game counts.
  'leagueclientuxrender.exe',
  'tftclient.exe',
  'leaguecrashhandler.exe',
  'leaguecrashhandler64.exe',
  'vgtray.exe',
  'vgc.exe',
  'socialclubhelper.exe',
  'rockstarservice.exe',
  'rockstarerrorhandler.exe',
  'easyanticheat.exe',
  'easyanticheat_eos.exe',
  'beservice.exe',
  'eaanticheat.gameservice.exe',
  'eaanticheat.gameservicelauncher.exe',
  'eabackgroundservice.exe',
  'eadesktop.exe',
  'ealocalhostsvc.exe',
  'upc.exe',
  'uplaywebcore.exe',
  'galaxyclient.exe',
  'galaxyclientservice.exe',
  'cefsharp.browsersubprocess.exe',
  'webhelper.exe',
  'koma.exe',
  'axon.exe',
  'powershell.exe',
  'cmd.exe',
  'conhost.exe',
  'explorer.exe',
]);

// Bare exe names that are too generic to match WITHOUT matching installPath
const GENERIC_BARE_EXES = new Set([
  'launcher.exe',
  'play.exe',
  'start.exe',
  'game.exe',
  'client.exe',
  'bootstrap.exe',
  'bootstrapper.exe',
  'updater.exe',
  'patcher.exe',
  'javaw.exe',
  'java.exe',
]);

// Known process aliases for popular non-Steam & multi-launcher titles
const TFT_EXE = 'tftclient-win64-shipping.exe';
const KNOWN_TITLE_ALIASES = [
  {
    match: LEAGUE_TITLE,
    exes: ['league of legends.exe'],
  },
  { match: /\bteamfight tactics\b/i, exes: [TFT_EXE, 'league of legends.exe'], preferOnlyWhenLaunched: true },
  { match: /star wars.*galactic racer/i, exes: ['swgr-win64-shipping.exe'] },
  { match: /\bvalorant\b/i, exes: ['valorant-win64-shipping.exe', 'valorant.exe'] },
  { match: /\bgrand theft auto v\b|\bgta v\b|\bgta 5\b/i, exes: ['gta5_enhanced.exe', 'gta5.exe', 'playgtav.exe'] },
  { match: /\bgrand theft auto vi\b|\bgta vi\b|\bgta 6\b/i, exes: ['gta6.exe', 'gtavi.exe'] },
  { match: /\bred dead redemption 2\b|\brdr2\b/i, exes: ['rdr2.exe'] },
  { match: /\boverwatch\b/i, exes: ['overwatch.exe'] },
  { match: /\bea sports fc.*27\b/i, exes: ['fc27.exe', 'fc27_trial.exe', 'fc27_showcase.exe'] },
  { match: /\bea sports fc.*26\b/i, exes: ['fc26.exe'] },
  { match: /\bea sports fc.*25\b/i, exes: ['fc25.exe'] },
  { match: /\bresident evil requiem\b/i, exes: ['re9.exe', 'requiem.exe'] },
  { match: /\bcyberpunk 2077\b/i, exes: ['cyberpunk2077.exe'] },
  { match: /\belden ring\b/i, exes: ['eldenring.exe'] },
  { match: /\bfortnite\b/i, exes: ['fortniteclient-win64-shipping.exe'] },
  { match: /\bapex legends\b/i, exes: ['r5apex.exe', 'r5apex_dx12.exe'] },
  { match: /\bcounter-strike 2\b|\bcs2\b/i, exes: ['cs2.exe'] },
  { match: /\bworld of warcraft\b/i, exes: ['wow.exe', 'wowclassic.exe'] },
  { match: /\bdiablo iv\b/i, exes: ['diablo iv.exe'] },
  { match: /\bgenshin impact\b/i, exes: ['genshinimpact.exe'] },
  { match: /\bhonkai.*star rail\b/i, exes: ['starrail.exe'] },
  { match: /\bzenless zone zero\b/i, exes: ['zenlesszonezero.exe'] },
  { match: /\bwuthering waves\b/i, exes: ['client-win64-shipping.exe'] },
];

const AUXILIARY = /launcher|crash|helper|browser|reporter|overlay|unins|updater|installer|anticheat|redist|setup|bootstrap|prereq|cleanup|touchup|cefsubprocess/i;

function matchesGamePath(game, proc) {
  const file = proc.pathLower;
  if (!file || AUXILIARY.test(proc.nameLower)) return false;
  if (game.exePath === file) return true;
  // A shortcut can live in a shared folder. Only infer another game binary
  // inside a dedicated game folder, never from a sibling app in Downloads.
  const dir = game.installDir;
  if (!dir || !file.startsWith(dir) || !path.win32.isAbsolute(dir) ||
      dir === path.win32.parse(dir).root ||
      /^(games|jeux|desktop|downloads|documents|common|steamapps|program files( \(x86\))?|windows|system32|users)$/i.test(path.win32.basename(dir))) return false;
  if (game.platform === 'riot' || game.platform === 'emulator') return false;
  if (game.manual && !/-shipping\.exe$/i.test(proc.nameLower) && !file.slice(dir.length).includes('\\')) return false;
  return !GENERIC_BARE_EXES.has(proc.nameLower) || proc.nameLower === 'game.exe';
}

const LAUNCH_GRACE_MS = 65_000;
const EXIT_MISSES = 2;
const AUTO_FLUSH_INTERVAL_MS = 60_000;
const MIN_AUTO_SESSION_SEC = 20;

function normalizeDir(p) {
  if (!p || typeof p !== 'string') return '';
  let norm = path.normalize(p).toLowerCase();
  if (!norm.endsWith('\\')) norm += '\\';
  return norm;
}

function formatDateLabel(ms) {
  const d = new Date(ms);
  const now = new Date();
  if (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  ) {
    return 'Aujourd’hui';
  }
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yy = String(d.getFullYear()).slice(-2);
  return `${dd}.${mm}.${yy}`;
}

function formatTimeHHMM(ms) {
  const d = new Date(ms);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function formatElapsedShort(sec) {
  const mins = Math.floor(sec / 60);
  if (mins < 60) return `${Math.max(1, mins)} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

class PlaytimeTracker {
  constructor({
    userDataDir,
    scriptSourcePath,
    wrappedStore,
    onStateChange,
    onSessionRecorded,
    onTrayHint,
  }) {
    this.userDataDir = userDataDir;
    this.scriptSourcePath = scriptSourcePath;
    this.wrappedStore = wrappedStore || null;
    this.dbPath = path.join(userDataDir, 'playtime-db.json');
    this.onStateChange = onStateChange || (() => {});
    this.onSessionRecorded = onSessionRecorded || (() => {});
    this.onTrayHint = onTrayHint || (() => {});

    this.enabled = true;
    this.running = false;
    this.pollTimer = null;
    this.tickTimer = null;
    this.uiVisible = true;
    this.currentPollMs = 6000;
    this.games = [];
    this.db = this.loadDb();
    this.backfilledWrapped = false;

    // Active multi-game concurrent tracking state (supports 2+ games running simultaneously!)
    this.pendingLaunches = new Map(); // gameId -> { gameId, title, startedAt }
    this.stoppedProcesses = new Set();
    this.activeSessions = new Map(); // gameId -> { gameId, title, platform, steamAppId, processName, startedAt, lastSeenAt, lastFlushedAt, flushedSeconds, sessionId }
  }

  loadDb() {
    try {
      if (fs.existsSync(this.dbPath)) {
        const parsed = JSON.parse(fs.readFileSync(this.dbPath, 'utf8'));
        if (parsed && typeof parsed === 'object' && parsed.games) {
          return parsed;
        }
      }
    } catch {
      // ignore corrupted db
    }
    return { version: 1, games: {} };
  }

  saveDb() {
    try {
      if (!fs.existsSync(this.userDataDir)) {
        fs.mkdirSync(this.userDataDir, { recursive: true });
      }
      fs.writeFileSync(this.dbPath, JSON.stringify(this.db, null, 2), 'utf8');
    } catch {
      // ignore disk write errors
    }
  }

  getDb() {
    return this.db;
  }

  setEnabled(val) {
    this.enabled = Boolean(val);
    if (!this.enabled) {
      for (const gameId of Array.from(this.activeSessions.keys())) {
        this.finalizeSession(gameId, true);
      }
      this.pendingLaunches.clear();
      this.emitState();
    }
  }

  syncGames(rawGames) {
    if (!Array.isArray(rawGames)) return;
    this.games = rawGames
      .filter((g) => g && g.id && g.installed !== false)
      .map((g) => {
        const exeName = g.executablePath ? path.basename(g.executablePath).toLowerCase() : '';
        const customProc = g.customProcessName
          ? String(g.customProcessName).trim().toLowerCase()
          : '';
        const normalizedCustom =
          customProc && !customProc.endsWith('.exe') ? `${customProc}.exe` : customProc;
        const installDir = normalizeDir(
          g.installPath || (g.executablePath ? path.dirname(g.executablePath) : '')
        );

        const aliases = [];
        let preferOnlyWhenLaunched = false;
        for (const rule of KNOWN_TITLE_ALIASES) {
          if (rule.match.test(g.title || '')) {
            for (const ex of rule.exes) aliases.push(ex);
            if (rule.preferOnlyWhenLaunched) preferOnlyWhenLaunched = true;
          }
        }

        return {
          id: g.id,
          title: g.title || g.id,
          platform: g.platform || 'local',
          steamAppId: g.steamAppId || undefined,
          manual: g.source === 'manual',
          installDir,
          exeName,
          exePath: g.executablePath ? path.normalize(g.executablePath).toLowerCase() : '',
          customProc: normalizedCustom,
          aliases,
          preferOnlyWhenLaunched,
        };
      });

    // Idempotently backfill existing real sessions into wrapped-history.json once games metadata is synced
    if (this.wrappedStore && !this.backfilledWrapped && rawGames.length > 0) {
      this.backfilledWrapped = true;
      const lookup = {};
      for (const g of rawGames) {
        if (g && g.id) {
          lookup[g.id] = {
            title: g.title || g.id,
            platform: g.platform || 'local',
            steamAppId: g.steamAppId || undefined,
          };
        }
      }
      try {
        this.wrappedStore.backfillFromPlaytimeDb(this.db, lookup);
      } catch {
        // ignore backfill error
      }
    }
  }

  setUiVisible(visible) {
    const wasVisible = this.uiVisible;
    this.uiVisible = Boolean(visible);
    // Replay even an empty snapshot when the last game ended in the tray.
    if (this.uiVisible && !wasVisible) {
      this.emitState();
    }
  }

  getTargetPollMs() {
    return this.activeSessions.size || this.pendingLaunches.size ? 2500 : 6000;
  }

  updateWatcherCadence() {
    this.currentPollMs = this.getTargetPollMs();
  }

  trimWatcherMemory() {
    // No persistent PowerShell child process anymore — 0 MB background daemon RAM!
  }

  notifyLaunch(gameId, title) {
    if (!this.enabled || !gameId) return;
    // Multi-game concurrent support: DO NOT stop other running games when launching a new one!
    if (this.activeSessions.has(gameId)) {
      this.emitState();
      return;
    }
    const found = this.games.find((g) => g.id === gameId);
    const pending = {
      gameId,
      title: title || found?.title || gameId,
      startedAt: Date.now(),
    };
    this.pendingLaunches.set(gameId, pending);
    if (LEAGUE_TITLE.test(pending.title)) {
      // Recover even if Windows process enumeration keeps failing.
      setTimeout(() => {
        if (this.pendingLaunches.get(gameId) !== pending) return;
        this.pendingLaunches.delete(gameId);
        this.updateWatcherCadence();
        this.emitState();
      }, 20_000).unref();
    }
    this.updateWatcherCadence();
    this.emitState();
  }

  closeAndStop(gameId) {
    const session = this.activeSessions.get(gameId);
    if (!session) {
      if (this.pendingLaunches.has(gameId)) this.stopTracking(gameId);
      return false;
    }
    const game = this.games.find(g => g.id === gameId);
    const requested = closeGame(game, session);
    this.stoppedProcesses.add(session.processName.toLowerCase() + ':' + session.pid);
    this.stopTracking(gameId);
    return requested;
  }

  stopTracking(gameId) {
    if (gameId) {
      if (this.activeSessions.has(gameId)) {
        this.finalizeSession(gameId, true);
      } else if (this.pendingLaunches.has(gameId)) {
        this.pendingLaunches.delete(gameId);
        this.emitState();
      }
      return;
    }
    // No specific gameId: stop all active & pending sessions
    let changed = false;
    for (const id of Array.from(this.activeSessions.keys())) {
      this.finalizeSession(id, true);
      changed = true;
    }
    if (this.pendingLaunches.size > 0) {
      this.pendingLaunches.clear();
      changed = true;
    }
    if (changed) this.emitState();
  }

  getState() {
    const now = Date.now();
    const sessions = [];

    for (const s of this.activeSessions.values()) {
      sessions.push({
        gameId: s.gameId,
        title: s.title,
        processName: s.processName,
        startedAt: s.startedAt,
        elapsedSeconds: Math.max(0, Math.floor((now - s.startedAt) / 1000)),
        confirmed: true,
        pendingLaunch: false,
      });
    }

    for (const p of this.pendingLaunches.values()) {
      if (this.activeSessions.has(p.gameId)) continue;
      sessions.push({
        gameId: p.gameId,
        title: p.title,
        processName: '',
        startedAt: p.startedAt,
        elapsedSeconds: Math.max(0, Math.floor((now - p.startedAt) / 1000)),
        confirmed: false,
        pendingLaunch: true,
      });
    }

    const primary = sessions[0] || null;
    return {
      enabled: this.enabled,
      sessions,
      activeGameId: primary?.gameId || null,
      activeGameTitle: primary?.title || null,
      processName: primary?.processName || '',
      startedAt: primary?.startedAt || null,
      elapsedSeconds: primary?.elapsedSeconds || 0,
      confirmed: Boolean(primary?.confirmed),
      pendingLaunch: Boolean(primary?.pendingLaunch),
    };
  }

  emitState() {
    const state = this.getState();
    this.onStateChange(state);
    const confirmed = state.sessions.filter((s) => s.confirmed);
    const pending = state.sessions.filter((s) => s.pendingLaunch);

    if (confirmed.length > 1) {
      const names = confirmed.map((s) => s.title).join(', ');
      this.onTrayHint(`AXON · ${confirmed.length} jeux en cours : ${names}`);
    } else if (confirmed.length === 1) {
      const s = confirmed[0];
      this.onTrayHint(`AXON · En jeu : ${s.title} (${formatElapsedShort(s.elapsedSeconds)})`);
    } else if (pending.length > 0) {
      this.onTrayHint(`AXON · Lancement : ${pending[0].title}…`);
    } else {
      this.onTrayHint('AXON');
    }
  }

  matchAllGamesFromProcesses(processes) {
    if (!this.games.length || !processes.length) return [];

    // Prioritize currently active or pending-launch games first so shared launchers (LoL/TFT)
    // bind to the game the user actually launched!
    const orderedGames = [
      ...this.games.filter((g) => this.activeSessions.has(g.id) || this.pendingLaunches.has(g.id)),
      ...this.games.filter((g) => !this.activeSessions.has(g.id) && !this.pendingLaunches.has(g.id)),
    ];

    const matches = [];
    const claimedProcIndices = new Set();

    const claimFirst = (predicate) => {
      for (let i = 0; i < processes.length; i++) {
        if (claimedProcIndices.has(i)) continue;
        if (predicate(processes[i])) {
          claimedProcIndices.add(i);
          return processes[i];
        }
      }
      return null;
    };

    for (const game of orderedGames) {
      const isPreferred = this.activeSessions.has(game.id) || this.pendingLaunches.has(game.id);

      // 1. Custom process name override (highest precision)
      if (game.customProc) {
        const hit = claimFirst((p) => p.nameLower === game.customProc);
        if (hit) {
          matches.push({ game, processName: hit.name });
          continue;
        }
      }

      // Standalone TFT has its own game binary. Older builds share LoL only after an explicit launch.
      if (game.aliases.includes(TFT_EXE) && processes.some(p => p.nameLower === TFT_EXE)) {
        const tft = claimFirst(p => p.nameLower === TFT_EXE);
        if (tft) {
          matches.push({ game, processName: tft.name });
        }
        continue;
      }

      // 2. Full path inside game.installDir (catches launchers spawning child game binaries!)
      if (game.installDir || game.exePath) {
        if (!game.preferOnlyWhenLaunched || isPreferred) {
          const hit = claimFirst(p => matchesGamePath(game, p) &&
            (p.pathLower === game.exePath || !this.games.some(other =>
              other !== game && (other.exePath === p.pathLower ||
                (other.installDir.length > game.installDir.length && p.pathLower.startsWith(other.installDir))))));
          if (hit) {
            matches.push({ game, processName: hit.name });
            continue;
          }
        }
      }

      // 3. Exact executable filename match (works even when anti-cheat blocks full-path query!)
      if (
        game.exeName &&
        !IGNORED_SUBPROCESS_EXES.has(game.exeName) &&
        !GENERIC_BARE_EXES.has(game.exeName)
      ) {
        if (!game.preferOnlyWhenLaunched || isPreferred) {
          const hit = claimFirst((p) => p.nameLower === game.exeName &&
            (!p.pathLower || !game.exePath || p.pathLower === game.exePath));
          if (hit) {
            matches.push({ game, processName: hit.name });
            continue;
          }
        }
      }

      // 4. Known platform/title aliases (Riot, Rockstar, EA FC, etc.)
      if (game.aliases.length > 0 && (!game.preferOnlyWhenLaunched || isPreferred)) {
        const hit = claimFirst((p) => game.aliases.includes(p.nameLower));
        if (hit) {
          matches.push({ game, processName: hit.name });
          continue;
        }
      }
    }

    return matches;
  }

  flushSessionDelta(gameId, finalize) {
    const s = this.activeSessions.get(gameId);
    if (!s) return null;
    const now = Date.now();
    const totalSeconds = Math.max(0, Math.floor((now - s.startedAt) / 1000));
    const deltaSeconds = Math.max(0, totalSeconds - s.flushedSeconds);

    if (deltaSeconds <= 0 && !finalize) return null;

    if (!this.db.games[s.gameId]) {
      this.db.games[s.gameId] = {
        trackedSeconds: 0,
        lastPlayedTimestamp: Math.floor(now / 1000),
        sessions: [],
      };
    }

    const rec = this.db.games[s.gameId];
    const prevFlushedSeconds = s.flushedSeconds || 0;
    rec.trackedSeconds = (rec.trackedSeconds || 0) + deltaSeconds;
    rec.lastPlayedTimestamp = Math.floor(now / 1000);
    s.flushedSeconds = totalSeconds;
    s.lastFlushedAt = now;

    // Maintain/update the current session entry in disk DB
    const durationMinutes = Math.max(1, Math.round(totalSeconds / 60));
    const sessionObj = {
      id: s.sessionId,
      startedAt: s.startedAt,
      endedAt: now,
      dateLabel: formatDateLabel(s.startedAt),
      timeRange: `${formatTimeHHMM(s.startedAt)} – ${formatTimeHHMM(now)}`,
      durationMinutes,
    };

    const existingIdx = (rec.sessions || []).findIndex((x) => x.id === s.sessionId);
    if (existingIdx >= 0) {
      rec.sessions[existingIdx] = sessionObj;
    } else if (totalSeconds >= MIN_AUTO_SESSION_SEC || finalize) {
      rec.sessions = [sessionObj, ...(rec.sessions || [])].slice(0, 80);
    }

    this.saveDb();

    // Persist exact daily/hourly/yearly slice into wrapped-history.json (uncapped & midnight-safe!)
    if (this.wrappedStore && (totalSeconds >= MIN_AUTO_SESSION_SEC || finalize)) {
      const sliceStartMs = s.startedAt + prevFlushedSeconds * 1000;
      const sliceEndMs = Math.max(sliceStartMs, s.startedAt + totalSeconds * 1000);
      try {
        this.wrappedStore.recordPlaySlice({
          sessionId: s.sessionId,
          gameId: s.gameId,
          title: s.title,
          platform: s.platform || 'local',
          steamAppId: s.steamAppId,
          sessionStartedAt: s.startedAt,
          sliceStartMs,
          sliceEndMs,
          sessionTotalSeconds: totalSeconds,
          source: 'auto',
        });
      } catch {
        // never break live tracking on wrapped write error
      }
    }

    return {
      gameId: s.gameId,
      title: s.title,
      addedSeconds: deltaSeconds,
      totalSessionSeconds: totalSeconds,
      addedMinutes: durationMinutes,
      totalTrackedSeconds: rec.trackedSeconds,
      lastPlayedTimestamp: rec.lastPlayedTimestamp,
      session: sessionObj,
      finalized: finalize,
    };
  }

  finalizeSession(gameId, manualStop) {
    const s = this.activeSessions.get(gameId);
    if (!s) return;
    const totalSeconds = Math.max(0, Math.floor((Date.now() - s.startedAt) / 1000));
    const threshold = manualStop ? 10 : MIN_AUTO_SESSION_SEC;

    let recorded = null;
    if (totalSeconds >= threshold) {
      recorded = this.flushSessionDelta(gameId, true);
    } else if (s.flushedSeconds === 0) {
      recorded = null;
    }

    this.activeSessions.delete(gameId);
    this.pendingLaunches.delete(gameId);

    if (recorded) {
      this.onSessionRecorded(recorded);
    }
    this.emitState();
  }

  handleSnapshot(rawLines, pids = new Map(), visible = null) {
    if (!this.enabled) return;
    const now = Date.now();
    const processes = [];
    const present = new Set();
    let leagueClientSeen = false;

    for (const line of rawLines) {
      const sep = line.indexOf('|');
      if (sep <= 0) continue;
      const name = line.slice(0, sep).trim();
      const fullPath = line.slice(sep + 1).trim();
      if (!name) continue;
      const lower = name.toLowerCase();
      if (LEAGUE_CLIENTS.has(lower)) leagueClientSeen = true;
      if (IGNORED_SUBPROCESS_EXES.has(lower)) continue;
      const pid = pids.get(lower) || 0;
      const key = lower + ':' + pid;
      present.add(key);
      if (this.stoppedProcesses.has(key)) continue;
      if (lower === 'astrohybrid.exe' && visible && !visible.has(pid)) continue;
      processes.push({
        name,
        nameLower: lower,
        pathLower: fullPath ? path.win32.normalize(fullPath).toLowerCase() : '',
      });
    }

    for (const key of this.stoppedProcesses) {
      if (!present.has(key)) this.stoppedProcesses.delete(key);
    }
    const matches = this.matchAllGamesFromProcesses(processes);
    const matchedIds = new Set();
    let stateChanged = false;

    for (const match of matches) {
      const gid = match.game.id;
      const pid = pids.get(match.processName.toLowerCase()) || 0;
      matchedIds.add(gid);

      const existing = this.activeSessions.get(gid);
      if (existing) {
        existing.lastSeenAt = now;
        existing.misses = 0;
        existing.pid = pid;
        existing.processName = match.processName;
        if (now - existing.lastFlushedAt >= AUTO_FLUSH_INTERVAL_MS) {
          const checkpoint = this.flushSessionDelta(gid, false);
          if (checkpoint) {
            this.onSessionRecorded(checkpoint);
          }
        }
      } else {
        const pending = this.pendingLaunches.get(gid);
        const startMs = pending && !LEAGUE_TITLE.test(match.game.title) ? pending.startedAt : now;
        this.pendingLaunches.delete(gid);
        this.activeSessions.set(gid, {
          gameId: gid,
          title: match.game.title,
          platform: match.game.platform || 'local',
          steamAppId: match.game.steamAppId || undefined,
          processName: match.processName,
          startedAt: startMs,
          lastSeenAt: now,
          misses: 0,
          pid,
          lastFlushedAt: now,
          flushedSeconds: 0,
          sessionId: `sess-${gid}-${startMs}`,
        });
        stateChanged = true;
      }
    }

    // Require two successful snapshots without the game. A failed poll never counts.
    for (const [gid, s] of Array.from(this.activeSessions.entries())) {
      if (matchedIds.has(gid)) continue;
      if (++s.misses >= EXIT_MISSES) {
        this.finalizeSession(gid, false);
        stateChanged = false; // finalizeSession already called emitState()
      }
    }

    // Real matches take precedence over a client seen in the same snapshot.
    for (const [gid, p] of Array.from(this.pendingLaunches.entries())) {
      if ((leagueClientSeen && LEAGUE_TITLE.test(p.title)) || now - p.startedAt >= LAUNCH_GRACE_MS) {
        this.pendingLaunches.delete(gid);
        stateChanged = true;
      }
    }

    if (stateChanged) {
      this.emitState();
    }
    this.updateWatcherCadence();
  }

  handleTaskList(stdout, getWindows = visiblePids, getImage = processImage) {
    const lines = [];
    const seen = new Set();
    const pids = new Map();
    const ambiguous = new Set();
    const windows = getWindows();
    for (const raw of stdout.split(/\r?\n/)) {
      const row = /^"([^"]+\.exe)","(\d+)"/i.exec(raw);
      if (!row) continue;
      const exe = row[1];
      const lower = exe.toLowerCase();
      const pid = Number(row[2]);
      if (seen.has(lower)) ambiguous.add(lower);
      if (!Number.isSafeInteger(pid) || pid <= 0) continue;
      let file = '';
      if (windows?.has(pid) && !IGNORED_SUBPROCESS_EXES.has(lower) && !AUXILIARY.test(lower)) {
        const image = getImage(pid);
        if (image && path.win32.basename(image).toLowerCase() === lower) file = image;
      }
      if (!seen.has(lower) || file) {
        pids.set(lower, pid);
        lines.push(exe + '|' + file);
      }
      seen.add(lower);
    }
    // Never close a process based on an ambiguous filename.
    for (const exe of ambiguous) pids.delete(exe);
    if (seen.size) this.handleSnapshot(lines, pids, windows);
  }

  pollProcessesOnce() {
    if (!this.running || !this.enabled || process.platform !== 'win32') {
      if (this.running) {
        this.pollTimer = setTimeout(() => this.pollProcessesOnce(), this.getTargetPollMs());
      }
      return;
    }

    const tasklistExe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tasklist.exe');
    execFile(
      tasklistExe,
      ['/FO', 'CSV', '/NH'],
      { windowsHide: true, timeout: 4000, maxBuffer: 2 * 1024 * 1024 },
      (err, stdout) => {
        if (!err && stdout) {
          this.handleTaskList(stdout);
        }

        if (this.running) {
          this.pollTimer = setTimeout(() => this.pollProcessesOnce(), this.getTargetPollMs());
        }
      }
    );
  }

  start() {
    if (this.running || process.platform !== 'win32') return;
    this.running = true;
    this.pollTimer = setTimeout(() => this.pollProcessesOnce(), 2500);

    // Live UI timer refresh every 15s ONLY when AXON window is actually visible!
    this.tickTimer = setInterval(() => {
      if (this.uiVisible && (this.activeSessions.size > 0 || this.pendingLaunches.size > 0)) {
        this.emitState();
      }
    }, 15_000);
  }

  stop() {
    this.running = false;
    if (this.pollTimer) {
      clearTimeout(this.pollTimer);
      this.pollTimer = null;
    }
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
    for (const gameId of Array.from(this.activeSessions.keys())) {
      this.finalizeSession(gameId, true);
    }
    this.pendingLaunches.clear();
  }
}

module.exports = { PlaytimeTracker };
