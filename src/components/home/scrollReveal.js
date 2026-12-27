// Shared scroll-reveal variants for grids of cards on the home page -
// children fade/slide in one after another instead of the whole grid
// appearing as a single block, so scrolling down actually feels animated.
export const staggerContainer = {
  hidden: {},
  show: { transition: { staggerChildren: 0.08 } },
};

export const revealItem = {
  hidden: { opacity: 0, y: 16 },
  show: { opacity: 1, y: 0, transition: { duration: 0.45, ease: [0.16, 1, 0.3, 1] } },
};
