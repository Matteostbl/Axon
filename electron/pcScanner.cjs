const fs = require('node:fs');
const path = require('node:path');
const { execFileSync, spawn } = require('node:child_process');

const IGNORED_STEAM_KEYWORDS = [
  'steamworks common redistributables',
  'proton ',
  'steam linux runtime',
  'steamvr',
  'dedicated server',
  'soundtrack',
  'wallpaper engine',
  'lossless scaling',
];

const IGNORED_LOCAL_FOLDERS = new Set([
  'steam',
  'steamlibrary',
  'riot games',
  'rockstar games',
  'epic games',
  'gog',
  'gog games',
  'gog galaxy',
  'ubisoft',
  'ubisoft game launcher',
  'ea games',
  'origin games',
  'xboxgames',
  'hoyoplay',
  'battle.net',
  'game saves',
  'saves',
  'savegames',
  'redist',
  'redistributables',
  'tools',
  'mods',
  'launchers',
  'vodka',
]);

const IGNORED_EXE_REGEX =
  /(unins\d*|uninstall|crash|report|setup|redist|dxweb|vcredist|installermessage|prereq|dotnet|battleye|easyanticheat|eac_|beclient|beservice|updater|helper|cefprocess|qtwebengine|overlay|browser|redistrib|unitycrash|ue4prereq)/i;

const RIOT_ARTWORK = {
  'league of legends': {
    coverUrl: 'https://ddragon.leagueoflegends.com/cdn/img/champion/loading/Ahri_0.jpg',
    heroUrl: 'https://ddragon.leagueoflegends.com/cdn/img/champion/splash/Yasuo_0.jpg',
    riotProduct: 'league_of_legends',
  },
  'teamfight tactics': {
    coverUrl: 'https://ddragon.leagueoflegends.com/cdn/img/champion/loading/Lux_0.jpg',
    heroUrl: 'https://ddragon.leagueoflegends.com/cdn/img/champion/splash/Ahri_0.jpg',
    riotProduct: 'teamfighttactics',
  },
};

function safeRegQuery(regPath, valueName) {
  try {
    const args = valueName ? ['query', regPath, '/v', valueName] : ['query', regPath, '/s'];
    return execFileSync('reg', args, {
      encoding: 'utf8',
      timeout: 3000,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    return null;
  }
}

function normalizeTitle(title) {
  return String(title || '')
    .normalize('NFKD')
    .replace(/[™®©]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function titlesMatchStrictly(a, b) {
  const na = normalizeTitle(a);
  const nb = normalizeTitle(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  // Allow minor subtitle differences only when all words of the shorter title match and token count is close
  const ta = na.split(' ');
  const tb = nb.split(' ');
  if (Math.abs(ta.length - tb.length) > 1) return false;
  const shorter = ta.length <= tb.length ? ta : tb;
  const longerSet = new Set(ta.length <= tb.length ? tb : ta);
  return shorter.every((w) => longerSet.has(w));
}

function parseAcfValue(content, key) {
  const regex = new RegExp(`"${key}"\\s+"([^"]*)"`, 'i');
  const match = content.match(regex);
  return match ? match[1] : undefined;
}

function formatLastPlayed(unixSec) {
  if (!unixSec || unixSec <= 0) return undefined;
  const diffHours = (Date.now() - unixSec * 1000) / (1000 * 60 * 60);
  if (diffHours < 1) return 'Just now';
  if (diffHours < 24) return 'Today';
  if (diffHours < 48) return 'Yesterday';
  return new Date(unixSec * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

function findBestExecutable(rootDir, folderName) {
  const candidates = [];

  function walk(dir, depth) {
    if (depth > 2) return;
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        const lowerDir = entry.name.toLowerCase();
        if (
          lowerDir.startsWith('_') ||
          lowerDir.includes('redist') ||
          lowerDir.includes('battleye') ||
          lowerDir.includes('directx') ||
          lowerDir === 'saves' ||
          lowerDir === 'logs'
        ) {
          continue;
        }
        walk(full, depth + 1);
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.exe')) {
        if (IGNORED_EXE_REGEX.test(entry.name)) continue;
        let size = 0;
        try {
          size = fs.statSync(full).size;
        } catch {
          size = 0;
        }
        candidates.push({ full, name: entry.name, depth, size });
      }
    }
  }

  walk(rootDir, 0);
  if (candidates.length === 0) return undefined;

  const normFolder = normalizeTitle(folderName);
  candidates.sort((a, b) => {
    const score = (c) => {
      let s = 0;
      const base = normalizeTitle(c.name.replace(/\.exe$/i, ''));
      if (base === normFolder) s += 100;
      if (c.depth === 0) s += 30;
      if (/^play/i.test(c.name)) s += 45;
      if (/launcher/i.test(c.name) && c.depth === 0) s += 20;
      if (c.size > 5 * 1024 * 1024) s += 25;
      return s;
    };
    const diff = score(b) - score(a);
    if (diff !== 0) return diff;
    return b.size - a.size;
  });

  return candidates[0].full;
}

function getSteamRootPaths() {
  const roots = new Set();
  const regOut = safeRegQuery('HKCU\\Software\\Valve\\Steam', 'SteamPath');
  if (regOut) {
    const match = regOut.match(/SteamPath\s+REG_SZ\s+(.+)/i);
    if (match?.[1]) roots.add(path.normalize(match[1].trim()));
  }
  const regOut64 = safeRegQuery('HKLM\\SOFTWARE\\WOW6432Node\\Valve\\Steam', 'InstallPath');
  if (regOut64) {
    const match = regOut64.match(/InstallPath\s+REG_SZ\s+(.+)/i);
    if (match?.[1]) roots.add(path.normalize(match[1].trim()));
  }
  for (const fallback of [
    'C:\\Games\\Steam',
    'C:\\Program Files (x86)\\Steam',
    'C:\\Program Files\\Steam',
    'D:\\Steam',
    'D:\\SteamLibrary',
    'E:\\Steam',
    'E:\\SteamLibrary',
  ]) {
    if (fs.existsSync(fallback)) roots.add(fallback);
  }
  return Array.from(roots);
}

function getSteamLibraryFolders() {
  const libraries = new Set();
  for (const root of getSteamRootPaths()) {
    const steamApps = path.join(root, 'steamapps');
    if (fs.existsSync(steamApps)) libraries.add(root);

    const vdfPath = path.join(steamApps, 'libraryfolders.vdf');
    if (!fs.existsSync(vdfPath)) continue;
    try {
      const content = fs.readFileSync(vdfPath, 'utf8');
      const pathMatches = content.matchAll(/"path"\s+"([^"]+)"/gi);
      for (const m of pathMatches) {
        const libPath = path.normalize(m[1].replace(/\\\\/g, '\\'));
        if (fs.existsSync(path.join(libPath, 'steamapps'))) libraries.add(libPath);
      }
    } catch {
      // ignore
    }
  }
  return Array.from(libraries);
}

function getLocalSteamUsers() {
  const users = [];
  const seen = new Set();
  for (const root of getSteamRootPaths()) {
    const vdfPath = path.join(root, 'config', 'loginusers.vdf');
    if (!fs.existsSync(vdfPath)) continue;
    try {
      const raw = fs.readFileSync(vdfPath, 'utf8');
      const userRegex = /"(7656\d{13})"\s*\{([\s\S]*?)\n\t\}/g;
      let m;
      while ((m = userRegex.exec(raw)) !== null) {
        const steamId64 = m[1];
        if (seen.has(steamId64)) continue;
        seen.add(steamId64);
        const block = m[2];
        const personaName = parseAcfValue(block, 'PersonaName') || steamId64;
        const mostRecent = parseAcfValue(block, 'MostRecent') === '1';
        const timestamp = Number(parseAcfValue(block, 'Timestamp') || 0);
        users.push({ steamId64, personaName, mostRecent, timestamp });
      }
    } catch {
      // ignore
    }
  }
  users.sort((a, b) => Number(b.mostRecent) - Number(a.mostRecent) || b.timestamp - a.timestamp);
  return users;
}

function readLocalSteamPlaytimeMap() {
  // Map<appId, { playtimeHours: number, lastPlayedTimestamp?: number, accountId: string }>
  const playtimeMap = new Map();
  for (const root of getSteamRootPaths()) {
    const userdataDir = path.join(root, 'userdata');
    if (!fs.existsSync(userdataDir)) continue;
    let accountDirs = [];
    try {
      accountDirs = fs.readdirSync(userdataDir, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const acc of accountDirs) {
      if (!acc.isDirectory() || !/^\d+$/.test(acc.name)) continue;
      const localCfg = path.join(userdataDir, acc.name, 'config', 'localconfig.vdf');
      if (!fs.existsSync(localCfg)) continue;
      try {
        const raw = fs.readFileSync(localCfg, 'utf8');
        const appsMarker = raw.indexOf('"apps"');
        const slice = appsMarker >= 0 ? raw.slice(appsMarker) : raw;
        const appHeaderRegex = /\n\t{3,7}"(\d{3,9})"\s*\r?\n\t{3,7}\{/g;
        let m;
        while ((m = appHeaderRegex.exec(slice)) !== null) {
          const appId = m[1];
          const body = slice.slice(m.index + m[0].length, m.index + m[0].length + 450);
          const mins = Number(parseAcfValue(body, 'Playtime') || 0);
          const lastPlayed = Number(parseAcfValue(body, 'LastPlayed') || 0);
          if (mins <= 0 && lastPlayed <= 0) continue;

          const hours = Math.round((mins / 60) * 10) / 10;
          const prev = playtimeMap.get(appId);
          if (!prev || hours > prev.playtimeHours) {
            playtimeMap.set(appId, {
              playtimeHours: hours,
              lastPlayedTimestamp: lastPlayed > 0 ? lastPlayed : prev?.lastPlayedTimestamp,
              accountId: acc.name,
            });
          }
        }
      } catch {
        // ignore
      }
    }
  }
  return playtimeMap;
}

function scanSteamGames() {
  const libraries = getSteamLibraryFolders();
  const localPlaytime = readLocalSteamPlaytimeMap();
  const games = [];
  const seenAppIds = new Set();

  for (const lib of libraries) {
    const steamAppsDir = path.join(lib, 'steamapps');
    let entries = [];
    try {
      entries = fs.readdirSync(steamAppsDir);
    } catch {
      continue;
    }

    for (const file of entries) {
      if (!file.startsWith('appmanifest_') || !file.endsWith('.acf')) continue;
      try {
        const raw = fs.readFileSync(path.join(steamAppsDir, file), 'utf8');
        const appId = parseAcfValue(raw, 'appid');
        const name = parseAcfValue(raw, 'name');
        const installDir = parseAcfValue(raw, 'installdir');
        const sizeOnDisk = Number(parseAcfValue(raw, 'SizeOnDisk') || 0);
        const lastPlayed = Number(parseAcfValue(raw, 'LastPlayed') || 0);
        if (!appId || !name || seenAppIds.has(appId)) continue;

        const lowerName = name.toLowerCase();
        if (IGNORED_STEAM_KEYWORDS.some((kw) => lowerName.includes(kw))) continue;
        seenAppIds.add(appId);

        const lpInfo = localPlaytime.get(appId);
        const effectiveLastPlayed = Math.max(lastPlayed || 0, lpInfo?.lastPlayedTimestamp || 0);
        const cdnBase = `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appId}`;
        games.push({
          id: `steam-${appId}`,
          title: name,
          platform: 'steam',
          steamAppId: appId,
          installPath: installDir ? path.join(steamAppsDir, 'common', installDir) : undefined,
          sizeBytes: sizeOnDisk > 0 ? sizeOnDisk : undefined,
          installed: true,
          source: 'scanned',
          coverUrl: `${cdnBase}/library_600x900_2x.jpg`,
          coverFallbackUrl: `${cdnBase}/header.jpg`,
          heroUrl: `${cdnBase}/library_hero_2x.jpg`,
          heroFallbackUrl: `${cdnBase}/library_hero.jpg`,
          logoUrl: `${cdnBase}/logo_2x.png`,
          playtimeHours: lpInfo?.playtimeHours || 0,
          avgSessionMinutes: 0,
          lastPlayedTimestamp: effectiveLastPlayed > 0 ? effectiveLastPlayed : undefined,
          lastPlayedLabel: formatLastPlayed(effectiveLastPlayed),
          sessions: [],
        });
      } catch {
        // ignore
      }
    }
  }
  return { games, libraries };
}

function scanEpicGames() {
  const manifestDir = 'C:\\ProgramData\\Epic\\EpicGamesLauncher\\Data\\Manifests';
  if (!fs.existsSync(manifestDir)) return [];
  const games = [];
  let files = [];
  try {
    files = fs.readdirSync(manifestDir);
  } catch {
    return [];
  }

  for (const file of files) {
    if (!file.endsWith('.item')) continue;
    try {
      const data = JSON.parse(fs.readFileSync(path.join(manifestDir, file), 'utf8'));
      if (!data.DisplayName || !data.AppName || data.bIsIncompleteInstall) continue;
      if (data.MainGameAppName && data.MainGameAppName !== data.AppName) continue;

      const installPath = data.InstallLocation ? path.normalize(data.InstallLocation) : undefined;
      const exePath =
        installPath && data.LaunchExecutable
          ? path.join(installPath, data.LaunchExecutable)
          : undefined;

      games.push({
        id: `epic-${data.AppName}`,
        title: data.DisplayName,
        platform: 'epic',
        epicAppName: data.AppName,
        installPath,
        executablePath: exePath,
        sizeBytes: Number(data.InstallSize || 0) || undefined,
        installed: true,
        source: 'scanned',
        coverUrl: '',
        heroUrl: '',
        playtimeHours: 0,
        avgSessionMinutes: 0,
        sessions: [],
      });
    } catch {
      // ignore
    }
  }
  return games;
}

function scanGogGames() {
  const regOut = safeRegQuery('HKLM\\SOFTWARE\\WOW6432Node\\GOG.com\\Games');
  if (!regOut) return [];
  const games = [];
  const blocks = regOut.split(/\r?\n\r?\n/);

  for (const block of blocks) {
    const idMatch = block.match(/GOG\.com\\Games\\(\d+)/i);
    if (!idMatch) continue;
    const gogId = idMatch[1];
    const nameMatch = block.match(/gameName\s+REG_SZ\s+(.+)/i);
    const exeMatch = block.match(/exe\s+REG_SZ\s+(.+)/i);
    const pathMatch = block.match(/path\s+REG_SZ\s+(.+)/i);
    if (!nameMatch) continue;
    const installPath = pathMatch?.[1]?.trim();
    if (installPath && !fs.existsSync(installPath)) continue;

    games.push({
      id: `gog-${gogId}`,
      title: nameMatch[1].trim(),
      platform: 'gog',
      installPath,
      executablePath: exeMatch?.[1]?.trim(),
      installed: true,
      source: 'scanned',
      coverUrl: '',
      heroUrl: '',
      playtimeHours: 0,
      avgSessionMinutes: 0,
      sessions: [],
    });
  }
  return games;
}

// Riot registers the patch channel as part of the install path for TFT.
function riotScanRoot(gameDir) {
  const dir = path.win32.normalize(gameDir);
  const product = path.win32.basename(dir).toLowerCase() === 'live' ? path.win32.dirname(dir) : dir;
  return path.win32.dirname(product);
}

function scanRiotGames() {
  const games = [];
  const seen = new Set();
  const riotDirs = new Set();
  let riotClientExe = undefined;

  const installsJson = 'C:\\ProgramData\\Riot Games\\RiotClientInstalls.json';
  if (fs.existsSync(installsJson)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(installsJson, 'utf8'));
      riotClientExe = parsed.rc_live || parsed.rc_default || undefined;
      if (riotClientExe) {
        riotClientExe = path.normalize(riotClientExe);
        riotDirs.add(path.dirname(path.dirname(riotClientExe)));
      }
      if (parsed.associated_client && typeof parsed.associated_client === 'object') {
        for (const gameDir of Object.keys(parsed.associated_client)) {
          const normDir = path.normalize(gameDir);
          if (fs.existsSync(normDir)) {
            riotDirs.add(riotScanRoot(normDir));
          }
        }
      }
    } catch {
      // ignore
    }
  }

  for (const fallback of ['C:\\Riot Games', 'C:\\Games\\Riot Games', 'D:\\Riot Games']) {
    if (fs.existsSync(fallback)) riotDirs.add(fallback);
  }

  const ignoredRiotFolders = new Set(['riot client', 'riot vanguard', 'live']);

  for (const rootDir of riotDirs) {
    let entries = [];
    try {
      entries = fs.readdirSync(rootDir, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const lower = entry.name.toLowerCase();
      if (ignoredRiotFolders.has(lower) || seen.has(lower)) continue;

      const gamePath = path.join(rootDir, entry.name);
      const clientExe = lower === 'teamfight tactics'
        ? path.join(gamePath, 'Live', 'TFTClient.exe')
        : path.join(gamePath, 'LeagueClient.exe');
      const exePath = fs.existsSync(clientExe)
        ? clientExe
        : findBestExecutable(gamePath, entry.name);
      if (!exePath) continue;

      seen.add(lower);
      const art = RIOT_ARTWORK[lower];
      games.push({
        id: `riot-${lower.replace(/[^a-z0-9]+/g, '-')}`,
        title: entry.name,
        platform: 'riot',
        installPath: gamePath,
        executablePath: exePath,
        riotClientExe,
        riotProduct: art?.riotProduct,
        installed: true,
        source: 'scanned',
        coverUrl: '',
        coverFallbackUrl: art?.coverUrl || '',
        heroUrl: '',
        heroFallbackUrl: art?.heroUrl || '',
        playtimeHours: 0,
        avgSessionMinutes: 0,
        sessions: [],
      });
    }
  }

  return games;
}

function scanRockstarGames() {
  const games = [];
  const seen = new Set();
  const roots = [
    'C:\\Program Files\\Rockstar Games',
    'C:\\Games\\Rockstar Games',
    'D:\\Rockstar Games',
    'D:\\Games\\Rockstar Games',
  ];
  const ignored = new Set(['launcher', 'social club', 'rockstar games launcher', 'sdk']);

  for (const root of roots) {
    if (!fs.existsSync(root)) continue;
    let entries = [];
    try {
      entries = fs.readdirSync(root, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const lower = entry.name.toLowerCase();
      if (ignored.has(lower) || seen.has(lower)) continue;

      const fullDir = path.join(root, entry.name);
      const exePath = findBestExecutable(fullDir, entry.name);
      if (!exePath) continue;

      seen.add(lower);
      games.push({
        id: `rockstar-${lower.replace(/[^a-z0-9]+/g, '-')}`,
        title: entry.name,
        platform: 'rockstar',
        installPath: fullDir,
        executablePath: exePath,
        installed: true,
        source: 'scanned',
        coverUrl: '',
        heroUrl: '',
        playtimeHours: 0,
        avgSessionMinutes: 0,
        sessions: [],
      });
    }
  }
  return games;
}

function scanUbisoftGames() {
  const regOut = safeRegQuery('HKLM\\SOFTWARE\\WOW6432Node\\Ubisoft\\Launcher\\Installs');
  if (!regOut) return [];
  const games = [];
  const blocks = regOut.split(/\r?\n\r?\n/);

  for (const block of blocks) {
    const idMatch = block.match(/Installs\\(\d+)/i);
    const dirMatch = block.match(/InstallDir\s+REG_SZ\s+(.+)/i);
    if (!idMatch || !dirMatch) continue;
    const installPath = path.normalize(dirMatch[1].trim());
    if (!fs.existsSync(installPath)) continue;
    const title = path.basename(installPath);
    const exePath = findBestExecutable(installPath, title);

    games.push({
      id: `ubisoft-${idMatch[1]}`,
      title,
      platform: 'ubisoft',
      installPath,
      executablePath: exePath,
      installed: true,
      source: 'scanned',
      coverUrl: '',
      heroUrl: '',
      playtimeHours: 0,
      avgSessionMinutes: 0,
      sessions: [],
    });
  }
  return games;
}

function scanXboxGames() {
  const games = [];
  for (const drive of ['C:', 'D:', 'E:', 'F:']) {
    const root = `${drive}\\XboxGames`;
    if (!fs.existsSync(root)) continue;
    let entries = [];
    try {
      entries = fs.readdirSync(root, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.toLowerCase() === 'gamesave') continue;
      const contentDir = path.join(root, entry.name, 'Content');
      const gameDir = fs.existsSync(contentDir) ? contentDir : path.join(root, entry.name);
      const configPath = path.join(gameDir, 'MicrosoftGame.config');
      if (!fs.existsSync(configPath)) continue;

      let title = entry.name;
      try {
        const xml = fs.readFileSync(configPath, 'utf8');
        const displayMatch = xml.match(/DisplayName="([^"]+)"/i);
        if (displayMatch?.[1] && !displayMatch[1].startsWith('ms-resource:')) {
          title = displayMatch[1].trim();
        }
      } catch {
        // ignore
      }

      const exePath = findBestExecutable(gameDir, title);
      games.push({
        id: `xbox-${normalizeTitle(title).replace(/\s+/g, '-')}`,
        title,
        platform: 'xbox',
        installPath: gameDir,
        executablePath: exePath,
        installed: true,
        source: 'scanned',
        coverUrl: '',
        heroUrl: '',
        playtimeHours: 0,
        avgSessionMinutes: 0,
        sessions: [],
      });
    }
  }
  return games;
}

function scanLocalGamesDirectories() {
  const games = [];
  for (const drive of ['C:', 'D:', 'E:', 'F:']) {
    const root = `${drive}\\Games`;
    if (!fs.existsSync(root)) continue;
    let entries = [];
    try {
      entries = fs.readdirSync(root, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const lower = entry.name.toLowerCase();
      if (IGNORED_LOCAL_FOLDERS.has(lower)) continue;

      const fullDir = path.join(root, entry.name);
      const exePath = findBestExecutable(fullDir, entry.name);
      if (!exePath) continue;

      games.push({
        id: `local-${normalizeTitle(entry.name).replace(/\s+/g, '-')}`,
        title: entry.name,
        platform: 'local',
        installPath: fullDir,
        executablePath: exePath,
        installed: true,
        source: 'scanned',
        coverUrl: '',
        heroUrl: '',
        playtimeHours: 0,
        avgSessionMinutes: 0,
        sessions: [],
      });
    }
  }
  return games;
}

// --- Live Official Steam Artwork Hydration (supports 2025/2026 hashed Steam CDN assets!) ---
const artworkCache = new Map();

async function lookupSteamStoreAppId(title) {
  const cacheKey = `search:${normalizeTitle(title)}`;
  if (artworkCache.has(cacheKey)) return artworkCache.get(cacheKey);
  try {
    const url = `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(
      title
    )}&l=english&cc=US`;
    const res = await fetch(url, { headers: { 'User-Agent': 'KOMA-Launcher/0.2' } });
    if (!res.ok) return null;
    const data = await res.json();
    const items = Array.isArray(data?.items) ? data.items : [];
    const match = items.find((item) => item?.id && titlesMatchStrictly(title, item.name));
    const id = match ? String(match.id) : null;
    artworkCache.set(cacheKey, id);
    return id;
  } catch {
    return null;
  }
}

async function batchFetchSteamAssets(appIds) {
  const uniqueIds = Array.from(new Set(appIds.filter((id) => /^\d+$/.test(String(id)))));
  const missing = uniqueIds.filter((id) => !artworkCache.has(`assets:${id}`));

  // Fetch in chunks of 50 so large Steam libraries (100–300+ games) resolve cleanly
  const chunkSize = 50;
  for (let i = 0; i < missing.length; i += chunkSize) {
    const chunk = missing.slice(i, i + chunkSize);
    try {
      const payload = JSON.stringify({
        ids: chunk.map((id) => ({ appid: Number(id) })),
        context: { language: 'english', country_code: 'US' },
        data_request: { include_assets: true },
      });
      const res = await fetch(
        `https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=${encodeURIComponent(
          payload
        )}`,
        { headers: { 'User-Agent': 'KOMA-Launcher/0.2' } }
      );
      if (res.ok) {
        const json = await res.json();
        const storeItems = json?.response?.store_items || [];
        for (const item of storeItems) {
          const id = String(item?.appid || '');
          const assets = item?.assets;
          if (!id || !assets?.asset_url_format) continue;

          const resolve = (file) =>
            file
              ? `https://shared.fastly.steamstatic.com/store_item_assets/${assets.asset_url_format.replace(
                  '${FILENAME}',
                  file
                )}`
              : '';

          const iconUrl = assets.community_icon
            ? `https://cdn.fastly.steamstatic.com/steamcommunity/public/images/apps/${id}/${assets.community_icon}.jpg`
            : '';

          artworkCache.set(`assets:${id}`, {
            iconUrl,
            coverUrl:
              resolve(assets.library_capsule_2x) ||
              resolve(assets.library_capsule) ||
              `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${id}/library_600x900_2x.jpg`,
            coverFallbackUrl:
              resolve(assets.header) ||
              `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${id}/header.jpg`,
            heroUrl:
              resolve(assets.library_hero_2x) ||
              resolve(assets.library_hero) ||
              `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${id}/library_hero_2x.jpg`,
            logoUrl:
              resolve(assets.library_logo_2x) ||
              resolve(assets.library_logo) ||
              `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${id}/logo_2x.png`,
          });
        }
      }
    } catch {
      // Offline / network fallback keeps default URLs
    }
  }

  const out = new Map();
  for (const id of uniqueIds) {
    const cached = artworkCache.get(`assets:${id}`);
    if (cached) out.set(id, cached);
  }
  return out;
}

async function hydrateGameArtworks(games) {
  const artworkAppIdByGameId = new Map();

  // 1. Collect Steam AppIDs for Steam games + strictly search Steam Store for non-Steam games lacking artwork
  const searchTasks = [];
  for (const game of games) {
    if (game.steamAppId) {
      artworkAppIdByGameId.set(game.id, game.steamAppId);
    } else if (!game.coverUrl) {
      searchTasks.push(
        lookupSteamStoreAppId(game.title).then((matchedId) => {
          if (matchedId) artworkAppIdByGameId.set(game.id, matchedId);
        })
      );
    }
  }
  if (searchTasks.length > 0) {
    await Promise.all(searchTasks);
  }

  // 2. Single batch call to IStoreBrowseService to get exact hashed 2025/2026 official Steam CDN assets
  const assetMap = await batchFetchSteamAssets(Array.from(artworkAppIdByGameId.values()));

  for (const game of games) {
    const matchedId = artworkAppIdByGameId.get(game.id);
    if (!matchedId) continue;
    const assets = assetMap.get(matchedId);
    if (!assets) continue;
    if (assets.iconUrl && !game.iconUrl) game.iconUrl = assets.iconUrl;
    game.coverUrl = assets.coverUrl || game.coverUrl;
    game.coverFallbackUrl = assets.coverFallbackUrl || game.coverFallbackUrl;
    game.heroUrl = assets.heroUrl || game.heroUrl;
    game.logoUrl = assets.logoUrl || game.logoUrl;
  }

  // 3. Keyless IGDB/Backloggd fallback for any non-Steam game still missing cover or hero artwork!
  const missingArtGames = games.filter((g) => !g.coverUrl || !g.heroUrl);
  if (missingArtGames.length > 0) {
    await Promise.all(
      missingArtGames.slice(0, 12).map(async (game) => {
        try {
          const bg = await fetchBackloggdForTitle(game.title);
          if (!bg) return;
          if (!game.coverUrl && bg.coverUrl) game.coverUrl = bg.coverUrl;
          if (!game.heroUrl && bg.heroUrl) game.heroUrl = bg.heroUrl;
          if (!game.iconUrl && bg.iconUrl) game.iconUrl = bg.iconUrl;
        } catch {
          // ignore
        }
      })
    );
  }
}

async function scanInstalledPcGames(opts = {}) {
  const t0 = Date.now();
  const steam = scanSteamGames();
  const epic = scanEpicGames();
  const gog = scanGogGames();
  const riot = scanRiotGames();
  const rockstar = scanRockstarGames();
  const ubisoft = scanUbisoftGames();
  const xbox = scanXboxGames();
  const local = scanLocalGamesDirectories();

  // Deduplicate by normalized title (preferring official storefront entries over local folder scans)
  const ordered = [
    ...steam.games,
    ...epic,
    ...gog,
    ...riot,
    ...rockstar,
    ...ubisoft,
    ...xbox,
    ...local,
  ];
  const deduped = [];
  const seenTitles = new Set();

  for (const g of ordered) {
    const key = normalizeTitle(g.title);
    if (!key || seenTitles.has(key)) continue;
    seenTitles.add(key);
    deduped.push(g);
  }

  if (!opts.skipArtworkHydration) {
    await hydrateGameArtworks(deduped);
  }

  deduped.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }));

  return {
    scannedAt: new Date().toISOString(),
    durationMs: Date.now() - t0,
    steamLibrariesFound: steam.libraries,
    counts: {
      steam: deduped.filter((g) => g.platform === 'steam').length,
      epic: deduped.filter((g) => g.platform === 'epic').length,
      gog: deduped.filter((g) => g.platform === 'gog').length,
      riot: deduped.filter((g) => g.platform === 'riot').length,
      rockstar: deduped.filter((g) => g.platform === 'rockstar').length,
      xbox: deduped.filter((g) => g.platform === 'xbox').length,
      ubisoft: deduped.filter((g) => g.platform === 'ubisoft').length,
      ea: deduped.filter((g) => g.platform === 'ea').length,
      local: deduped.filter((g) => g.platform === 'local').length,
      emulator: 0,
    },
    games: deduped,
  };
}

function launchPcGame(payload) {
  try {
    if (payload.platform === 'steam' && payload.steamAppId && /^\d+$/.test(payload.steamAppId)) {
      const protocolUri =
        payload.action === 'install'
          ? `steam://install/${payload.steamAppId}`
          : `steam://rungameid/${payload.steamAppId}`;
      spawn('cmd.exe', ['/c', 'start', '', protocolUri], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      }).unref();
      return {
        ok: true,
        message:
          payload.action === 'install'
            ? `Opening Steam Install for App ${payload.steamAppId}`
            : `Launching Steam App ${payload.steamAppId}`,
      };
    }
    if (payload.platform === 'epic' && payload.epicAppName && /^[a-zA-Z0-9._-]+$/.test(payload.epicAppName)) {
      spawn(
        'cmd.exe',
        ['/c', 'start', '', `com.epicgames.launcher://apps/${payload.epicAppName}?action=launch&silent=true`],
        { detached: true, stdio: 'ignore', windowsHide: true }
      ).unref();
      return { ok: true, message: `Launching Epic App ${payload.epicAppName}` };
    }
    if (
      payload.platform === 'riot' &&
      payload.riotClientExe &&
      payload.riotProduct &&
      fs.existsSync(payload.riotClientExe)
    ) {
      spawn(
        payload.riotClientExe,
        [`--launch-product=${payload.riotProduct}`, '--launch-patchline=live'],
        { detached: true, stdio: 'ignore' }
      ).unref();
      return { ok: true, message: `Launching ${payload.riotProduct} via Riot Client` };
    }
    if (payload.executablePath && fs.existsSync(payload.executablePath)) {
      const ext = path.extname(payload.executablePath).toLowerCase();
      if (['.exe', '.lnk', '.bat'].includes(ext)) {
        spawn(payload.executablePath, [], {
          cwd: path.dirname(payload.executablePath),
          detached: true,
          stdio: 'ignore',
        }).unref();
        return { ok: true, message: `Launched ${path.basename(payload.executablePath)}` };
      }
    }
    return { ok: false, message: 'No valid launch target found for this game.' };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : 'Launch failed' };
  }
}

function formatUnlockDate(unixSec) {
  if (!unixSec || unixSec <= 0) return undefined;
  const d = new Date(unixSec * 1000);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yy = String(d.getFullYear()).slice(-2);
  return `${dd}.${mm}.${yy}`;
}

async function fetchGlobalRarityMap(appId) {
  const pctMap = new Map();
  try {
    const res = await fetch(
      `https://api.steampowered.com/ISteamUserStats/GetGlobalAchievementPercentagesForApp/v2/?gameid=${appId}`,
      { headers: { 'User-Agent': 'KOMA-Launcher/0.2' } }
    );
    if (res.ok) {
      const json = await res.json();
      for (const row of json?.achievementpercentages?.achievements || []) {
        if (row?.name) {
          pctMap.set(String(row.name).toLowerCase(), Math.round(Number(row.percent || 0) * 10) / 10);
        }
      }
    }
  } catch {
    // ignore
  }
  return pctMap;
}

function parseSteamProfileAchievementsXml(xml, appId, pctMap) {
  const items = [];
  const achRegex = /<achievement\s+closed="([01])">([\s\S]*?)<\/achievement>/g;
  const tag = (body, name) => {
    const m = body.match(
      new RegExp(`<${name}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?<\\/${name}>`, 'i')
    );
    return m ? m[1].trim() : '';
  };

  let m;
  let unlockedCount = 0;
  while ((m = achRegex.exec(xml)) !== null) {
    const unlocked = m[1] === '1';
    if (unlocked) unlockedCount++;
    const body = m[2];
    const apiName = tag(body, 'apiname');
    const name = tag(body, 'name');
    const description = tag(body, 'description');
    const iconClosed = tag(body, 'iconClosed');
    const iconOpen = tag(body, 'iconOpen');
    const unlockTs = Number(tag(body, 'unlockTimestamp') || 0);
    if (!name) continue;

    items.push({
      id: `${appId}-${apiName || items.length}`,
      name,
      description,
      iconUrl: iconClosed || iconOpen,
      lockedIconUrl: iconOpen || iconClosed,
      unlocked,
      unlockedAt: unlocked ? formatUnlockDate(unlockTs) : undefined,
      unlockTimestamp: unlockTs,
      globalRarityPercent: pctMap.has(apiName.toLowerCase()) ? pctMap.get(apiName.toLowerCase()) : 0,
    });
  }

  return { unlockedCount, totalCount: items.length, items };
}

function sortAchievementsForDisplay(items) {
  // Unlocked achievements first (rarest & most prestigious on top), then locked achievements
  items.sort((a, b) => {
    if (a.unlocked !== b.unlocked) return a.unlocked ? -1 : 1;
    const ra = a.globalRarityPercent > 0 ? a.globalRarityPercent : 999;
    const rb = b.globalRarityPercent > 0 ? b.globalRarityPercent : 999;
    return ra - rb;
  });
  return items;
}

const steamAchCache = new Map();

const steamAchSummaryCache = new Map();

/**
 * Ultra-lightweight 1-request Steam achievement counter for bulk library 100% Platinum detection.
 * Uses ONLY ISteamUserStats/GetPlayerAchievements/v1/ (no schema/rarity fetches) with 429 retry,
 * so even 150+ played Steam games sync in ~2-4 seconds without hitting Steam rate limits.
 */
async function fetchSteamAchievementSummaryForApp(appId, opts = {}) {
  if (!appId || !/^\d+$/.test(String(appId))) {
    return { unlockedCount: 0, totalCount: 0, items: [], personalSynced: false };
  }
  const key = String(appId);
  const steamId64 = String(opts.steamId64 || '').trim();
  const steamApiKey = String(opts.steamApiKey || '').trim();
  const force = Boolean(opts.force);
  const fullCacheKey = `${key}:${steamId64}:${steamApiKey ? 'api' : 'pub'}`;

  // Reuse full detailed cache if already fetched for this game
  if (!force && steamAchCache.has(fullCacheKey)) {
    return steamAchCache.get(fullCacheKey);
  }
  if (!force && steamAchSummaryCache.has(fullCacheKey)) {
    return steamAchSummaryCache.get(fullCacheKey);
  }

  // 1. Official Steam Web API — single lightweight call!
  if (steamApiKey && /^\d{17}$/.test(steamId64)) {
    const url = `https://api.steampowered.com/ISteamUserStats/GetPlayerAchievements/v1/?key=${encodeURIComponent(
      steamApiKey
    )}&steamid=${steamId64}&appid=${key}&l=english`;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(url);
        if (res.status === 429 && attempt === 0) {
          await new Promise((r) => setTimeout(r, 900));
          continue;
        }
        if (res.status === 400) {
          // 400 = Game has no achievements on Steam (expected for games without stats)
          const empty = { unlockedCount: 0, totalCount: 0, items: [], personalSynced: true };
          steamAchSummaryCache.set(fullCacheKey, empty);
          return empty;
        }
        if (res.ok) {
          const json = await res.json();
          const list = json?.playerstats?.achievements;
          if (Array.isArray(list) && list.length > 0) {
            let unlockedCount = 0;
            for (const p of list) {
              if (p?.achieved === 1) unlockedCount++;
            }
            const summary = {
              unlockedCount,
              totalCount: list.length,
              items: [],
              personalSynced: true,
            };
            steamAchSummaryCache.set(fullCacheKey, summary);
            return summary;
          }
          const empty = { unlockedCount: 0, totalCount: 0, items: [], personalSynced: true };
          steamAchSummaryCache.set(fullCacheKey, empty);
          return empty;
        }
      } catch {
        if (attempt === 0) await new Promise((r) => setTimeout(r, 400));
      }
    }
  }

  // 2. Fallback to public Steam profile XML (no API key required)
  const candidateSteamIds = [];
  if (/^\d{17}$/.test(steamId64)) candidateSteamIds.push(steamId64);
  for (const u of getLocalSteamUsers()) {
    if (!candidateSteamIds.includes(u.steamId64)) candidateSteamIds.push(u.steamId64);
  }
  for (const sid of candidateSteamIds) {
    try {
      const xmlRes = await fetch(
        `https://steamcommunity.com/profiles/${sid}/stats/appid/${key}/achievements/?xml=1`
      );
      if (!xmlRes.ok) continue;
      const xml = await xmlRes.text();
      if (!xml || !xml.includes('<achievement')) continue;
      const parsed = parseSteamProfileAchievementsXml(xml, key, new Map());
      if (parsed.totalCount > 0) {
        const summary = {
          unlockedCount: parsed.unlockedCount,
          totalCount: parsed.totalCount,
          items: [],
          personalSynced: true,
        };
        steamAchSummaryCache.set(fullCacheKey, summary);
        return summary;
      }
    } catch {
      // try next candidate
    }
  }

  return { unlockedCount: 0, totalCount: 0, items: [], personalSynced: false };
}

async function fetchSteamAchievementsForApp(appId, opts = {}) {
  if (!appId || !/^\d+$/.test(String(appId))) {
    return { unlockedCount: 0, totalCount: 0, items: [], personalSynced: false };
  }
  const key = String(appId);
  const steamId64 = String(opts.steamId64 || '').trim();
  const steamApiKey = String(opts.steamApiKey || '').trim();
  const force = Boolean(opts.force);
  const cacheKey = `${key}:${steamId64}:${steamApiKey ? 'api' : 'pub'}`;

  if (!force && steamAchCache.has(cacheKey)) {
    return steamAchCache.get(cacheKey);
  }

  const pctMap = await fetchGlobalRarityMap(key);

  // 1. Official Steam Web API (if user provided Steam Web API Key + SteamID64)
  if (steamApiKey && /^\d{17}$/.test(steamId64)) {
    try {
      const [playerRes, schemaRes] = await Promise.all([
        fetch(
          `https://api.steampowered.com/ISteamUserStats/GetPlayerAchievements/v1/?key=${encodeURIComponent(
            steamApiKey
          )}&steamid=${steamId64}&appid=${key}&l=english`
        ),
        fetch(
          `https://api.steampowered.com/ISteamUserStats/GetSchemaForGame/v2/?key=${encodeURIComponent(
            steamApiKey
          )}&appid=${key}&l=english`
        ),
      ]);

      if (playerRes.ok && schemaRes.ok) {
        const playerJson = await playerRes.json();
        const schemaJson = await schemaRes.json();
        const playerList = playerJson?.playerstats?.achievements;
        const schemaList = schemaJson?.game?.availableGameStats?.achievements;

        if (Array.isArray(playerList) && Array.isArray(schemaList) && schemaList.length > 0) {
          const playerMap = new Map();
          for (const p of playerList) {
            playerMap.set(p.apiname, p);
          }

          let unlockedCount = 0;
          const items = schemaList.map((s) => {
            const p = playerMap.get(s.name);
            const unlocked = Boolean(p?.achieved === 1);
            if (unlocked) unlockedCount++;
            return {
              id: `${key}-${s.name}`,
              name: s.displayName || s.name,
              description: s.description || '',
              iconUrl: s.icon || '',
              lockedIconUrl: s.icongray || s.icon || '',
              unlocked,
              unlockedAt: unlocked ? formatUnlockDate(Number(p?.unlocktime || 0)) : undefined,
              unlockTimestamp: unlocked ? Number(p?.unlocktime || 0) : 0,
              globalRarityPercent: pctMap.has(String(s.name).toLowerCase()) ? pctMap.get(String(s.name).toLowerCase()) : 0,
            };
          });

          const result = {
            unlockedCount,
            totalCount: items.length,
            items: sortAchievementsForDisplay(items),
            personalSynced: true,
          };
          steamAchCache.set(cacheKey, result);
          return result;
        }
      }
    } catch {
      // fall through to public XML
    }
  }

  // 2. Keyless Public Steam Profile XML (tries configured SteamID64, then auto-detected local Steam accounts)
  const candidateSteamIds = [];
  if (/^\d{17}$/.test(steamId64)) candidateSteamIds.push(steamId64);
  for (const u of getLocalSteamUsers()) {
    if (!candidateSteamIds.includes(u.steamId64)) candidateSteamIds.push(u.steamId64);
  }

  let bestPublic = null;
  for (const sid of candidateSteamIds) {
    try {
      const xmlRes = await fetch(
        `https://steamcommunity.com/profiles/${sid}/stats/${key}/?xml=1`,
        { headers: { 'User-Agent': 'KOMA-Launcher/0.2' } }
      );
      if (!xmlRes.ok) continue;
      const xml = await xmlRes.text();
      if (!xml.includes('<achievement ')) continue;

      const parsed = parseSteamProfileAchievementsXml(xml, key, pctMap);
      if (parsed.totalCount > 0) {
        if (!bestPublic || parsed.unlockedCount > bestPublic.unlockedCount) {
          bestPublic = {
            unlockedCount: parsed.unlockedCount,
            totalCount: parsed.totalCount,
            items: sortAchievementsForDisplay(parsed.items),
            personalSynced: true,
          };
        }
        if (parsed.unlockedCount > 0) break;
      }
    } catch {
      // continue to next account
    }
  }

  if (bestPublic) {
    steamAchCache.set(cacheKey, bestPublic);
    return bestPublic;
  }

  // 3. Global Steam SSR fallback (shows real Steam CDN icons & global rarity even if profile is private)
  try {
    const htmlRes = await fetch(
      `https://steamcommunity.com/stats/${key}/achievements/?l=english`,
      { headers: { 'User-Agent': 'KOMA-Launcher/0.2' } }
    );
    const items = [];
    if (htmlRes.ok) {
      const html = await htmlRes.text();
      const entryRegex =
        /\\"api_name\\":\\"([^\\"]+)\\",\\"name\\":\\"((?:\\\\.|[^\\"])+)\\"[\s\S]{0,600}?\\"icon_achieved\\":\\"([^\\"]+)\\",\\"icon_unachieved\\":\\"([^\\"]+)\\"/g;
      let m;
      const seen = new Set();
      while ((m = entryRegex.exec(html)) !== null) {
        const apiName = m[1];
        if (seen.has(apiName)) continue;
        seen.add(apiName);
        items.push({
          id: `${key}-${apiName}`,
          name: m[2].replace(/\\\\"/g, '"').replace(/\\\\'/g, "'"),
          description: '',
          iconUrl: `https://cdn.fastly.steamstatic.com/steamcommunity/public/images/apps/${key}/${m[3]}`,
          lockedIconUrl: `https://cdn.fastly.steamstatic.com/steamcommunity/public/images/apps/${key}/${m[4]}`,
          unlocked: false,
          globalRarityPercent: pctMap.has(apiName.toLowerCase()) ? pctMap.get(apiName.toLowerCase()) : 0,
        });
      }
    }

    const result = {
      unlockedCount: 0,
      totalCount: items.length || pctMap.size,
      items: sortAchievementsForDisplay(items),
      personalSynced: false,
    };
    if (result.items.length > 0) {
      steamAchCache.set(cacheKey, result);
    }
    return result;
  } catch {
    return { unlockedCount: 0, totalCount: 0, items: [], personalSynced: false };
  }
}

async function syncSteamAccount(opts = {}) {
  const localUsers = getLocalSteamUsers();
  const steamId64 = String(opts.steamId64 || localUsers[0]?.steamId64 || '').trim();
  const steamApiKey = String(opts.steamApiKey || '').trim();
  const installedAppIds = Array.isArray(opts.installedAppIds) ? opts.installedAppIds : [];
  const installedSet = new Set(installedAppIds.map((id) => String(id)));
  const includeUninstalled = opts.includeUninstalled !== false;

  const playtimeByAppId = {};
  const achievementsByAppId = {};
  const ownedGames = [];
  let profile = null;
  let source = 'local-public';
  let error = null;

  // Seed playtime from local Steam localconfig.vdf first (always works offline/keyless!)
  const localPlaytime = readLocalSteamPlaytimeMap();
  for (const [appId, info] of localPlaytime.entries()) {
    playtimeByAppId[appId] = {
      playtimeHours: info.playtimeHours,
      lastPlayedTimestamp: info.lastPlayedTimestamp,
    };
  }

  // If official Steam Web API key + SteamID64 provided -> fetch full live profile + ENTIRE owned Steam library
  if (steamApiKey && /^\d{17}$/.test(steamId64)) {
    try {
      const [summaryRes, ownedRes] = await Promise.all([
        fetch(
          `https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/?key=${encodeURIComponent(
            steamApiKey
          )}&steamids=${steamId64}`
        ),
        fetch(
          `https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/?key=${encodeURIComponent(
            steamApiKey
          )}&steamid=${steamId64}&include_appinfo=1&include_played_free_games=1`
        ),
      ]);

      if (summaryRes.status === 403 || ownedRes.status === 403) {
        error = 'Clé Steam Web API invalide (403 Forbidden).';
      } else {
        if (summaryRes.ok) {
          const sJson = await summaryRes.json();
          const player = sJson?.response?.players?.[0];
          if (player) {
            profile = {
              steamId64: player.steamid,
              personaName: player.personaname,
              avatarUrl: player.avatarfull || player.avatarmedium || '',
              profileUrl: player.profileurl || '',
            };
          }
        }

        if (ownedRes.ok) {
          const oJson = await ownedRes.json();
          const rawOwned = oJson?.response?.games || [];

          for (const g of rawOwned) {
            const id = String(g.appid);
            const name = String(g.name || '').trim();
            if (!name) continue;
            const lowerName = name.toLowerCase();
            if (IGNORED_STEAM_KEYWORDS.some((kw) => lowerName.includes(kw))) continue;

            const hours = Math.round((Number(g.playtime_forever || 0) / 60) * 10) / 10;
            const lastPlayed = Number(g.rtime_last_played || 0);
            const iconUrl = g.img_icon_url
              ? `https://cdn.fastly.steamstatic.com/steamcommunity/public/images/apps/${id}/${g.img_icon_url}.jpg`
              : '';

            playtimeByAppId[id] = {
              playtimeHours: hours,
              lastPlayedTimestamp:
                lastPlayed > 0 ? lastPlayed : playtimeByAppId[id]?.lastPlayedTimestamp,
              iconUrl,
            };

            if (includeUninstalled && !installedSet.has(id)) {
              const cdnBase = `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${id}`;
              ownedGames.push({
                id: `steam-${id}`,
                title: name,
                platform: 'steam',
                steamAppId: id,
                installed: false,
                source: 'scanned',
                iconUrl,
                coverUrl: `${cdnBase}/library_600x900_2x.jpg`,
                coverFallbackUrl: `${cdnBase}/header.jpg`,
                heroUrl: `${cdnBase}/library_hero_2x.jpg`,
                heroFallbackUrl: `${cdnBase}/library_hero.jpg`,
                logoUrl: `${cdnBase}/logo_2x.png`,
                playtimeHours: hours,
                avgSessionMinutes: 0,
                lastPlayedTimestamp: lastPlayed > 0 ? lastPlayed : undefined,
                lastPlayedLabel: formatLastPlayed(lastPlayed),
                sessions: [],
              });
            }
          }

          // Only hydrate 2025/2026 hashed Steam CDN assets synchronously if NOT in fastMode
          if (!opts.fastMode && ownedGames.length > 0) {
            const priorityIds = [...ownedGames]
              .sort(
                (a, b) =>
                  (b.lastPlayedTimestamp || 0) - (a.lastPlayedTimestamp || 0) ||
                  b.playtimeHours - a.playtimeHours
              )
              .slice(0, 80)
              .map((g) => g.steamAppId);
            const assetMap = await batchFetchSteamAssets(priorityIds);
            for (const g of ownedGames) {
              const assets = assetMap.get(g.steamAppId);
              if (!assets) continue;
              if (!g.iconUrl && assets.iconUrl) g.iconUrl = assets.iconUrl;
              g.coverUrl = assets.coverUrl || g.coverUrl;
              g.coverFallbackUrl = assets.coverFallbackUrl || g.coverFallbackUrl;
              g.heroUrl = assets.heroUrl || g.heroUrl;
              g.logoUrl = assets.logoUrl || g.logoUrl;
            }
          }

          if (rawOwned.length > 0 || profile) {
            source = 'steam-web-api';
          }
        }
      }
    } catch (err) {
      error = err instanceof Error ? err.message : 'Erreur réseau Steam Web API';
    }
  }

  // Skip slow per-game achievements fetch in fastMode (those run silently in background after UI is visible!)
  if (!opts.fastMode) {
    // Sync EVERY played Steam game (even uninstalled & short indie platinums — NO top-24 cap!)
    const playedOwnedAppIds =
      source === 'steam-web-api'
        ? [...ownedGames]
            .filter((g) => g.playtimeHours > 0 && g.steamAppId)
            .sort((a, b) => b.playtimeHours - a.playtimeHours)
            .map((g) => g.steamAppId)
        : [];

    const uniqueApps = Array.from(
      new Set(
        [...installedAppIds, ...playedOwnedAppIds].filter((id) => /^\d+$/.test(String(id)))
      )
    );

    // Lightweight 1-call summary per game in batches of 8 with gentle pacing to avoid Steam 429s
    for (let i = 0; i < uniqueApps.length; i += 8) {
      const batch = uniqueApps.slice(i, i + 8);
      await Promise.all(
        batch.map(async (appId) => {
          const ach = await fetchSteamAchievementSummaryForApp(appId, {
            steamId64,
            steamApiKey,
            force: Boolean(opts.force),
          });
          if (ach.totalCount > 0) {
            achievementsByAppId[appId] = ach;
          }
        })
      );
      if (i + 8 < uniqueApps.length) {
        await new Promise((r) => setTimeout(r, 60));
      }
    }
  }

  return {
    ok: !error,
    source,
    steamId64,
    localUsers,
    profile,
    playtimeByAppId,
    achievementsByAppId,
    ownedGames,
    syncedAt: new Date().toISOString(),
    error,
  };
}

const backloggdCache = new Map();

function formatRatingsCount(count) {
  if (!count || count <= 0) return 'Backloggd';
  if (count >= 1000) {
    return `${(count / 1000).toFixed(1).replace('.', ',')}k ratings`;
  }
  return `${count} ratings`;
}

function cleanTitleForBackloggd(title) {
  return String(title || '')
    .replace(/[™®©]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function toBackloggdSlug(title) {
  return cleanTitleForBackloggd(title)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

async function fetchBackloggdPageBySlug(slug) {
  const url = `https://backloggd.com/games/${slug}/`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'KOMA-Launcher/0.2' },
    redirect: 'follow',
  });
  if (!res.ok) return null;
  const html = await res.text();

  const valMatch = html.match(/"ratingValue"\s*:\s*"([0-9.]+)"/);
  const countMatch = html.match(/"ratingCount"\s*:\s*"(\d+)"/);
  const ratingValue = valMatch ? Number(valMatch[1]) : 0;
  const ratingCount = countMatch ? Number(countMatch[1]) : 0;

  // Parse all 10 exact histogram bars (0.5★ -> 5.0★)
  const starsOrder = ['0.5', '1.0', '1.5', '2.0', '2.5', '3.0', '3.5', '4.0', '4.5', '5.0'];
  const rawBars = new Map();
  const barRegex = /data-tippy-content="(\d+)\s*\|\s*(0\.5|1\.0|1\.5|2\.0|2\.5|3\.0|3\.5|4\.0|4\.5|5\.0)\s*★/g;
  let m;
  while ((m = barRegex.exec(html)) !== null) {
    rawBars.set(m[2], Number(m[1]));
  }

  let distribution = [8, 12, 16, 24, 34, 48, 66, 84, 92, 76];
  if (rawBars.size >= 5) {
    const counts = starsOrder.map((s) => rawBars.get(s) || 0);
    const maxVal = Math.max(1, ...counts);
    distribution = counts.map((c) => Math.max(6, Math.round((c / maxVal) * 100)));
  }

  // Also extract official IGDB HD Cover (2:3) + Hero (16:9 1080p_2x) directly from the page!
  const igdbRaw = Array.from(
    new Set(html.match(/images\.igdb\.com\/igdb\/image\/upload\/[a-zA-Z0-9_\/.-]+/g) || [])
  );
  const coverMatch =
    igdbRaw.find((u) => u.includes('/t_cover_big_2x/')) ||
    igdbRaw.find((u) => u.includes('/t_cover_big/'));
  const heroMatch =
    igdbRaw.find((u) => u.includes('/t_1080p_2x/')) ||
    igdbRaw.find((u) => u.includes('/t_1080p/')) ||
    igdbRaw.find((u) => u.includes('/t_screenshot_huge/')) ||
    igdbRaw.find((u) => u.includes('/t_screenshot_med/'));

  const coverUrl = coverMatch ? `https://${coverMatch}` : '';
  const heroUrl = heroMatch
    ? `https://${heroMatch.replace('/t_screenshot_med/', '/t_1080p_2x/')}`
    : '';
  const iconUrl = coverMatch
    ? `https://${coverMatch.replace(/\/t_cover_big(?:_2x)?\//, '/t_cover_small_2x/')}`
    : '';

  return {
    rating: ratingValue > 0 ? Math.round(ratingValue * 10) / 10 : 0,
    ratingCount,
    ratingsCountLabel: formatRatingsCount(ratingCount),
    distribution,
    url: res.url || url,
    coverUrl,
    heroUrl,
    iconUrl,
  };
}

async function fetchBackloggdForTitle(title) {
  const cleaned = cleanTitleForBackloggd(title);
  if (!cleaned) return null;
  const cacheKey = cleaned.toLowerCase();
  if (backloggdCache.has(cacheKey)) {
    return backloggdCache.get(cacheKey);
  }

  const candidateSlugs = [];
  const addSlug = (s) => {
    if (s && !candidateSlugs.includes(s)) candidateSlugs.push(s);
  };

  // 1. Direct slug + base title without edition suffixes ("Enhanced", "Definitive Edition", etc.)
  const stripped = cleaned
    .replace(/\b(enhanced|definitive edition|game of the year edition|goty|remastered|complete edition)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  // 2. Query official Backloggd autocomplete JSON for exact slug discovery
  const queries = [cleaned];
  if (stripped && stripped.toLowerCase() !== cleaned.toLowerCase()) {
    queries.push(stripped);
  }

  for (const q of queries) {
    try {
      const acRes = await fetch(
        `https://backloggd.com/autocomplete.json?query=${encodeURIComponent(q)}`,
        { headers: { 'User-Agent': 'KOMA-Launcher/0.2' } }
      );
      if (acRes.ok) {
        const json = await acRes.json();
        const suggestions = Array.isArray(json?.suggestions) ? json.suggestions : [];
        const normQ = normalizeTitle(q);
        // Prefer exact title matches that are not season/bundle/DLC entries
        const exact = suggestions.filter(
          (s) =>
            s?.data?.slug &&
            normalizeTitle(s.data.title || s.value) === normQ &&
            !/season|bundle|pack|dlc|collection/i.test(s.data.slug)
        );
        for (const item of exact.slice(0, 3)) addSlug(item.data.slug);
        if (exact.length === 0 && suggestions[0]?.data?.slug) {
          addSlug(suggestions[0].data.slug);
        }
      }
    } catch {
      // ignore autocomplete error
    }
  }

  addSlug(toBackloggdSlug(cleaned));
  if (stripped) addSlug(toBackloggdSlug(stripped));

  // 3. Fetch up to 3 candidate slugs and pick the one with the highest real ratingCount
  let best = null;
  for (const slug of candidateSlugs.slice(0, 3)) {
    try {
      const page = await fetchBackloggdPageBySlug(slug);
      if (!page) continue;
      if (!best || page.ratingCount > best.ratingCount) {
        best = page;
      }
      if (page.rating > 0 && page.ratingCount >= 50) break;
    } catch {
      // try next slug
    }
  }

  if (best) {
    backloggdCache.set(cacheKey, best);
    return best;
  }

  const fallback = {
    rating: 0,
    ratingCount: 0,
    ratingsCountLabel: 'Non noté',
    distribution: [8, 10, 12, 14, 16, 18, 20, 22, 24, 26],
    url: `https://backloggd.com/search/games/${encodeURIComponent(cleaned)}/`,
    coverUrl: '',
    heroUrl: '',
    iconUrl: '',
  };
  backloggdCache.set(cacheKey, fallback);
  return fallback;
}

// --- SteamGridDB Official API v2 + Automatic Multi-Source Artwork Resolver ---
async function sgdbGetJson(endpoint, apiKey) {
  const res = await fetch(`https://www.steamgriddb.com/api/v2${endpoint}`, {
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'User-Agent': 'KOMA-Launcher/0.3',
    },
  });
  if (!res.ok) {
    if (res.status === 401 || res.status === 403) {
      throw new Error('SGDB_AUTH_INVALID');
    }
    return null;
  }
  const json = await res.json();
  return json?.success ? json.data : null;
}

async function fetchSteamGridDbAssets(title, opts = {}) {
  const apiKey = String(opts.steamGridDbApiKey || '').trim();
  if (!apiKey) return null;

  const steamAppId = opts.steamAppId ? String(opts.steamAppId).trim() : '';
  const cleaned = cleanTitleForBackloggd(title);
  let sgdbGameId = null;

  if (steamAppId && /^\d+$/.test(steamAppId)) {
    const bySteam = await sgdbGetJson(`/games/steam/${steamAppId}`, apiKey);
    if (bySteam?.id) sgdbGameId = bySteam.id;
  }

  if (!sgdbGameId && cleaned) {
    const matches = await sgdbGetJson(
      `/search/autocomplete/${encodeURIComponent(cleaned)}`,
      apiKey
    );
    if (Array.isArray(matches) && matches.length > 0) {
      const norm = normalizeTitle(cleaned);
      const exact = matches.find((m) => normalizeTitle(m.name) === norm);
      sgdbGameId = (exact || matches[0]).id;
    }
  }

  if (!sgdbGameId) return null;

  const [grids, heroes, icons, logos] = await Promise.all([
    sgdbGetJson(`/grids/game/${sgdbGameId}?dimensions=600x900&nsfw=false&epilepsy=false`, apiKey),
    sgdbGetJson(`/heroes/game/${sgdbGameId}?nsfw=false&epilepsy=false`, apiKey),
    sgdbGetJson(`/icons/game/${sgdbGameId}?nsfw=false&epilepsy=false`, apiKey),
    sgdbGetJson(`/logos/game/${sgdbGameId}?nsfw=false&epilepsy=false`, apiKey),
  ]);

  const mapItems = (arr) =>
    Array.isArray(arr)
      ? arr
          .filter((x) => x?.url)
          .slice(0, 12)
          .map((x) => ({
            id: String(x.id || ''),
            url: x.url,
            thumb: x.thumb || x.url,
            width: x.width || 0,
            height: x.height || 0,
          }))
      : [];

  const gridList = mapItems(grids);
  const heroList = mapItems(heroes);
  const iconList = mapItems(icons);
  const logoList = mapItems(logos);

  return {
    source: 'steamgriddb',
    sgdbGameId,
    coverUrl: gridList[0]?.url || '',
    heroUrl: heroList[0]?.url || '',
    iconUrl: iconList[0]?.url || '',
    logoUrl: logoList[0]?.url || '',
    options: {
      grids: gridList,
      heroes: heroList,
      icons: iconList,
      logos: logoList,
    },
  };
}

async function autoFetchGameArtworks(payload = {}) {
  const title = String(payload.title || '').trim();
  if (!title) {
    return {
      ok: false,
      source: 'none',
      error: 'Titre manquant',
      coverUrl: '',
      heroUrl: '',
      iconUrl: '',
      logoUrl: '',
      options: { grids: [], heroes: [], icons: [], logos: [] },
    };
  }

  let coverUrl = '';
  let heroUrl = '';
  let iconUrl = '';
  let logoUrl = '';
  let source = 'none';
  let authError = '';
  let options = { grids: [], heroes: [], icons: [], logos: [] };

  // 1. Official SteamGridDB API v2 (when user has configured their free SteamGridDB API Key)
  if (payload.steamGridDbApiKey) {
    try {
      const sgdb = await fetchSteamGridDbAssets(title, {
        steamAppId: payload.steamAppId,
        steamGridDbApiKey: payload.steamGridDbApiKey,
      });
      if (sgdb) {
        coverUrl = sgdb.coverUrl || '';
        heroUrl = sgdb.heroUrl || '';
        iconUrl = sgdb.iconUrl || '';
        logoUrl = sgdb.logoUrl || '';
        options = sgdb.options;
        if (coverUrl || heroUrl || iconUrl || logoUrl) {
          source = 'steamgriddb';
        }
      }
    } catch (err) {
      if (err && err.message === 'SGDB_AUTH_INVALID') {
        authError = 'Clé API SteamGridDB invalide';
      }
    }
  }

  // 2. Steam Store official assets fallback (keyless — covers all PC games on Steam)
  if (!coverUrl || !heroUrl || !logoUrl || !iconUrl) {
    try {
      const steamId = payload.steamAppId || (await lookupSteamStoreAppId(title));
      if (steamId) {
        const assetMap = await batchFetchSteamAssets([steamId]);
        const st = assetMap.get(String(steamId));
        if (st) {
          if (!coverUrl && st.coverUrl) coverUrl = st.coverUrl;
          if (!heroUrl && st.heroUrl) heroUrl = st.heroUrl;
          if (!iconUrl && st.iconUrl) iconUrl = st.iconUrl;
          if (!logoUrl && st.logoUrl) logoUrl = st.logoUrl;
          if (source === 'none' && (coverUrl || heroUrl)) source = 'steam';
        }
      }
    } catch {
      // ignore
    }
  }

  // 3. Keyless IGDB / Backloggd official HD artwork fallback (covers ALL console, local & non-Steam games like Astro Bot!)
  if (!coverUrl || !heroUrl || !iconUrl) {
    try {
      const bg = await fetchBackloggdForTitle(title);
      if (bg) {
        if (!coverUrl && bg.coverUrl) coverUrl = bg.coverUrl;
        if (!heroUrl && bg.heroUrl) heroUrl = bg.heroUrl;
        if (!iconUrl && bg.iconUrl) iconUrl = bg.iconUrl;
        if (source === 'none' && (coverUrl || heroUrl)) source = 'igdb';
      }
    } catch {
      // ignore
    }
  }

  const foundAny = Boolean(coverUrl || heroUrl || iconUrl || logoUrl);
  return {
    ok: foundAny,
    source,
    error: foundAny ? authError : authError || 'Aucun artwork trouvé automatiquement',
    coverUrl,
    heroUrl,
    iconUrl,
    logoUrl,
    options,
  };
}

// --- Live HowLongToBeat API Lookup (for all solo/story games!) ---
const hltbCache = new Map();

async function fetchHltbForGame(payload = {}) {
  const title = String(payload.title || '').trim();
  let appId = payload.steamAppId ? String(payload.steamAppId).trim() : '';
  const cacheKey = appId ? `steam:${appId}` : `title:${title.toLowerCase()}`;

  if (hltbCache.has(cacheKey)) {
    return hltbCache.get(cacheKey);
  }

  try {
    if (!appId && title) {
      const matched = await lookupSteamStoreAppId(title);
      if (matched) appId = String(matched);
    }

    if (appId && /^\d+$/.test(appId)) {
      const res = await fetch(`https://hltbapi.codepotatoes.de/steam/${appId}`, {
        headers: { 'User-Agent': 'KOMA-Launcher/0.3' },
      });
      if (res.ok) {
        const json = await res.json();
        const avg = Math.round(Number(json?.mainStoryWithExtras || json?.mainStory || 0));
        const comp = Math.round(Number(json?.completionist || 0));
        if (avg > 0 || comp > 0) {
          const result = {
            averageHours: avg > 0 ? avg : comp,
            completionistHours: comp > 0 ? comp : avg,
          };
          hltbCache.set(cacheKey, result);
          return result;
        }
      }
    }
  } catch {
    // ignore network error
  }

  hltbCache.set(cacheKey, null);
  return null;
}

const globalGameSearchCache = new Map();
const backloggdSlugCoverCache = new Map();

function decodeHtmlEntities(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)));
}

function parseBackloggdTurboResults(html) {
  const results = [];
  if (!html) return results;
  const blocks = html.split('<div class="col-12 result">').slice(1);
  for (const block of blocks) {
    const slugMatch = block.match(/href="\/games\/([^"/]+)\/"/i);
    const idMatch = block.match(/game_id="(\d+)"/i);
    const imgMatch = block.match(/src="(https:\/\/images\.igdb\.com\/[^"]+)"/i);
    const h3Match = block.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i);
    if (!slugMatch || !h3Match) continue;

    const rawH3 = h3Match[1];
    const yearMatch = rawH3.match(/<span[^>]*class="subtitle-text"[^>]*>\s*(\d{4})\s*<\/span>/i);
    const titleRaw = rawH3.replace(/<span[\s\S]*?<\/span>/gi, '').replace(/<[^>]+>/g, '').trim();
    const title = decodeHtmlEntities(titleRaw);
    if (!title) continue;

    const platforms = [];
    const platMatches = block.matchAll(
      /<span class="game-detail">\s*<p[^>]*class="[^"]*game-page-platform[^"]*"[^>]*>([\s\S]*?)<\/p>/gi
    );
    for (const pm of platMatches) {
      const pName = decodeHtmlEntities(pm[1].replace(/<[^>]+>/g, '').trim());
      if (pName && !platforms.includes(pName)) {
        platforms.push(pName);
      }
    }

    results.push({
      id: idMatch ? `igdb-${idMatch[1]}` : `slug-${slugMatch[1]}`,
      slug: slugMatch[1],
      title,
      year: yearMatch ? yearMatch[1] : null,
      coverUrl: imgMatch ? imgMatch[1] : '',
      platforms: platforms.slice(0, 4),
    });
  }
  return results;
}

async function searchGlobalGames(rawQuery) {
  const query = String(rawQuery || '').trim();
  if (query.length < 2) return [];

  const cacheKey = query.toLowerCase();
  if (globalGameSearchCache.has(cacheKey)) {
    return globalGameSearchCache.get(cacheKey);
  }

  const ua =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  const encoded = encodeURIComponent(query);

  const [turboRes, acRes] = await Promise.allSettled([
    fetch(`https://backloggd.com/search/results.turbo_stream?page=1&query=${encoded}&type=games`, {
      headers: {
        'User-Agent': ua,
        Accept: 'text/vnd.turbo-stream.html, text/html, application/xhtml+xml',
      },
    }).then((r) => (r.ok ? r.text() : '')),
    fetch(`https://backloggd.com/autocomplete.json?query=${encoded}`, {
      headers: { 'User-Agent': ua, Accept: 'application/json' },
    }).then((r) => (r.ok ? r.json() : null)),
  ]);

  const merged = [];
  const seenSlugs = new Set();

  if (turboRes.status === 'fulfilled' && turboRes.value) {
    for (const item of parseBackloggdTurboResults(turboRes.value)) {
      if (item.slug && !seenSlugs.has(item.slug)) {
        seenSlugs.add(item.slug);
        merged.push(item);
      }
    }
  }

  if (acRes.status === 'fulfilled' && Array.isArray(acRes.value?.suggestions)) {
    for (const s of acRes.value.suggestions) {
      const d = s?.data;
      if (!d || !d.title || !d.slug) continue;
      if (seenSlugs.has(d.slug)) continue;
      seenSlugs.add(d.slug);
      merged.push({
        id: d.id ? `igdb-${d.id}` : `slug-${d.slug}`,
        slug: String(d.slug),
        title: decodeHtmlEntities(d.title),
        year: d.year ? String(d.year) : null,
        coverUrl: '',
        platforms: [],
      });
      if (merged.length >= 24) break;
    }
  }

  // Fallback to Steam Store search if Backloggd is temporarily unreachable
  if (merged.length === 0) {
    try {
      const sr = await fetch(
        `https://store.steampowered.com/api/storesearch/?term=${encoded}&l=french&cc=FR`,
        { headers: { 'User-Agent': ua } }
      );
      if (sr.ok) {
        const sj = await sr.json();
        for (const it of (sj?.items || []).slice(0, 15)) {
          if (!it?.id || !it?.name) continue;
          merged.push({
            id: `steam-store-${it.id}`,
            slug: '',
            title: String(it.name),
            year: null,
            coverUrl: `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${it.id}/library_600x900_2x.jpg`,
            platforms: ['PC (Steam)'],
          });
        }
      }
    } catch {
      // ignore fallback errors
    }
  }

  if (globalGameSearchCache.size > 80) {
    const firstKey = globalGameSearchCache.keys().next().value;
    if (firstKey) globalGameSearchCache.delete(firstKey);
  }
  globalGameSearchCache.set(cacheKey, merged);
  return merged;
}

async function fetchBackloggdCoverBySlug(slug) {
  const clean = String(slug || '').trim();
  if (!clean) return '';
  if (backloggdSlugCoverCache.has(clean)) return backloggdSlugCoverCache.get(clean);
  try {
    const res = await fetch(`https://backloggd.com/games/${encodeURIComponent(clean)}/`, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      },
    });
    if (res.ok) {
      const html = await res.text();
      const og = html.match(/property="og:image"\s+content="(https:\/\/images\.igdb\.com\/[^"]+)"/i);
      const url = og ? og[1] : '';
      backloggdSlugCoverCache.set(clean, url);
      return url;
    }
  } catch {
    // ignore
  }
  backloggdSlugCoverCache.set(clean, '');
  return '';
}

module.exports = {
  riotScanRoot,
  scanRiotGames,
  scanInstalledPcGames,
  launchPcGame,
  fetchSteamAchievementsForApp,
  syncSteamAccount,
  getLocalSteamUsers,
  fetchBackloggdForTitle,
  autoFetchGameArtworks,
  fetchHltbForGame,
  searchGlobalGames,
  fetchBackloggdCoverBySlug,
};
