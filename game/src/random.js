// random.js — mulberry32, a tiny seeded RNG: the same seed always deals the same
// pieces, so screenshot scenes and the Rain button are reproducible.

export function makeRng(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Pick one entry of `list` with the seeded RNG. */
export function pick(rng, list) {
  return list[Math.floor(rng() * list.length) % list.length];
}
