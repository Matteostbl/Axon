const fs = require('node:fs');
const path = require('node:path');

const WRAPPED_FILENAME = 'wrapped-history.json';
const LEGACY_FAKE_SESSION_IDS = new Set(['s1', 's2', 's3']);

function atomicWriteJson(filePath, data) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function getLocalDateKey(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function getLocalYearKey(ms) {
  return String(new Date(ms).getFullYear());
}

function getLocalMonthKey(ms) {
  return pad2(new Date(ms).getMonth() + 1);
}

// 0 = Monday ... 6 = Sunday (European / ISO week order)
function getLocalIsoWeekday(ms) {
  const dow = new Date(ms).getDay(); // 0=Sun..6=Sat
  return (dow + 6) % 7;
}

/**
 * Splits an interval [startMs, endMs] cleanly at every local hour boundary
 * so sessions crossing midnight (or New Year's Eve 23:55 -> 00:30!) are
 * attributed accurately down to the exact second, hour, day, month, and year.
 */
function splitIntervalByLocalHour(startMs, endMs) {
  const slices = [];
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return slices;
  }

  let cursor = startMs;
  let guard = 0;
  while (cursor < endMs && guard < 1000) {
    guard++;
    const d = new Date(cursor);
    const nextHour = new Date(
      d.getFullYear(),
      d.getMonth(),
      d.getDate(),
      d.getHours() + 1,
      0,
      0,
      0
    ).getTime();
    const sliceEnd = Math.min(endMs, nextHour);
    const seconds = Math.max(0, Math.round((sliceEnd - cursor) / 1000));
    if (seconds > 0) {
      slices.push({
        yearKey: String(d.getFullYear()),
        monthKey: pad2(d.getMonth() + 1),
        dateKey: `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`,
        weekday: (d.getDay() + 6) % 7,
        hour: d.getHours(),
        seconds,
      });
    }
    if (sliceEnd <= cursor) break;
    cursor = sliceEnd;
  }
  return slices;
}

function createEmptyYear(yearNum) {
  return {
    year: Number(yearNum),
    totalSeconds: 0,
    totalSessions: 0,
    daily: {}, // "YYYY-MM-DD": { totalSeconds, sessions, games: { [gameId]: seconds } }
    byMonth: {}, // "01".."12": { totalSeconds, sessions, games: { [gameId]: seconds } }
    byWeekday: [0, 0, 0, 0, 0, 0, 0], // Mon..Sun in seconds
    byHour: Array.from({ length: 24 }, () => 0), // 00..23 in seconds
    byPlatform: {}, // platform: { totalSeconds, sessions }
    games: {}, // gameId: { title, platform, totalSeconds, sessions, longestSessionSeconds, daysPlayed: [], firstPlayedInYearAt, lastPlayedInYearAt }
    longestSession: null,
    sessions: [], // full uncapped yearly log for accurate Wrapped replay
    achievements: {
      perfect100Games: {}, // gameId: { gameId, title, steamAppId, totalAchievements, completedAt }
    },
    manualAdjustments: [],
  };
}

function createEmptyDb() {
  const nowIso = new Date().toISOString();
  return {
    schemaVersion: 1,
    app: 'AXON',
    createdAt: nowIso,
    updatedAt: nowIso,
    gamesCatalog: {}, // gameId: { id, title, platform, steamAppId, firstTrackedAt, lastPlayedAt }
    years: {},
  };
}

function computeStreaks(sortedDateKeys) {
  if (!sortedDateKeys.length) {
    return { longestStreakDays: 0, longestStreakStart: null, longestStreakEnd: null };
  }
  let bestLen = 1;
  let bestStart = sortedDateKeys[0];
  let bestEnd = sortedDateKeys[0];

  let curLen = 1;
  let curStart = sortedDateKeys[0];

  const toDayNumber = (key) => {
    const [y, m, d] = key.split('-').map(Number);
    return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
  };

  for (let i = 1; i < sortedDateKeys.length; i++) {
    const prevNum = toDayNumber(sortedDateKeys[i - 1]);
    const curNum = toDayNumber(sortedDateKeys[i]);
    if (curNum === prevNum + 1) {
      curLen++;
      if (curLen > bestLen) {
        bestLen = curLen;
        bestStart = curStart;
        bestEnd = sortedDateKeys[i];
      }
    } else if (curNum > prevNum + 1) {
      curLen = 1;
      curStart = sortedDateKeys[i];
    }
  }

  return {
    longestStreakDays: bestLen,
    longestStreakStart: bestStart,
    longestStreakEnd: bestEnd,
  };
}

function classifyPlayerArchetype(byHour) {
  const sumRange = (hours) => hours.reduce((acc, h) => acc + (byHour[h] || 0), 0);
  const night = sumRange([23, 0, 1, 2, 3, 4]);
  const morning = sumRange([5, 6, 7, 8, 9, 10, 11]);
  const afternoon = sumRange([12, 13, 14, 15, 16, 17]);
  const evening = sumRange([18, 19, 20, 21, 22]);
  const total = night + morning + afternoon + evening;
  if (total <= 0) return 'balanced';
  const buckets = [
    { id: 'night_owl', val: night },
    { id: 'evening_gamer', val: evening },
    { id: 'afternoon_player', val: afternoon },
    { id: 'early_bird', val: morning },
  ].sort((a, b) => b.val - a.val);
  return buckets[0].id;
}

class WrappedStore {
  constructor(userDataDir) {
    this.userDataDir = userDataDir;
    this.filePath = path.join(userDataDir, WRAPPED_FILENAME);
    this.db = this.load();
  }

  load() {
    try {
      if (fs.existsSync(this.filePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
        if (parsed && typeof parsed === 'object' && parsed.years && typeof parsed.years === 'object') {
          if (!parsed.gamesCatalog || typeof parsed.gamesCatalog !== 'object') {
            parsed.gamesCatalog = {};
          }
          return parsed;
        }
      }
    } catch {
      // ignore corrupted file, initialize cleanly
    }
    return createEmptyDb();
  }

  reload() {
    this.db = this.load();
    return this.db;
  }

  save() {
    try {
      this.db.updatedAt = new Date().toISOString();
      atomicWriteJson(this.filePath, this.db);
      return true;
    } catch {
      return false;
    }
  }

  ensureYear(yearKey) {
    const key = String(yearKey);
    if (!this.db.years[key]) {
      this.db.years[key] = createEmptyYear(Number(key));
    }
    const y = this.db.years[key];
    if (!Array.isArray(y.byWeekday) || y.byWeekday.length !== 7) y.byWeekday = [0, 0, 0, 0, 0, 0, 0];
    if (!Array.isArray(y.byHour) || y.byHour.length !== 24) y.byHour = Array.from({ length: 24 }, () => 0);
    if (!y.daily) y.daily = {};
    if (!y.byMonth) y.byMonth = {};
    if (!y.byPlatform) y.byPlatform = {};
    if (!y.games) y.games = {};
    if (!Array.isArray(y.sessions)) y.sessions = [];
    if (!y.achievements) y.achievements = { perfect100Games: {} };
    if (!y.achievements.perfect100Games) y.achievements.perfect100Games = {};
    if (!Array.isArray(y.manualAdjustments)) y.manualAdjustments = [];
    return y;
  }

  upsertGameCatalog({ gameId, title, platform, steamAppId, timestampMs }) {
    if (!gameId) return;
    const iso = new Date(timestampMs || Date.now()).toISOString();
    const existing = this.db.gamesCatalog[gameId];
    if (!existing) {
      this.db.gamesCatalog[gameId] = {
        id: gameId,
        title: title || gameId,
        platform: platform || 'local',
        steamAppId: steamAppId || undefined,
        firstTrackedAt: iso,
        lastPlayedAt: iso,
      };
    } else {
      if (title) existing.title = title;
      if (platform) existing.platform = platform;
      if (steamAppId) existing.steamAppId = steamAppId;
      if (!existing.firstTrackedAt || iso < existing.firstTrackedAt) {
        existing.firstTrackedAt = iso;
      }
      if (!existing.lastPlayedAt || iso > existing.lastPlayedAt) {
        existing.lastPlayedAt = iso;
      }
    }
  }

  /**
   * Records an incremental elapsed slice [sliceStartMs, sliceEndMs] from PlaytimeTracker.
   * Safe to call every 60s during an active session AND on session finalization:
   * - Splits elapsed seconds accurately across local hours / midnight / year boundaries
   * - Counts each `sessionId` ONCE in session totals, while keeping duration & longestSession up to date
   */
  recordPlaySlice({
    sessionId,
    gameId,
    title,
    platform = 'local',
    steamAppId,
    sessionStartedAt,
    sliceStartMs,
    sliceEndMs,
    sessionTotalSeconds,
    source = 'auto',
  }) {
    if (!gameId || !sessionId) return false;
    const safePlatform = String(platform || 'local').toLowerCase();
    const startMs = Number(sessionStartedAt || sliceStartMs || Date.now());
    const endMs = Number(sliceEndMs || Date.now());

    this.upsertGameCatalog({
      gameId,
      title,
      platform: safePlatform,
      steamAppId,
      timestampMs: endMs,
    });

    // 1. Attribute incremental seconds across exact local hour/day/month/year boundaries
    const slices = splitIntervalByLocalHour(sliceStartMs, sliceEndMs);
    for (const sl of slices) {
      const yr = this.ensureYear(sl.yearKey);
      yr.totalSeconds += sl.seconds;
      yr.byWeekday[sl.weekday] = (yr.byWeekday[sl.weekday] || 0) + sl.seconds;
      yr.byHour[sl.hour] = (yr.byHour[sl.hour] || 0) + sl.seconds;

      // Daily bucket
      if (!yr.daily[sl.dateKey]) {
        yr.daily[sl.dateKey] = { totalSeconds: 0, sessions: 0, games: {} };
      }
      yr.daily[sl.dateKey].totalSeconds += sl.seconds;
      yr.daily[sl.dateKey].games[gameId] = (yr.daily[sl.dateKey].games[gameId] || 0) + sl.seconds;

      // Monthly bucket
      if (!yr.byMonth[sl.monthKey]) {
        yr.byMonth[sl.monthKey] = { totalSeconds: 0, sessions: 0, games: {} };
      }
      yr.byMonth[sl.monthKey].totalSeconds += sl.seconds;
      yr.byMonth[sl.monthKey].games[gameId] =
        (yr.byMonth[sl.monthKey].games[gameId] || 0) + sl.seconds;

      // Platform bucket
      if (!yr.byPlatform[safePlatform]) {
        yr.byPlatform[safePlatform] = { totalSeconds: 0, sessions: 0 };
      }
      yr.byPlatform[safePlatform].totalSeconds += sl.seconds;

      // Per-game yearly bucket
      if (!yr.games[gameId]) {
        yr.games[gameId] = {
          title: title || gameId,
          platform: safePlatform,
          totalSeconds: 0,
          sessions: 0,
          longestSessionSeconds: 0,
          daysPlayed: [],
          firstPlayedInYearAt: new Date(startMs).toISOString(),
          lastPlayedInYearAt: new Date(endMs).toISOString(),
        };
      }
      const gRec = yr.games[gameId];
      if (title) gRec.title = title;
      gRec.platform = safePlatform;
      gRec.totalSeconds += sl.seconds;
      gRec.lastPlayedInYearAt = new Date(endMs).toISOString();
      if (!gRec.daysPlayed.includes(sl.dateKey)) {
        gRec.daysPlayed.push(sl.dateKey);
        gRec.daysPlayed.sort();
      }
    }

    // 2. Register or update the session record in the year the session started
    const startYearKey = getLocalYearKey(startMs);
    const startDateKey = getLocalDateKey(startMs);
    const startMonthKey = getLocalMonthKey(startMs);
    const yr = this.ensureYear(startYearKey);

    const durSec = Math.max(
      1,
      Math.round(Number(sessionTotalSeconds) || Math.max(1, (endMs - startMs) / 1000))
    );

    const existingIdx = yr.sessions.findIndex((x) => x.id === sessionId);
    const sessionRecord = {
      id: sessionId,
      gameId,
      title: title || gameId,
      platform: safePlatform,
      startedAt: startMs,
      endedAt: endMs,
      dateKey: startDateKey,
      durationSeconds: durSec,
      source,
    };

    if (existingIdx >= 0) {
      yr.sessions[existingIdx] = sessionRecord;
    } else {
      yr.sessions.push(sessionRecord);
      yr.totalSessions += 1;

      if (!yr.daily[startDateKey]) {
        yr.daily[startDateKey] = { totalSeconds: 0, sessions: 0, games: {} };
      }
      yr.daily[startDateKey].sessions += 1;

      if (!yr.byMonth[startMonthKey]) {
        yr.byMonth[startMonthKey] = { totalSeconds: 0, sessions: 0, games: {} };
      }
      yr.byMonth[startMonthKey].sessions += 1;

      if (!yr.byPlatform[safePlatform]) {
        yr.byPlatform[safePlatform] = { totalSeconds: 0, sessions: 0 };
      }
      yr.byPlatform[safePlatform].sessions += 1;

      if (!yr.games[gameId]) {
        yr.games[gameId] = {
          title: title || gameId,
          platform: safePlatform,
          totalSeconds: 0,
          sessions: 0,
          longestSessionSeconds: 0,
          daysPlayed: [startDateKey],
          firstPlayedInYearAt: new Date(startMs).toISOString(),
          lastPlayedInYearAt: new Date(endMs).toISOString(),
        };
      }
      yr.games[gameId].sessions += 1;
    }

    // Update longest session records (per-game & yearly overall)
    if (yr.games[gameId] && durSec > (yr.games[gameId].longestSessionSeconds || 0)) {
      yr.games[gameId].longestSessionSeconds = durSec;
    }
    if (!yr.longestSession || durSec >= (yr.longestSession.durationSeconds || 0)) {
      yr.longestSession = {
        sessionId,
        gameId,
        title: title || gameId,
        platform: safePlatform,
        startedAt: startMs,
        endedAt: endMs,
        dateKey: startDateKey,
        durationSeconds: durSec,
      };
    }

    this.save();
    return true;
  }

  /**
   * Records a 100% Steam achievement completion under the year the last achievement was unlocked.
   */
  recordPerfect100Game({ gameId, title, steamAppId, totalAchievements, completedAtMs }) {
    if (!gameId || !totalAchievements || totalAchievements <= 0) return false;
    const ts = Number(completedAtMs || Date.now());
    const yearKey = getLocalYearKey(ts);
    const yr = this.ensureYear(yearKey);
    const prev = yr.achievements.perfect100Games[gameId];
    if (prev && prev.totalAchievements === totalAchievements) {
      return false;
    }
    yr.achievements.perfect100Games[gameId] = {
      gameId,
      title: title || gameId,
      steamAppId: steamAppId || undefined,
      totalAchievements,
      completedAt: new Date(ts).toISOString(),
    };
    this.save();
    return true;
  }

  /**
   * Idempotently imports any real historical sessions already saved in playtime-db.json
   * that haven't been logged in wrapped-history.json yet.
   */
  backfillFromPlaytimeDb(playtimeDb, gamesLookup = {}) {
    if (!playtimeDb || !playtimeDb.games || typeof playtimeDb.games !== 'object') return 0;
    let imported = 0;

    for (const [gameId, rec] of Object.entries(playtimeDb.games)) {
      if (!rec || !Array.isArray(rec.sessions)) continue;
      const meta = gamesLookup[gameId] || {};
      for (const s of rec.sessions) {
        if (!s || !s.id || LEGACY_FAKE_SESSION_IDS.has(s.id)) continue;
        const startMs = Number(s.startedAt);
        const endMs = Number(s.endedAt);
        if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) continue;

        const yearKey = getLocalYearKey(startMs);
        const yr = this.ensureYear(yearKey);
        if (yr.sessions.some((x) => x.id === s.id)) continue;

        const durSec = Math.max(1, Math.round((endMs - startMs) / 1000));
        this.recordPlaySlice({
          sessionId: s.id,
          gameId,
          title: meta.title || gameId,
          platform: meta.platform || 'local',
          steamAppId: meta.steamAppId,
          sessionStartedAt: startMs,
          sliceStartMs: startMs,
          sliceEndMs: endMs,
          sessionTotalSeconds: durSec,
          source: 'backfill',
        });
        imported++;
      }
    }
    return imported;
  }

  listAvailableYears() {
    return Object.keys(this.db.years)
      .map(Number)
      .filter((n) => Number.isFinite(n))
      .sort((a, b) => b - a);
  }

  getOverviewStats() {
    const years = this.listAvailableYears();
    let totalDaysRecorded = 0;
    let totalSessionsRecorded = 0;
    let totalSecondsRecorded = 0;
    for (const y of years) {
      const rec = this.db.years[String(y)];
      if (!rec) continue;
      totalDaysRecorded += Object.keys(rec.daily || {}).length;
      totalSessionsRecorded += rec.totalSessions || 0;
      totalSecondsRecorded += rec.totalSeconds || 0;
    }
    const currentYear = new Date().getFullYear();
    const cur = this.db.years[String(currentYear)];
    return {
      filePath: this.filePath,
      years,
      totalDaysRecorded,
      totalSessionsRecorded,
      totalSecondsRecorded,
      currentYear,
      currentYearDays: cur ? Object.keys(cur.daily || {}).length : 0,
      currentYearSeconds: cur ? cur.totalSeconds || 0 : 0,
      currentYearSessions: cur ? cur.totalSessions || 0 : 0,
    };
  }

  /**
   * Build a read-only dashboard from dated playtime. Never distribute imported lifetime hours.
   */
  getStats(period, year, now = new Date()) {
    const summary = this.getRecentActivitySummary(now);
    const y = period === 'year' && Number.isInteger(year) && year >= 1900 && year <= now.getFullYear()
      ? year : now.getFullYear();
    const day = offset => new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset).getTime();
    const start = period === 'alltime' ? 0 : period === 'year'
      ? new Date(y, 0, 1).getTime() : day(period === 'month' ? -29 : -6);
    const end = Math.min(now.getTime(), new Date(y + 1, 0, 1).getTime());
    const from = getLocalDateKey(start);
    const through = getLocalDateKey(end - 1);
    const data = createEmptyYear(y);
    // Daily totals include tracked slices, even when the session began before the range.
    for (const archive of Object.values(this.db.years)) {
      for (const [key, rec] of Object.entries(archive.daily || {})) {
        if (key < from || key > through || !rec.totalSeconds) continue;
        data.daily[key] = rec;
        data.totalSeconds += rec.totalSeconds;
        data.byWeekday[getLocalIsoWeekday(new Date(key + 'T12:00:00'))] += rec.totalSeconds;
        const month = data.byMonth[key.slice(5, 7)] ??= {totalSeconds: 0, sessions: 0, games: {}};
        month.totalSeconds += rec.totalSeconds;
        month.sessions += rec.sessions || 0;
        for (const [id, seconds] of Object.entries(rec.games || {})) {
          if (seconds <= 0) continue;
          const meta = archive.games?.[id] || this.db.gamesCatalog?.[id] || {};
          const game = data.games[id] ??= {title: meta.title, platform: meta.platform, totalSeconds: 0, sessions: 0, daysPlayed: []};
          game.totalSeconds += seconds;
          game.daysPlayed.push(key);
          month.games[id] = (month.games[id] || 0) + seconds;
        }
      }
      // Clip before ranking, counting or limiting the recent feed.
      for (const session of archive.sessions || []) {
        const startedAt = Math.max(start, session.startedAt);
        const endedAt = Math.min(end, session.endedAt);
        if (!(endedAt > startedAt)) continue;
        const durationSeconds = Math.min(session.durationSeconds, Math.round((endedAt - startedAt) / 1000));
        if (!(durationSeconds > 0)) continue;
        const entry = {...session, startedAt, endedAt, durationSeconds, dateKey: getLocalDateKey(startedAt)};
        data.sessions.push(entry);
        data.totalSessions++;
        const game = data.games[entry.gameId];
        if (game) game.sessions++;
        if (durationSeconds > (data.longestSession?.durationSeconds || 0)) {
          data.longestSession = {...entry, sessionId: entry.id};
        }
        for (const slice of splitIntervalByLocalHour(startedAt, endedAt)) data.byHour[slice.hour] += slice.seconds;
      }
    }
    const report = this.computeWrappedReport(y, data);
    let streak = 0;
    for (let i = data.daily[getLocalDateKey(day(0))] ? 0 : -1; data.daily[getLocalDateKey(day(i))]; i--) streak++;
    return {...summary, report, currentStreakDays: streak,
      recentSessions: data.sessions.sort((a,b) => b.endedAt - a.endedAt).slice(0,12)};
  }

  computeWrappedReport(yearInput, aggregate) {
    const yearKey = String(yearInput || new Date().getFullYear());
    const yr = aggregate ?? this.db.years[yearKey];
    if (!yr) {
      return {
        year: Number(yearKey),
        hasData: false,
        totalSeconds: 0,
        totalHours: 0,
        totalSessions: 0,
        activeDays: 0,
        streaks: { longestStreakDays: 0, longestStreakStart: null, longestStreakEnd: null },
        topGames: [],
        monthlyBreakdown: [],
        weekdayBreakdown: [0, 0, 0, 0, 0, 0, 0],
        hourlyProfile: Array.from({ length: 24 }, () => 0),
        playerArchetype: 'balanced',
        platformBreakdown: [],
        longestSession: null,
        newGamesDiscovered: [],
        perfect100Games: [],
        dailyHeatmap: {},
      };
    }

    const activeDateKeys = Object.keys(yr.daily || {})
      .filter((k) => (yr.daily[k]?.totalSeconds || 0) > 0)
      .sort();
    const streaks = computeStreaks(activeDateKeys);

    const topGames = Object.entries(yr.games || {})
      .map(([gameId, g]) => ({
        gameId,
        title: g.title || this.db.gamesCatalog[gameId]?.title || gameId,
        platform: g.platform || this.db.gamesCatalog[gameId]?.platform || 'local',
        totalSeconds: g.totalSeconds || 0,
        totalHours: Math.round(((g.totalSeconds || 0) / 3600) * 10) / 10,
        sharePercent:
          yr.totalSeconds > 0 ? Math.round(((g.totalSeconds || 0) / yr.totalSeconds) * 1000) / 10 : 0,
        sessions: g.sessions || 0,
        longestSessionSeconds: g.longestSessionSeconds || 0,
        daysPlayedCount: Array.isArray(g.daysPlayed) ? g.daysPlayed.length : 0,
        firstPlayedInYearAt: g.firstPlayedInYearAt || null,
        lastPlayedInYearAt: g.lastPlayedInYearAt || null,
      }))
      .sort((a, b) => b.totalSeconds - a.totalSeconds);

    const monthlyBreakdown = Array.from({ length: 12 }, (_, idx) => {
      const mKey = pad2(idx + 1);
      const m = yr.byMonth?.[mKey];
      let topGameId = null;
      let topGameSec = 0;
      if (m && m.games) {
        for (const [gid, sec] of Object.entries(m.games)) {
          if (sec > topGameSec) {
            topGameSec = sec;
            topGameId = gid;
          }
        }
      }
      return {
        month: idx + 1,
        monthKey: mKey,
        totalSeconds: m?.totalSeconds || 0,
        totalHours: Math.round(((m?.totalSeconds || 0) / 3600) * 10) / 10,
        sessions: m?.sessions || 0,
        topGameId,
        topGameTitle: topGameId
          ? yr.games?.[topGameId]?.title || this.db.gamesCatalog?.[topGameId]?.title || topGameId
          : null,
      };
    });

    const platformBreakdown = Object.entries(yr.byPlatform || {})
      .map(([platform, p]) => ({
        platform,
        totalSeconds: p.totalSeconds || 0,
        totalHours: Math.round(((p.totalSeconds || 0) / 3600) * 10) / 10,
        sessions: p.sessions || 0,
        sharePercent:
          yr.totalSeconds > 0 ? Math.round(((p.totalSeconds || 0) / yr.totalSeconds) * 1000) / 10 : 0,
      }))
      .sort((a, b) => b.totalSeconds - a.totalSeconds);

    const newGamesDiscovered = Object.values(this.db.gamesCatalog || {})
      .filter((c) => c?.firstTrackedAt && c.firstTrackedAt.startsWith(`${yearKey}-`))
      .map((c) => ({
        gameId: c.id,
        title: c.title,
        platform: c.platform,
        firstTrackedAt: c.firstTrackedAt,
      }));

    return {
      year: Number(yearKey),
      hasData: (yr.totalSeconds || 0) > 0 || (yr.totalSessions || 0) > 0,
      totalSeconds: yr.totalSeconds || 0,
      totalHours: Math.round(((yr.totalSeconds || 0) / 3600) * 10) / 10,
      totalSessions: yr.totalSessions || 0,
      averageSessionSeconds:
        (yr.totalSessions || 0) > 0 ? Math.round((yr.totalSeconds || 0) / yr.totalSessions) : 0,
      activeDays: activeDateKeys.length,
      streaks,
      topGames,
      monthlyBreakdown,
      weekdayBreakdown: yr.byWeekday || [0, 0, 0, 0, 0, 0, 0],
      hourlyProfile: yr.byHour || Array.from({ length: 24 }, () => 0),
      playerArchetype: classifyPlayerArchetype(yr.byHour || []),
      platformBreakdown,
      longestSession: yr.longestSession || null,
      newGamesDiscovered,
      perfect100Games: Object.values(yr.achievements?.perfect100Games || {}),
      dailyHeatmap: yr.daily || {},
    };
  }

  /**
   * Computes a compact Recent Activity summary (last 7 days + current month + active streak)
   * directly from wrapped-history.json for the daily Activity Modal.
   */
  getRecentActivitySummary(now = new Date()) {
    const currentYearKey = String(now.getFullYear());
    const currentMonthKey = pad2(now.getMonth() + 1);

    // 1. Last 7 days (oldest -> today)
    const last7Days = [];
    let last7TotalSeconds = 0;
    let last7TotalSessions = 0;
    const last7GameTotals = {};

    for (let offset = 6; offset >= 0; offset--) {
      const dayMs = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset).getTime();
      const d = new Date(dayMs);
      const yKey = String(d.getFullYear());
      const dateKey = `${yKey}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
      const dayRec = this.db.years?.[yKey]?.daily?.[dateKey];

      const totalSec = dayRec?.totalSeconds || 0;
      const sessions = dayRec?.sessions || 0;
      last7TotalSeconds += totalSec;
      last7TotalSessions += sessions;

      let topGameId = null;
      let topGameSeconds = 0;
      if (dayRec?.games) {
        for (const [gid, sec] of Object.entries(dayRec.games)) {
          last7GameTotals[gid] = (last7GameTotals[gid] || 0) + sec;
          if (sec > topGameSeconds) {
            topGameSeconds = sec;
            topGameId = gid;
          }
        }
      }

      const topTitle = topGameId
        ? this.db.years?.[yKey]?.games?.[topGameId]?.title ||
          this.db.gamesCatalog?.[topGameId]?.title ||
          topGameId
        : null;

      last7Days.push({
        dateKey,
        weekdayIndex: (d.getDay() + 6) % 7, // 0=Mon..6=Sun
        dayNumber: d.getDate(),
        totalSeconds: totalSec,
        sessions,
        topGameId,
        topGameTitle: topTitle,
      });
    }

    // 2. Current month summary
    const yrRec = this.db.years?.[currentYearKey];
    const monthRec = yrRec?.byMonth?.[currentMonthKey];
    const monthTotalSeconds = monthRec?.totalSeconds || 0;
    const monthTotalSessions = monthRec?.sessions || 0;

    let monthActiveDays = 0;
    const monthPrefix = `${currentYearKey}-${currentMonthKey}-`;
    if (yrRec?.daily) {
      for (const [dk, val] of Object.entries(yrRec.daily)) {
        if (dk.startsWith(monthPrefix) && (val?.totalSeconds || 0) > 0) {
          monthActiveDays++;
        }
      }
    }

    const topMonthGames = Object.entries(monthRec?.games || {})
      .map(([gameId, sec]) => ({
        gameId,
        title:
          yrRec?.games?.[gameId]?.title ||
          this.db.gamesCatalog?.[gameId]?.title ||
          gameId,
        platform:
          yrRec?.games?.[gameId]?.platform ||
          this.db.gamesCatalog?.[gameId]?.platform ||
          'local',
        totalSeconds: sec,
        sharePercent:
          monthTotalSeconds > 0 ? Math.round((sec / monthTotalSeconds) * 1000) / 10 : 0,
      }))
      .sort((a, b) => b.totalSeconds - a.totalSeconds)
      .slice(0, 5);

    // 3. Current consecutive day streak (counting backwards from today or yesterday)
    let currentStreakDays = 0;
    for (let offset = 0; offset < 366; offset++) {
      const dayMs = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset).getTime();
      const d = new Date(dayMs);
      const yKey = String(d.getFullYear());
      const dateKey = `${yKey}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
      const sec = this.db.years?.[yKey]?.daily?.[dateKey]?.totalSeconds || 0;
      if (sec > 0) {
        currentStreakDays++;
      } else if (offset === 0) {
        // Haven't played yet today — allow streak from yesterday to stay alive
        continue;
      } else {
        break;
      }
    }

    const overview = this.getOverviewStats();

    // 4. Previous 7 days total (days 7..13 ago) for week-over-week comparison
    let previous7TotalSeconds = 0;
    for (let offset = 13; offset >= 7; offset--) {
      const dayMs = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset).getTime();
      const d = new Date(dayMs);
      const yKey = String(d.getFullYear());
      const dateKey = `${yKey}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
      previous7TotalSeconds += this.db.years?.[yKey]?.daily?.[dateKey]?.totalSeconds || 0;
    }

    // 5. Rolling 30 days breakdown + top games of the last 7 days
    const last30Days = [];
    let last30TotalSeconds = 0;
    let last30TotalSessions = 0;
    const last30GameTotals = {};
    for (let offset = 29; offset >= 0; offset--) {
      const dayMs = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset).getTime();
      const d = new Date(dayMs);
      const yKey = String(d.getFullYear());
      const dateKey = `${yKey}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
      const dayRec = this.db.years?.[yKey]?.daily?.[dateKey];
      const totalSec = dayRec?.totalSeconds || 0;
      const sessions = dayRec?.sessions || 0;
      last30TotalSeconds += totalSec;
      last30TotalSessions += sessions;

      let topGameId = null;
      let topGameSec = 0;
      if (dayRec?.games) {
        for (const [gid, sec] of Object.entries(dayRec.games)) {
          last30GameTotals[gid] = (last30GameTotals[gid] || 0) + sec;
          if (sec > topGameSec) {
            topGameSec = sec;
            topGameId = gid;
          }
        }
      }
      const topTitle = topGameId
        ? this.db.years?.[yKey]?.games?.[topGameId]?.title ||
          this.db.gamesCatalog?.[topGameId]?.title ||
          topGameId
        : null;

      last30Days.push({
        dateKey,
        weekdayIndex: (d.getDay() + 6) % 7,
        dayNumber: d.getDate(),
        monthNumber: d.getMonth() + 1,
        totalSeconds: totalSec,
        sessions,
        topGameId,
        topGameTitle: topTitle,
      });
    }

    const buildTopGamesList = (totalsMap, periodTotalSec) =>
      Object.entries(totalsMap)
        .map(([gameId, sec]) => ({
          gameId,
          title:
            yrRec?.games?.[gameId]?.title ||
            this.db.gamesCatalog?.[gameId]?.title ||
            gameId,
          platform:
            yrRec?.games?.[gameId]?.platform ||
            this.db.gamesCatalog?.[gameId]?.platform ||
            'local',
          totalSeconds: sec,
          sharePercent:
            periodTotalSec > 0 ? Math.round((sec / periodTotalSec) * 1000) / 10 : 0,
        }))
        .sort((a, b) => b.totalSeconds - a.totalSeconds)
        .slice(0, 8);

    const topLast7Games = buildTopGamesList(last7GameTotals, last7TotalSeconds);
    const topLast30Games = buildTopGamesList(last30GameTotals, last30TotalSeconds);

    // 6. Recent chronological sessions across all archived years (newest first, up to 20)
    const allSessions = [];
    for (const yKey of Object.keys(this.db.years || {})) {
      const ySessions = this.db.years[yKey]?.sessions;
      if (Array.isArray(ySessions)) {
        for (const s of ySessions) {
          if (s && s.durationSeconds > 0) allSessions.push(s);
        }
      }
    }
    allSessions.sort((a, b) => (b.endedAt || b.startedAt || 0) - (a.endedAt || a.startedAt || 0));
    const recentSessions = allSessions.slice(0, 20);

    return {
      year: now.getFullYear(),
      month: now.getMonth() + 1,
      last7Days,
      last7TotalSeconds,
      last7TotalSessions,
      previous7TotalSeconds,
      topLast7Games,
      last30Days,
      last30TotalSeconds,
      last30TotalSessions,
      topLast30Games,
      monthTotalSeconds,
      monthTotalSessions,
      monthActiveDays,
      topMonthGames,
      recentSessions,
      currentStreakDays,
      totalDaysArchived: overview.totalDaysRecorded,
      totalSecondsYear: overview.currentYearSeconds,
      availableYears: overview.years,
    };
  }
}

module.exports = {
  WRAPPED_FILENAME,
  WrappedStore,
  splitIntervalByLocalHour,
  getLocalDateKey,
  getLocalYearKey,
  getLocalIsoWeekday,
};
