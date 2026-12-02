export const AETHER_SPRINGS = {
  sidebarMorph: { type: 'spring' as const, stiffness: 280, damping: 28, mass: 0.9 },
  cardLift: { type: 'spring' as const, stiffness: 420, damping: 24 },
  switchDetent: { type: 'spring' as const, stiffness: 520, damping: 32 },
  pillSlide: { type: 'spring' as const, stiffness: 360, damping: 30 },
};

export const AETHER_EASINGS = {
  radialWipe: [0.22, 1, 0.36, 1] as const,
  countUp: [0.22, 1, 0.36, 1] as const,
};

export const STAGGER_CONTAINER = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: { staggerChildren: 0.045 },
  },
};

export const STAGGER_ITEM = {
  hidden: { opacity: 0, y: 12 },
  show: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.32, ease: [0.22, 1, 0.36, 1] as const },
  },
};
