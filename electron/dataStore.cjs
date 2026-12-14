const fs = require('node:fs');
const path = require('node:path');
let safeStorage = null;
try {
  ({ safeStorage } = require('electron'));
} catch {
  safeStorage = null;
}

const DATA_FILENAME = 'axon-data.json';
const LEGACY_DATA_FILENAME = 'koma-data.json';
const WRAPPED_FILENAME = 'wrapped-history.json';
const DPAPI_PREFIX = 'dpapi:v1:';
const SAFE_ARTWORK_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.avif', '.ico']);

function encryptSecret(plain) {
  if (!plain || typeof plain !== 'string') return '';
  if (plain.startsWith(DPAPI_PREFIX)) return plain;
  try {
    if (safeStorage && safeStorage.isEncryptionAvailable()) {
      return DPAPI_PREFIX + safeStorage.encryptString(plain).toString('base64');
    }
  } catch {
    // fallback cleanly if OS keystore unavailable
  }
  return plain;
}

function decryptSecret(val) {
  if (!val || typeof val !== 'string') return '';
  if (!val.startsWith(DPAPI_PREFIX)) return val;
  try {
    if (safeStorage && safeStorage.isEncryptionAvailable()) {
      const buf = Buffer.from(val.slice(DPAPI_PREFIX.length), 'base64');
      return safeStorage.decryptString(buf);
    }
  } catch {
    return '';
  }
  return '';
}

function sanitizeJsonObject(value, depth = 0) {
  if (depth > 12 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((item) => sanitizeJsonObject(item, depth + 1));
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    out[k] = sanitizeJsonObject(v, depth + 1);
  }
  return out;
}

function isValidImageBuffer(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return false;
  // PNG: 89 50 4E 47
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return true;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true;
  // WEBP: RIFF....WEBP
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return true;
  // ICO: 00 00 01 00
  if (buf[0] === 0x00 && buf[1] === 0x00 && buf[2] === 0x01 && buf[3] === 0x00) return true;
  // AVIF / HEIF: ....ftyp
  if (buf.toString('ascii', 4, 8) === 'ftyp') return true;
  return false;
}

function getDataFilePath(userDataDir) {
  return path.join(userDataDir, DATA_FILENAME);
}

function resolveReadableDataFilePath(userDataDir) {
  const primary = path.join(userDataDir, DATA_FILENAME);
  if (fs.existsSync(primary)) return primary;
  const legacy = path.join(userDataDir, LEGACY_DATA_FILENAME);
  if (fs.existsSync(legacy)) return legacy;
  return primary;
}

function getArtworksDir(userDataDir) {
  const dir = path.join(userDataDir, 'artworks');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function atomicWriteJson(filePath, data) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function loadUserData(userDataDir) {
  const filePath = resolveReadableDataFilePath(userDataDir);
  if (!fs.existsSync(filePath)) return null;
  try {
    const parsed = sanitizeJsonObject(JSON.parse(fs.readFileSync(filePath, 'utf8')));
    if (parsed && typeof parsed === 'object') {
      if (parsed.profile && typeof parsed.profile === 'object') {
        if (typeof parsed.profile.steamApiKey === 'string') {
          parsed.profile.steamApiKey = decryptSecret(parsed.profile.steamApiKey);
        }
        if (typeof parsed.profile.steamGridDbApiKey === 'string') {
          parsed.profile.steamGridDbApiKey = decryptSecret(parsed.profile.steamGridDbApiKey);
        }
      }
      return parsed;
    }
  } catch {
    // ignore corrupted file
  }
  return null;
}

function saveUserData(userDataDir, payload) {
  const filePath = getDataFilePath(userDataDir);
  const cleanProfile = sanitizeJsonObject({ ...(payload?.profile || {}) });
  if (typeof cleanProfile.steamApiKey === 'string' && cleanProfile.steamApiKey) {
    cleanProfile.steamApiKey = encryptSecret(cleanProfile.steamApiKey);
  }
  if (typeof cleanProfile.steamGridDbApiKey === 'string' && cleanProfile.steamGridDbApiKey) {
    cleanProfile.steamGridDbApiKey = encryptSecret(cleanProfile.steamGridDbApiKey);
  }
  const normalized = {
    schemaVersion: 1,
    app: 'AXON',
    updatedAt: new Date().toISOString(),
    profile: cleanProfile,
    uiPrefs: sanitizeJsonObject(payload?.uiPrefs || {}),
    manualGames: Array.isArray(payload?.manualGames) ? sanitizeJsonObject(payload.manualGames) : [],
    gamesMeta:
      payload?.gamesMeta && typeof payload.gamesMeta === 'object'
        ? sanitizeJsonObject(payload.gamesMeta)
        : {},
  };
  atomicWriteJson(filePath, normalized);
  return {
    ok: true,
    filePath,
    updatedAt: normalized.updatedAt,
  };
}

function collectReferencedArtworkFiles(data) {
  const files = new Set();
  const extract = (val) => {
    if (typeof val !== 'string') return;
    if (val.startsWith('koma-art://local/')) {
      const name = path.basename(decodeURIComponent(val.slice('koma-art://local/'.length)));
      if (name) files.add(name);
    }
  };

  if (data?.profile) {
    extract(data.profile.avatarUrl);
  }
  if (Array.isArray(data?.manualGames)) {
    for (const g of data.manualGames) {
      extract(g?.coverUrl);
      extract(g?.heroUrl);
      extract(g?.iconUrl);
      extract(g?.logoUrl);
    }
  }
  if (data?.gamesMeta && typeof data.gamesMeta === 'object') {
    for (const meta of Object.values(data.gamesMeta)) {
      extract(meta?.customCoverUrl);
      extract(meta?.customHeroUrl);
      extract(meta?.customIconUrl);
      extract(meta?.customLogoUrl);
    }
  }
  return Array.from(files);
}

function getStorageStats(userDataDir) {
  const filePath = resolveReadableDataFilePath(userDataDir);
  const artworksDir = getArtworksDir(userDataDir);
  const data = loadUserData(userDataDir);

  let dataBytes = 0;
  let updatedAt = null;
  if (fs.existsSync(filePath)) {
    try {
      const st = fs.statSync(filePath);
      dataBytes = st.size;
      updatedAt = data?.updatedAt || st.mtime.toISOString();
    } catch {
      // ignore
    }
  }

  let artworkCount = 0;
  let artworkBytes = 0;
  try {
    for (const entry of fs.readdirSync(artworksDir)) {
      const full = path.join(artworksDir, entry);
      const st = fs.statSync(full);
      if (st.isFile()) {
        artworkCount++;
        artworkBytes += st.size;
      }
    }
  } catch {
    // ignore
  }

  const gamesMeta = data?.gamesMeta || {};
  let sessionsCount = 0;
  for (const m of Object.values(gamesMeta)) {
    if (Array.isArray(m?.sessions)) sessionsCount += m.sessions.length;
  }

  let wrappedDaysCount = 0;
  let wrappedYears = [];
  let wrappedTotalSeconds = 0;
  const wrappedPath = path.join(userDataDir, WRAPPED_FILENAME);
  if (fs.existsSync(wrappedPath)) {
    try {
      const w = JSON.parse(fs.readFileSync(wrappedPath, 'utf8'));
      if (w && w.years && typeof w.years === 'object') {
        wrappedYears = Object.keys(w.years)
          .map(Number)
          .filter((n) => Number.isFinite(n))
          .sort((a, b) => b - a);
        for (const yr of Object.values(w.years)) {
          wrappedDaysCount += Object.keys(yr?.daily || {}).length;
          wrappedTotalSeconds += yr?.totalSeconds || 0;
        }
      }
    } catch {
      // ignore
    }
  }

  return {
    dataDir: userDataDir,
    dataFilePath: filePath,
    exists: fs.existsSync(filePath),
    updatedAt,
    dataBytes,
    artworkCount,
    artworkBytes,
    manualGamesCount: Array.isArray(data?.manualGames) ? data.manualGames.length : 0,
    trackedGamesCount: Object.keys(gamesMeta).length,
    sessionsCount,
    wrappedDaysCount,
    wrappedYears,
    wrappedTotalSeconds,
  };
}

function buildPortableBackup(userDataDir, livePayload, opts = {}) {
  const includeApiKeys = opts.includeApiKeys !== false;
  const includeArtworks = opts.includeArtworks !== false;
  const artworksDir = getArtworksDir(userDataDir);

  // Use live payload from renderer if supplied (most fresh), else fall back to disk koma-data.json
  const base = livePayload || loadUserData(userDataDir) || {
    profile: {},
    uiPrefs: {},
    manualGames: [],
    gamesMeta: {},
  };

  // Persist the latest state to koma-data.json at the same time
  saveUserData(userDataDir, base);

  const profileCopy = { ...(base.profile || {}) };
  if (!includeApiKeys) {
    profileCopy.steamApiKey = '';
    profileCopy.steamGridDbApiKey = '';
  }

  // Also include raw playtime-db.json and wrapped-history.json snapshots for completeness
  let playtimeDb = null;
  const playtimeDbPath = path.join(userDataDir, 'playtime-db.json');
  if (fs.existsSync(playtimeDbPath)) {
    try {
      playtimeDb = JSON.parse(fs.readFileSync(playtimeDbPath, 'utf8'));
    } catch {
      // ignore
    }
  }

  let wrappedHistory = null;
  const wrappedPath = path.join(userDataDir, WRAPPED_FILENAME);
  if (fs.existsSync(wrappedPath)) {
    try {
      wrappedHistory = JSON.parse(fs.readFileSync(wrappedPath, 'utf8'));
    } catch {
      // ignore
    }
  }

  const embeddedArtworks = {};
  if (includeArtworks) {
    const referenced = collectReferencedArtworkFiles(base);
    // Also include all files present in artworks/ so nothing is missed (capped at 15MB per file)
    const allFiles = new Set(referenced);
    try {
      for (const name of fs.readdirSync(artworksDir)) {
        allFiles.add(name);
      }
    } catch {
      // ignore
    }

    for (const fileName of allFiles) {
      const full = path.join(artworksDir, path.basename(fileName));
      if (!fs.existsSync(full)) continue;
      try {
        const st = fs.statSync(full);
        if (!st.isFile() || st.size > 15 * 1024 * 1024) continue;
        embeddedArtworks[path.basename(fileName)] = fs.readFileSync(full).toString('base64');
      } catch {
        // ignore unreadable file
      }
    }
  }

  return {
    schemaVersion: 1,
    format: 'axon-backup',
    exportedAt: new Date().toISOString(),
    data: {
      schemaVersion: 1,
      app: 'AXON',
      updatedAt: new Date().toISOString(),
      profile: profileCopy,
      uiPrefs: base.uiPrefs || {},
      manualGames: Array.isArray(base.manualGames) ? base.manualGames : [],
      gamesMeta: base.gamesMeta || {},
    },
    playtimeDb,
    wrappedHistory,
    embeddedArtworks,
  };
}

function restorePortableBackup(userDataDir, rawBackupJson) {
  const backupJson = sanitizeJsonObject(rawBackupJson);
  if (!backupJson || typeof backupJson !== 'object') {
    throw new Error('Fichier de sauvegarde AXON invalide.');
  }

  // Support both full .axon.json / .koma.json backups AND raw axon-data.json / koma-data.json files!
  const coreData =
    (backupJson.format === 'axon-backup' || backupJson.format === 'koma-backup') && backupJson.data
      ? backupJson.data
      : backupJson.app === 'AXON' || backupJson.app === 'KOMA' || backupJson.gamesMeta || backupJson.profile
        ? backupJson
        : null;

  if (!coreData) {
    throw new Error('Format de sauvegarde non reconnu.');
  }

  const artworksDir = getArtworksDir(userDataDir);
  let restoredArtworks = 0;

  if (backupJson.embeddedArtworks && typeof backupJson.embeddedArtworks === 'object') {
    for (const [rawName, b64] of Object.entries(backupJson.embeddedArtworks)) {
      if (typeof b64 !== 'string' || !b64 || b64.length > 22 * 1024 * 1024) continue;
      const safeName = path.basename(rawName).replace(/[^a-zA-Z0-9._-]/g, '_');
      const ext = path.extname(safeName).toLowerCase();
      // Security: allow ONLY verified image files with safe extensions (never .exe/.bat/.ps1/.html/.js!)
      if (!safeName || !SAFE_ARTWORK_EXTS.has(ext)) continue;
      try {
        const buf = Buffer.from(b64, 'base64');
        if (buf.length > 0 && buf.length <= 15 * 1024 * 1024 && isValidImageBuffer(buf)) {
          fs.writeFileSync(path.join(artworksDir, safeName), buf);
          restoredArtworks++;
        }
      } catch {
        // ignore individual artwork error
      }
    }
  }

  if (backupJson.playtimeDb && typeof backupJson.playtimeDb === 'object') {
    try {
      atomicWriteJson(path.join(userDataDir, 'playtime-db.json'), backupJson.playtimeDb);
    } catch {
      // ignore
    }
  }

  if (backupJson.wrappedHistory && typeof backupJson.wrappedHistory === 'object') {
    try {
      atomicWriteJson(path.join(userDataDir, WRAPPED_FILENAME), backupJson.wrappedHistory);
    } catch {
      // ignore
    }
  }

  saveUserData(userDataDir, coreData);

  return {
    ok: true,
    data: coreData,
    restoredArtworks,
    restoredGamesCount: Object.keys(coreData.gamesMeta || {}).length,
    restoredManualCount: Array.isArray(coreData.manualGames) ? coreData.manualGames.length : 0,
  };
}

module.exports = {
  getDataFilePath,
  loadUserData,
  saveUserData,
  getStorageStats,
  buildPortableBackup,
  restorePortableBackup,
};
