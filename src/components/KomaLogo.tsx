import axonIconUrl from '../assets/axon-icon.png';

interface KomaLogoProps {
  size?: number;
  className?: string;
}

/**
 * Isolated AXON brand mark component — renders the official transparent AXON squircle app icon.
 */
export function KomaLogo({ size = 20, className = '' }: KomaLogoProps) {
  return (
    <img
      src={axonIconUrl}
      width={size}
      height={size}
      alt="AXON"
      draggable={false}
      style={{ width: size, height: size }}
      className={`shrink-0 select-none object-contain ${className}`}
    />
  );
}
