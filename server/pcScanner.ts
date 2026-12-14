import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import type { Game, Platform, ScanSummary } from '../src/types/game';

const IGNORED_STEAM_APP_IDS = new Set([
  '228980',  // Steamworks Common Redistributables
  '1070560', // Steam Linux Runtime
  '1391110', // Steam Linux Runtime - Soldier
  '1628350', // Steam Linux Runtime - Sniper
  '250820',  // SteamVR
]);

const IGNORED_NAME_PATTERNS = [
  /^proton\s/i,
  /^steam\s+linux\s+runtime/i,
  /^steamworks\s+common/i,
  /dedicated\s+server$/i,
  /\bsdk\b/i,
];

function safeRegQuery(regKey: string, valueName?: string): string {
  try {
    const args = valueName ? ['query', regKey, '/v', valueName] : ['query', regKey, '/s'];
    return execFileSync('reg', args, { encoding: 'utf8', windowsHide: true, timeout: 4000 });
  } catch {
    return '';
  }
}

function getSteamRootPath(): string | null {
  const out = safeRegQuery('HKCU\\Software\\Valve\\Steam', 'SteamPath');
  const match = out.match(/SteamPath\s+REG_SZ\s+(.+)/i);
  if (match && match[1]) {
    const candidate = path.normalize(match[1].trim());
    if (fs.existsSync(candidate)) return candidate;
  }
  const fallbacks = [
    'C:\\Program Files (x86)\\Steam',
    'C:\\Program Files\\Steam',
    'D:\\Steam',
  ];
  for (const fb of fallbacks) {
    if (fs.existsSync(fb)) return fb;
  }
  return null;
}

function parseSteamLibraryFolders(steamRoot: string): string[] {
  const libs = new Map<string, string>();
  const addLib = (p: string) => {
    const norm = path.normalize(p);
    const key = norm.toLowerCase();
    if (!libs.has(key) && fs.existsSync(path.join(norm, 'steamapps'))) {
      libs.set(key, norm);
    }
  };

  addLib(steamRoot);

  const vdfPath = path.join(steamRoot, 'steamapps', 'libraryfolders.vdf');
  if (!fs.existsSync(vdfPath)) return [...libs.values()];

  try {
    const raw = fs.readFileSync(vdfPath, 'utf8');
    const pathRegex = /"path"\s+"([^"]+)"/gi;
    let m: RegExpExecArray | null;
    while ((m = pathRegex.exec(raw)) !== null) {
      addLib(m[1].replace(/\\\\/g, '\\'));
    }
  } catch {
    // Ignore malformed VDF
  }
  return [...libs.values()];
}

function extractAcfValue(content: string, key: string): string | undefined {
  const regex = new RegExp(`"${key}"\\s+"([^"]*)"`, 'i');
  const m = content.match(regex);
  return m ? m[1] : undefined;
}

function formatRelativeDate(unixSeconds?: number): string | undefined {
  if (!unixSeconds || unixSeconds <= 0) return undefined;
  const now = Date.now();
  const diffMs = now - unixSeconds * 1000;
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  if (diffHours < 1) return 'Just now';
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 30) return `${diffDays} days ago`;
  const d = new Date(unixSeconds * 1000);
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function scanSteamGames(): { libraries: string[]; games: Game[] } {
  const steamRoot = getSteamRootPath();
  if (!steamRoot) return { libraries: [], games: [] };

  const libraries = parseSteamLibraryFolders(steamRoot);
  const games: Game[] = [];
  const seenAppIds = new Set<string>();

  for (const libRoot of libraries) {
    const steamAppsDir = path.join(libRoot, 'steamapps');
    let files: string[] = [];
    try {
      files = fs.readdirSync(steamAppsDir).filter((f) => /^appmanifest_\d+\.acf$/i.test(f));
    } catch {
      continue;
    }

    for (const file of files) {
      try {
        const content = fs.readFileSync(path.join(steamAppsDir, file), 'utf8');
        const appId = extractAcfValue(content, 'appid');
        const name = extractAcfValue(content, 'name');
        if (!appId || !name) continue;
        if (seenAppIds.has(appId) || IGNORED_STEAM_APP_IDS.has(appId)) continue;
        if (IGNORED_NAME_PATTERNS.some((rx) => rx.test(name))) continue;

        seenAppIds.add(appId);

        const sizeStr = extractAcfValue(content, 'SizeOnDisk');
        const lastPlayedStr = extractAcfValue(content, 'LastPlayed');
        const installDir = extractAcfValue(content, 'installdir');

        const sizeBytes = sizeStr ? Number(sizeStr) : undefined;
        const lastPlayedTimestamp = lastPlayedStr ? Number(lastPlayedStr) : undefined;

        const baseCdn = `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appId}`;
        games.push({
          id: `steam-${appId}`,
          title: name,
          platform: 'steam',
          steamAppId: appId,
          installPath: installDir ? path.join(steamAppsDir, 'common', installDir) : steamAppsDir,
          sizeBytes: Number.isFinite(sizeBytes) ? sizeBytes : undefined,
          installed: true,
          source: 'scanned',
          coverUrl: `${baseCdn}/library_600x900_2x.jpg`,
          coverFallbackUrl: `${baseCdn}/header.jpg`,
          heroUrl: `${baseCdn}/library_hero_2x.jpg`,
          heroFallbackUrl: `${baseCdn}/library_hero.jpg`,
          logoUrl: `${baseCdn}/logo_2x.png`,
          playtimeHours: 0,
          avgSessionMinutes: 0,
          lastPlayedTimestamp: Number.isFinite(lastPlayedTimestamp) ? lastPlayedTimestamp : undefined,
          lastPlayedLabel: formatRelativeDate(lastPlayedTimestamp),
          sessions: [],
        });
      } catch {
        // Skip unreadable manifest
      }
    }
  }

  return { libraries, games };
}

function scanEpicGames(): Game[] {
  const manifestsDir = 'C:\\ProgramData\\Epic\\EpicGamesLauncher\\Data\\Manifests';
  if (!fs.existsSync(manifestsDir)) return [];

  const games: Game[] = [];
  const seen = new Set<string>();
  try {
    const files = fs.readdirSync(manifestsDir).filter((f) => f.endsWith('.item'));
    for (const file of files) {
      try {
        const data = JSON.parse(fs.readFileSync(path.join(manifestsDir, file), 'utf8'));
        if (data.bIsIncompleteInstall) continue;
        if (data.MainGameAppName && data.AppName && data.MainGameAppName !== data.AppName) continue;
        const appName: string | undefined = data.AppName;
        const displayName: string | undefined = data.DisplayName;
        if (!appName || !displayName || seen.has(appName)) continue;
        seen.add(appName);

        const installLoc: string | undefined = data.InstallLocation;
        const launchExe: string | undefined = data.LaunchExecutable;
        games.push({
          id: `epic-${appName}`,
          title: displayName,
          platform: 'epic',
          epicAppName: appName,
          installPath: installLoc,
          executablePath: installLoc && launchExe ? path.join(installLoc, launchExe) : undefined,
          sizeBytes: typeof data.InstallSize === 'number' ? data.InstallSize : undefined,
          installed: true,
          source: 'scanned',
          coverUrl: '',
          heroUrl: '',
          playtimeHours: 0,
          avgSessionMinutes: 0,
          sessions: [],
        });
      } catch {
        // Skip invalid manifest
      }
    }
  } catch {
    // Ignore permission errors
  }
  return games;
}

function scanGogGames(): Game[] {
  const out = safeRegQuery('HKLM\\SOFTWARE\\WOW6432Node\\GOG.com\\Games');
  if (!out) return [];

  const games: Game[] = [];
  const blocks = out.split(/\r?\n\r?\n/);
  for (const block of blocks) {
    const keyMatch = block.match(/GOG\.com\\Games\\(\d+)/i);
    if (!keyMatch) continue;
    const gogId = keyMatch[1];
    const nameMatch = block.match(/gameName\s+REG_SZ\s+(.+)/i);
    const exeMatch = block.match(/exe\s+REG_SZ\s+(.+)/i);
    const pathMatch = block.match(/path\s+REG_SZ\s+(.+)/i);
    if (!nameMatch) continue;

    games.push({
      id: `gog-${gogId}`,
      title: nameMatch[1].trim(),
      platform: 'gog',
      installPath: pathMatch?.[1]?.trim(),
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

export function scanInstalledPcGames(): ScanSummary {
  const t0 = Date.now();
  const steam = scanSteamGames();
  const epic = scanEpicGames();
  const gog = scanGogGames();

  const allGames = [...steam.games, ...epic, ...gog].sort((a, b) =>
    a.title.localeCompare(b.title, undefined, { sensitivity: 'base' })
  );

  const counts: Record<Platform, number> = {
    steam: steam.games.length,
    epic: epic.length,
    gog: gog.length,
    riot: 0,
    rockstar: 0,
    xbox: 0,
    ubisoft: 0,
    ea: 0,
    local: 0,
    emulator: 0,
  };

  return {
    scannedAt: new Date().toISOString(),
    durationMs: Date.now() - t0,
    steamLibrariesFound: steam.libraries,
    counts,
    games: allGames,
  };
}

const steamAchCache = new Map<
  string,
  {
    totalCount: number;
    items: Array<{
      id: string;
      name: string;
      description: string;
      iconUrl: string;
      lockedIconUrl?: string;
      unlocked: boolean;
      globalRarityPercent: number;
    }>;
  }
>();

export async function fetchSteamAchievementsForApp(appId: string) {
  if (!appId || !/^\d+$/.test(appId)) {
    return { totalCount: 0, items: [] };
  }
  if (steamAchCache.has(appId)) {
    return steamAchCache.get(appId)!;
  }

  try {
    const [htmlRes, pctRes] = await Promise.all([
      fetch(`https://steamcommunity.com/stats/${appId}/achievements/?l=english`, {
        headers: { 'User-Agent': 'KOMA-Launcher/0.2' },
      }),
      fetch(
        `https://api.steampowered.com/ISteamUserStats/GetGlobalAchievementPercentagesForApp/v2/?gameid=${appId}`,
        { headers: { 'User-Agent': 'KOMA-Launcher/0.2' } }
      ).catch(() => null),
    ]);

    const pctMap = new Map<string, number>();
    if (pctRes && pctRes.ok) {
      try {
        const pctJson = (await pctRes.json()) as {
          achievementpercentages?: { achievements?: Array<{ name?: string; percent?: string | number }> };
        };
        for (const row of pctJson?.achievementpercentages?.achievements ?? []) {
          if (row?.name) {
            pctMap.set(row.name, Math.round(Number(row.percent || 0) * 10) / 10);
          }
        }
      } catch {
        // ignore
      }
    }

    const items: Array<{
      id: string;
      name: string;
      description: string;
      iconUrl: string;
      lockedIconUrl?: string;
      unlocked: boolean;
      globalRarityPercent: number;
    }> = [];

    if (htmlRes.ok) {
      const html = await htmlRes.text();
      const entryRegex =
        /\\"api_name\\":\\"([^\\"]+)\\",\\"name\\":\\"((?:\\\\.|[^\\"])+)\\"[\s\S]{0,600}?\\"icon_achieved\\":\\"([^\\"]+)\\",\\"icon_unachieved\\":\\"([^\\"]+)\\"/g;
      let m: RegExpExecArray | null;
      const seen = new Set<string>();
      while ((m = entryRegex.exec(html)) !== null) {
        const apiName = m[1];
        if (seen.has(apiName)) continue;
        seen.add(apiName);
        items.push({
          id: `${appId}-${apiName}`,
          name: m[2].replace(/\\\\"/g, '"').replace(/\\\\'/g, "'"),
          description: '',
          iconUrl: `https://cdn.fastly.steamstatic.com/steamcommunity/public/images/apps/${appId}/${m[3]}`,
          lockedIconUrl: `https://cdn.fastly.steamstatic.com/steamcommunity/public/images/apps/${appId}/${m[4]}`,
          unlocked: true,
          globalRarityPercent: pctMap.get(apiName) ?? 0,
        });
      }
    }

    items.sort((a, b) => {
      const ra = a.globalRarityPercent > 0 ? a.globalRarityPercent : 999;
      const rb = b.globalRarityPercent > 0 ? b.globalRarityPercent : 999;
      return ra - rb;
    });

    const result = { totalCount: items.length || pctMap.size, items };
    if (result.items.length > 0) steamAchCache.set(appId, result);
    return result;
  } catch {
    return { totalCount: 0, items: [] };
  }
}

export function launchPcGame(payload: {
  platform: Platform;
  steamAppId?: string;
  epicAppName?: string;
  executablePath?: string;
}): { ok: boolean; message: string } {
  try {
    if (payload.platform === 'steam' && payload.steamAppId && /^\d+$/.test(payload.steamAppId)) {
      spawn('cmd.exe', ['/c', 'start', '', `steam://rungameid/${payload.steamAppId}`], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      }).unref();
      return { ok: true, message: `Launching Steam App ${payload.steamAppId}` };
    }

    if (payload.platform === 'epic' && payload.epicAppName && /^[a-zA-Z0-9._-]+$/.test(payload.epicAppName)) {
      spawn(
        'cmd.exe',
        ['/c', 'start', '', `com.epicgames.launcher://apps/${payload.epicAppName}?action=launch&silent=true`],
        { detached: true, stdio: 'ignore', windowsHide: true }
      ).unref();
      return { ok: true, message: `Launching Epic App ${payload.epicAppName}` };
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
