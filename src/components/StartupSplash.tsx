import { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import axonIconUrl from '../assets/axon-icon.png';

interface StartupSplashProps {
  visible: boolean;
  loadingLabel?: string;
  loadingSub?: string;
  isStillLoading: boolean;
  onDismiss: () => void;
}

const LETTERS = ['A', 'X', 'O', 'N'];

export function StartupSplash({
  visible,
  loadingLabel,
  loadingSub,
  isStillLoading,
  onDismiss,
}: StartupSplashProps) {
  useEffect(() => {
    if (!visible) return;
    const onKey = (e: KeyboardEvent) => {
      if (!isStillLoading && (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ')) {
        onDismiss();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visible, isStillLoading, onDismiss]);

  // Charge target reflects real app readiness: rises smoothly while loading, surges to 100% once loaded
  const chargeLevel = isStillLoading ? 0.65 : 1;

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="axon-startup-splash"
          initial={{ opacity: 1 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, scale: 1.03, filter: 'blur(6px)' }}
          transition={{ duration: 0.48, ease: [0.16, 1, 0.3, 1] }}
          onClick={() => {
            if (!isStillLoading) onDismiss();
          }}
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center overflow-hidden bg-[#050609] select-none"
        >
          {/* Ambient studio violet bloom behind the rounded-square icon — rises & brightens as loading finishes */}
          <motion.div
            aria-hidden="true"
            initial={{ opacity: 0, scale: 0.6, y: 48 }}
            animate={{
              opacity: isStillLoading ? [0.22, 0.38, 0.25] : 0.72,
              scale: isStillLoading ? 0.92 : 1.16,
              y: isStillLoading ? 28 : 10,
            }}
            transition={
              isStillLoading
                ? {
                    opacity: { duration: 1.6, repeat: Infinity, ease: 'easeInOut' },
                    scale: { duration: 0.85, ease: [0.16, 1, 0.3, 1] },
                    y: { duration: 0.85, ease: [0.16, 1, 0.3, 1] },
                  }
                : { duration: 0.85, delay: 0.22, ease: [0.16, 1, 0.3, 1] }
            }
            className="pointer-events-none absolute h-[440px] w-[440px] rounded-full blur-[120px]"
            style={{
              background:
                'radial-gradient(circle, rgba(var(--koma-accent-rgb), 0.36) 0%, rgba(var(--koma-ambient-rgb), 0.24) 40%, rgba(5, 6, 9, 0) 72%)',
            }}
          />

          {/* Center AXON App Icon (True Rounded Square + Clean Fade-In + Rising Violet Gradient) */}
          <div className="relative z-10 flex flex-col items-center">
            <motion.div
              initial={{ opacity: 0, scale: 0.92, filter: 'blur(6px)' }}
              animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
              transition={{ duration: 0.62, ease: [0.16, 1, 0.3, 1] }}
              className="relative h-[136px] w-[136px] overflow-hidden rounded-[30px] bg-[#090A0F] shadow-[0_24px_64px_rgba(0,0,0,0.85)]"
            >
              {/* Layer 1: Official AXON icon in dimmed smoked-obsidian state (pure smooth fade-in, no stroke drawing) */}
              <img
                src={axonIconUrl}
                alt="AXON"
                draggable={false}
                className="h-full w-full scale-[1.04] object-cover"
                style={{
                  filter: 'grayscale(1) brightness(0.76) contrast(1.06)',
                }}
              />

              {/* Layer 2: Full vibrant AXON icon with signature violet gradient rising cleanly from the bottom */}
              <motion.div
                aria-hidden="true"
                initial={{ clipPath: 'inset(100% 0% 0% 0%)', opacity: 0.4 }}
                animate={{
                  clipPath: isStillLoading ? 'inset(42% 0% 0% 0%)' : 'inset(0% 0% 0% 0%)',
                  opacity: chargeLevel,
                }}
                transition={{
                  clipPath: { duration: 1.05, delay: 0.2, ease: [0.16, 1, 0.3, 1] },
                  opacity: { duration: 0.85, delay: 0.2, ease: [0.16, 1, 0.3, 1] },
                }}
                className="pointer-events-none absolute inset-0"
              >
                <img
                  src={axonIconUrl}
                  alt=""
                  draggable={false}
                  className="h-full w-full scale-[1.04] object-cover"
                />
              </motion.div>

              {/* Soft inner rising violet glow glaze to blend the charge line seamlessly */}
              <motion.div
                aria-hidden="true"
                initial={{ y: '75%', opacity: 0 }}
                animate={{
                  y: isStillLoading ? '30%' : '0%',
                  opacity: isStillLoading ? 0.45 : 0.72,
                }}
                transition={{ duration: 1.0, delay: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="pointer-events-none absolute inset-0 mix-blend-screen"
                style={{
                  background:
                    'radial-gradient(ellipse 90% 55% at 50% 100%, rgba(var(--koma-accent-rgb), 0.42) 0%, rgba(var(--koma-ambient-rgb), 0.14) 55%, rgba(0, 0, 0, 0) 100%)',
                }}
              />

            </motion.div>

            {/* Minimal tracked A X O N wordmark — soft fade-in */}
            <div className="mt-7 flex items-center gap-[0.4em] pl-[0.4em]">
              {LETTERS.map((ch, idx) => (
                <motion.span
                  key={ch}
                  initial={{ opacity: 0, y: 5, filter: 'blur(4px)' }}
                  animate={{ opacity: 0.94, y: 0, filter: 'blur(0px)' }}
                  transition={{
                    duration: 0.52,
                    delay: 0.28 + idx * 0.055,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                  className="text-[22px] font-bold tracking-tight text-white/95"
                >
                  {ch}
                </motion.span>
              ))}
            </div>

            {/* Only display subtle loading text if cold initial scan is still running */}
            {isStillLoading && loadingLabel && (
              <motion.div
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, delay: 0.5 }}
                className="mt-3 text-center"
              >
                <div className="text-xs font-medium text-white/65">{loadingLabel}</div>
                {loadingSub && (
                  <div className="mt-1 text-[11px] text-white/35">{loadingSub}</div>
                )}
              </motion.div>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
