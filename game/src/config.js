// config.js — the sandbox's fixed logical stage and tuning constants. The stage is a
// 1280x720 world; the canvas letterboxes it into whatever window it is given.

export const STAGE = { width: 1280, height: 720, groundTop: 684 };

export const STEP = 1 / 60;          // fixed physics timestep, seconds
export const SUBSTEPS = 4;           // physics substeps per STEP (stacks need the rate)
export const ITERATIONS = 20;        // impulse solver iterations per substep
export const GRAVITY = 1500;         // px/s^2, weighty at this scale

export const MAX_BODIES = 220;       // beyond this the oldest loose piece is recycled

/** Candy palette, one colour per piece kind, with a darker edge drawn from the same hue. */
export const PALETTE = {
  box:   { fill: '#ffb52e', edge: '#c07f10' },
  ball:  { fill: '#ff5a5a', edge: '#c23333' },
  tri:   { fill: '#3fd68f', edge: '#239963' },
  penta: { fill: '#b78bff', edge: '#8459d6' },
  plank: { fill: '#e0a458', edge: '#a8742f' },
  heavy: { fill: '#5b6b82', edge: '#39445a' },
};
