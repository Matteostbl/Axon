import { AnimatePresence, motion } from 'framer-motion';
import { KomaLogo } from './KomaLogo';

interface ConsoleBootTransitionProps {
  visible: boolean;
  language: 'fr' | 'en';
  onDismiss: () => void;
}

const LETTERS = ['A', 'X', 'O', 'N'];

export function ConsoleBootTransition({
  visible,
  language,
  onDismiss,
}: ConsoleBootTransitionProps) {
  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="koma-console-boot"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, scale: 1.045, filter: 'blur(6px)' }}
          transition={{
            opacity: { duration: 0.34, ease: [0.16, 1, 0.3, 1] },
            scale: { duration: 0.46, ease: [0.16, 1, 0.3, 1] },
            filter: { duration: 0.42, ease: [0.16, 1, 0.3, 1] },
          }}
          onClick={onDismiss}
          className="fixed inset-0 z-[95] flex flex-col items-center justify-center overflow-hidden bg-[#050609] select-none"
        >
          {/* PS5-style volumetric obsidian-amber aura expanding smoothly */}
          <motion.div
            aria-hidden="true"
            initial={{ opacity: 0, scale: 0.55 }}
            animate={{ opacity: [0, 0.95, 0.72], scale: [0.55, 1.25, 1.4] }}
            transition={{ duration: 0.95, ease: [0.16, 1, 0.3, 1] }}
            className="pointer-events-none absolute h-[640px] w-[640px] rounded-full blur-[130px]"
            style={{
              background:
                'radial-gradient(circle, rgba(var(--koma-accent-rgb), 0.28) 0%, rgba(77, 47, 181, 0.14) 40%, rgba(5, 6, 9, 0) 70%)',
            }}
          />

          {/* Horizontal console light-bar sweep (signature PS5 horizon ribbon) */}
          <motion.div
            aria-hidden="true"
            initial={{ opacity: 0, scaleX: 0.08 }}
            animate={{ opacity: [0, 0.9, 0.25], scaleX: [0.08, 1.35, 1.6] }}
            transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
            className="pointer-events-none absolute h-[1.5px] w-[72vw] max-w-[920px]"
            style={{
              background:
                'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(var(--koma-accent-rgb),0.55) 32%, rgba(255,255,255,0.9) 50%, rgba(var(--koma-accent-rgb),0.55) 68%, rgba(255,255,255,0) 100%)',
              boxShadow: '0 0 28px rgba(var(--koma-accent-rgb), 0.45)',
            }}
          />

          {/* Secondary soft diagonal light mist */}
          <motion.div
            aria-hidden="true"
            initial={{ opacity: 0, x: -160 }}
            animate={{ opacity: [0, 0.32, 0], x: [-160, 160] }}
            transition={{ duration: 0.95, ease: [0.16, 1, 0.3, 1] }}
            className="pointer-events-none absolute h-[240px] w-[55vw] rotate-[-12deg] blur-[80px]"
            style={{
              background:
                'linear-gradient(90deg, transparent 0%, rgba(var(--koma-accent-rgb),0.22) 50%, transparent 100%)',
            }}
          />

          {/* Center Console Mark Lockup */}
          <div className="relative z-10 flex flex-col items-center">
            <motion.div
              initial={{ opacity: 0, scale: 0.86, filter: 'blur(10px)' }}
              animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
              transition={{ duration: 0.48, ease: [0.16, 1, 0.3, 1] }}
              className="mb-7 flex items-center justify-center rounded-[28px] shadow-[0_28px_80px_rgba(0,0,0,0.85),0_0_64px_rgba(var(--koma-accent-rgb),0.32)]"
            >
              <KomaLogo size={98} />
            </motion.div>

            <div className="flex items-center gap-[0.42em] pl-[0.42em]">
              {LETTERS.map((ch, idx) => (
                <motion.span
                  key={ch}
                  initial={{ opacity: 0, y: 10, filter: 'blur(6px)' }}
                  animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                  transition={{
                    duration: 0.42,
                    delay: 0.08 + idx * 0.045,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                  className="text-[34px] font-extrabold tracking-tight text-white/95"
                >
                  {ch}
                </motion.span>
              ))}
            </div>

            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.36, delay: 0.26, ease: [0.16, 1, 0.3, 1] }}
              className="mt-4 flex items-center gap-3 text-[11px] font-semibold tracking-[0.32em] text-koma-accent/85 uppercase"
            >
              <span className="h-[1px] w-7 bg-koma-accent/45" />
              <span>{language === 'fr' ? 'MODE CONSOLE' : 'CONSOLE MODE'}</span>
              <span className="h-[1px] w-7 bg-koma-accent/45" />
            </motion.div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
