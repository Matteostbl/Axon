import type { Game } from '../types/game';

const prefetchedUrls = new Set<string>();
const retainedImages: HTMLImageElement[] = [];
// Keep decoded bitmap cache lean (~28 images max instead of 120) to protect RAM & GPU VRAM!
const MAX_RETAINED = 28;

export function prefetchImageUrl(url?: string | null): void {
  if (!url || prefetchedUrls.has(url)) return;
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;

  prefetchedUrls.add(url);
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  retainedImages.push(img);

  if (retainedImages.length > MAX_RETAINED) {
    const oldest = retainedImages.shift();
    if (oldest) {
      prefetchedUrls.delete(oldest.src);
      oldest.src = '';
    }
  }
}

export function prefetchGameDetailMedia(game: Pick<Game, 'heroUrl' | 'logoUrl' | 'coverUrl'>): void {
  prefetchImageUrl(game.heroUrl);
  prefetchImageUrl(game.logoUrl);
  prefetchImageUrl(game.coverUrl);
}

/**
 * Releases all retained in-memory decoded images when AXON enters background / Game Eco-Mode
 * so Chromium frees decoded RAM & GPU texture memory immediately for running games.
 */
export function purgePreloadedImages(): void {
  while (retainedImages.length > 0) {
    const img = retainedImages.pop();
    if (img) {
      img.src = '';
    }
  }
  prefetchedUrls.clear();
}
