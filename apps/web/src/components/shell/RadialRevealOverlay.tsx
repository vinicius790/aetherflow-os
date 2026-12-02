import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence, animate } from 'motion/react';
import { AETHER_EASINGS } from '@aether/design-tokens';

/**
 * Circular Radial Reveal Mask de inicialização com contador percentual coral
 * (Ref: BCB55635 Dashboard V29 F11–F24).
 */
export const RadialRevealOverlay: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [pct, setPct] = useState(0);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setDone(true);
      return;
    }

    const ctrl = animate(0, 100, {
      duration: 0.65,
      ease: AETHER_EASINGS.radialWipe,
      onUpdate: (v) => setPct(Math.round(v)),
      onComplete: () => setDone(true),
    });
    return () => ctrl.stop();
  }, []);

  return (
    <div className="relative min-h-screen w-full">
      <motion.div
        initial={{ clipPath: 'circle(0% at 6% 8%)', opacity: 0.9 }}
        animate={{ clipPath: 'circle(160% at 6% 8%)', opacity: 1 }}
        transition={{ duration: 0.72, ease: AETHER_EASINGS.radialWipe }}
      >
        {children}
      </motion.div>

      <AnimatePresence>
        {!done && (
          <motion.div
            initial={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center"
          >
            <div className="rounded-2xl bg-slate-950/80 px-5 py-3 shadow-2xl backdrop-blur-md">
              <span className="font-mono-tabular text-2xl font-extrabold text-[#ff5d4d]">
                {pct}%
              </span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
