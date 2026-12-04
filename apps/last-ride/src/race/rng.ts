// Seeded randomness for the race layer. Pure functions only: no Math.random, no hidden state.

const TWO_POW_32 = 4294967296;

/** Stateless hash of three integers to [0, 1). Used for the rivals' lane wishes. */
export function hash3(a: number, b: number, c: number): number {
  let h = (a >>> 0) ^ Math.imul(b | 0, 0x9e3779b1) ^ Math.imul(c | 0, 0x85ebca77);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  h ^= h >>> 16;
  return (h >>> 0) / TWO_POW_32;
}

/** One step of the mulberry32 generator. Returns a value in [0, 1) and the next state. */
export function nextRandom(state: number): { value: number; state: number } {
  const next = (state + 0x6d2b79f5) >>> 0;
  let t = next;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return { value: ((t ^ (t >>> 14)) >>> 0) / TWO_POW_32, state: next };
}

/** A shuffled copy of `items` (Fisher-Yates), with the generator state after it. */
export function shuffle<T>(items: readonly T[], state: number): { items: T[]; state: number } {
  const out = [...items];
  let s = state;
  for (let i = out.length - 1; i > 0; i -= 1) {
    const r = nextRandom(s);
    s = r.state;
    const j = Math.min(i, Math.floor(r.value * (i + 1)));
    const a = out[i] as T;
    out[i] = out[j] as T;
    out[j] = a;
  }
  return { items: out, state: s };
}
