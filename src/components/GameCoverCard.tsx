import { memo, useEffect, useState } from 'react';
import type { Game } from '../types/game';
import { prefetchGameDetailMedia } from '../services/imagePreload';

interface GameCoverCardProps {
  game: Game;
  focused?: boolean;
  priority?: boolean;
  onClick: () => void;
  onContextMenu?: (e: React.MouseEvent) => void;
  size?: 'grid' | 'tv-default' | 'tv-focused';
}

const FALLBACK_GRADIENTS = [
  'from-[#1B1F2E] via-[#12141D] to-[#08090D]',
  'from-[#261A18] via-[#151214] to-[#08090D]',
  'from-[#172326] via-[#101619] to-[#08090D]',
  'from-[#211B2B] via-[#131119] to-[#08090D]',
];

export const GameCoverCard = memo(function GameCoverCard({
  game,
  focused = false,
  priority = false,
  onClick,
  onContextMenu,
  size = 'grid',
}: GameCoverCardProps) {
  const [imgSrc, setImgSrc] = useState<string | null>(
    game.coverUrl || game.coverFallbackUrl || null
  );
  const [triedFallback, setTriedFallback] = useState(false);
  const [hovered, setHovered] = useState(false);

  useEffect(() => {
    setImgSrc(game.coverUrl || game.coverFallbackUrl || null);
    setTriedFallback(false);
  }, [game.coverUrl, game.coverFallbackUrl]);

  const [attempt, setAttempt] = useState(0);
  useEffect(() => { setAttempt(0); }, [game.coverUrl, game.coverFallbackUrl]);
  useEffect(() => {
    if (imgSrc || !(game.coverUrl || game.coverFallbackUrl)) return;
    const retry = () => {
      setAttempt(n => n + 1);
      setTriedFallback(false);
      setImgSrc(game.coverUrl || game.coverFallbackUrl || null);
    };
    const timer = attempt < 2 ? window.setTimeout(retry, attempt ? 20000 : 4000) : undefined;
    window.addEventListener('online', retry);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('online', retry);
    };
  }, [imgSrc, attempt, game.coverUrl, game.coverFallbackUrl]);

  const cover = imgSrc && window.komaWindow &&
    /^https:\/\/(?:shared|cdn|media)(?:\.(?:fastly|cloudflare|akamai))?\.steamstatic\.com\/(?:store_item_assets\/)?steam\/apps\/\d+\/(?:[a-f0-9]{32,64}\/)?(?:library_(?:capsule|600x900)(?:_2x)?|header(?:_alt\d*)?)\.(?:jpg|jpeg|png|webp)(?:\?|$)/i.test(imgSrc)
    ? 'koma-art://steam/image?src=' + encodeURIComponent(imgSrc) + '&retry=' + attempt
    : imgSrc || undefined;

  const handleImgError = () => {
    if (!triedFallback && game.coverFallbackUrl && imgSrc !== game.coverFallbackUrl) {
      setTriedFallback(true);
      setImgSrc(game.coverFallbackUrl);
    } else {
      setImgSrc(null);
    }
  };

  const hashIdx =
    game.title.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0) %
    FALLBACK_GRADIENTS.length;

  const isTv = size === 'tv-focused' || size === 'tv-default';
  const showHalo = focused || hovered;

  // Exact consistent dimensions paired with FullscreenTV's mathematical scroll calculation
  const sizeClass =
    size === 'tv-focused'
      ? 'h-[354px] w-[236px] xl:h-[414px] xl:w-[276px] 2xl:h-[474px] 2xl:w-[316px] rounded-[24px] shrink-0 transition-[width,height,border-radius] duration-220 ease-[cubic-bezier(0.16,1,0.3,1)]'
      : size === 'tv-default'
        ? 'h-[270px] w-[180px] xl:h-[312px] xl:w-[208px] 2xl:h-[360px] 2xl:w-[240px] rounded-[20px] shrink-0 opacity-80 hover:opacity-100 transition-[width,height,border-radius,opacity] duration-220 ease-[cubic-bezier(0.16,1,0.3,1)]'
        : 'aspect-[2/3] w-full rounded-[18px]';

  return (
    <button
      type="button"
      onClick={onClick}
      onContextMenu={onContextMenu}
      onMouseEnter={() => {
        setHovered(true);
        prefetchGameDetailMedia(game);
      }}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setHovered(true)}
      onBlur={() => setHovered(false)}
      data-focused={focused ? 'true' : 'false'}
      aria-label={game.title}
      className={`${isTv ? 'group relative block cursor-pointer text-left focus:outline-none' : 'koma-cover-hover group relative block cursor-pointer text-left focus:outline-none'} ${sizeClass}`}
    >
      {/* Radiant Ambilight colored halo — ONLY mounted on hovered/focused card for 120fps grid scrolling! */}
      {showHalo &&
        (imgSrc ? (
          <img
            src={cover}
            alt=""
            aria-hidden="true"
            decoding="async"
            className={`pointer-events-none absolute -inset-[3px] -z-10 h-[calc(100%+6px)] w-[calc(100%+6px)] rounded-[22px] object-cover blur-[22px] saturate-[1.85] transition-opacity duration-200 ease-out ${
              focused ? 'opacity-65' : 'opacity-85'
            }`}
          />
        ) : (
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute -inset-[3px] -z-10 rounded-[22px] bg-white/25 blur-[20px] transition-opacity duration-200 ${
              focused ? 'opacity-50' : 'opacity-65'
            }`}
          />
        ))}

      {/* Clipped Cover Surface */}
      <span
        className={`relative z-10 block h-full w-full overflow-hidden rounded-[inherit] bg-[#111319] transition-shadow duration-220 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          size === 'tv-focused'
            ? 'koma-ps5-tile-focus'
            : 'shadow-[0_6px_18px_-6px_rgba(0,0,0,0.55)] group-hover:shadow-[0_24px_48px_-10px_rgba(0,0,0,0.9)]'
        }`}
      >
        {imgSrc ? (
          <img
            src={cover}
            loading={priority || focused ? 'eager' : 'lazy'}
            fetchPriority={priority || focused ? 'high' : 'auto'}
            alt={game.title}
            decoding="async"
            onError={handleImgError}
            className="block h-full w-full object-cover"
          />
        ) : (
          <span
            className={`flex h-full w-full flex-col justify-between bg-gradient-to-br p-4 ${FALLBACK_GRADIENTS[hashIdx]}`}
          >
            <span className="text-[10px] font-semibold tracking-[0.14em] text-white/35">
              {game.platform}
            </span>
            <span className="line-clamp-3 text-base leading-snug font-bold text-white/85">
              {game.title}
            </span>
          </span>
        )}

        {/* Luminous diagonal sheen */}
        <span
          aria-hidden="true"
          className={`koma-sheen pointer-events-none absolute inset-0 rounded-[inherit] transition-opacity duration-180 ${
            focused
              ? 'opacity-80'
              : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100'
          }`}
        />
      </span>
    </button>
  );
});
