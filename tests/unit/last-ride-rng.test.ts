import { describe, expect, it } from 'vitest';
import { hash01, nextRandom, normaliseSeed } from '../../apps/last-ride/src/logic/rng';

describe('last-ride rng', () => {
  it('normaliseSeed maps odd numbers to uint32', () => {
    expect(normaliseSeed(0)).toBe(0);
    expect(normaliseSeed(42)).toBe(42);
    expect(normaliseSeed(3.9)).toBe(3);
    expect(normaliseSeed(-1)).toBe(4294967295);
    expect(normaliseSeed(2 ** 32 + 5)).toBe(5);
    expect(normaliseSeed(Number.NaN)).toBe(0);
    expect(normaliseSeed(Infinity)).toBe(0);
    expect(normaliseSeed(-Infinity)).toBe(0);
  });

  it('nextRandom is a fixed sequence for a fixed state', () => {
    const a = nextRandom(1);
    const b = nextRandom(1);
    expect(a).toEqual(b);
    const second = nextRandom(a.state);
    expect(second.state).not.toBe(a.state);
    expect(second.value).not.toBe(a.value);
  });

  it('nextRandom does not get stuck at state 0', () => {
    let s = 0;
    const seen = new Set<number>();
    for (let i = 0; i < 50; i++) {
      const r = nextRandom(s);
      seen.add(r.value);
      s = r.state;
    }
    expect(seen.size).toBe(50);
  });

  it('hash01 is stable and varies with seed and index', () => {
    expect(hash01(7, 3)).toBe(hash01(7, 3));
    expect(hash01(7, 3)).not.toBe(hash01(7, 4));
    expect(hash01(7, 3)).not.toBe(hash01(8, 3));
  });
});
