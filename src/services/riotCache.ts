import type { LibraryCachePayload } from '../types/electron';

// Retire only the scanner-generated TFT channel entry. Keep custom games and artwork intact.
export function withoutRiotChannel(cache: LibraryCachePayload): LibraryCachePayload {
  const games = cache.games.filter(game => {
    if (game.id !== 'riot-live' || game.platform !== 'riot' || game.source !== 'scanned') return true;
    const exe = (game.executablePath ?? '').replaceAll('\\', '/').toLowerCase();
    return !exe.endsWith('/teamfight tactics/live/tftclient.exe');
  });
  return games.length === cache.games.length ? cache : { ...cache, games };
}
