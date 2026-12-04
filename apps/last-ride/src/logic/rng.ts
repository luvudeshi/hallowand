// Seeded randomness. Pure functions only: no Math.random, no hidden state.

const TWO_POW_32 = 4294967296;

/** Map any number to an unsigned 32-bit integer. Non-finite values become 0. */
export function normaliseSeed(seed: number): number {
  if (!Number.isFinite(seed)) return 0;
  return Math.floor(seed) >>> 0;
}

/** Stateless hash of (seed, index) to [0, 1). Used for the road's bends. */
export function hash01(seed: number, index: number): number {
  let h = (normaliseSeed(seed) ^ Math.imul(Math.trunc(index) | 0, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / TWO_POW_32;
}

/** One step of mulberry32. Returns a value in [0, 1) and the next generator state. */
export function nextRandom(state: number): { value: number; state: number } {
  const next = (state + 0x6d2b79f5) >>> 0;
  let t = next;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return { value: ((t ^ (t >>> 14)) >>> 0) / TWO_POW_32, state: next };
}
