import { describe, expect, it } from 'vitest';
import { createDeck, goTo, next, prev } from '../../apps/clicker/src/logic/deck';

describe('clicker deck', () => {
  it('starts on the first slide', () => {
    expect(createDeck(6)).toEqual({ pageCount: 6, index: 0 });
  });

  it('rounds the page count down', () => {
    expect(createDeck(6.9).pageCount).toBe(6);
  });

  it.each([0, -3, NaN, Infinity, -Infinity, 0.5])('treats %s pages as one page', (n) => {
    expect(createDeck(n)).toEqual({ pageCount: 1, index: 0 });
  });

  it('moves forward and back', () => {
    const d = createDeck(3);
    expect(next(d).index).toBe(1);
    expect(prev(next(d))).toEqual(d);
  });

  it('stays on the last slide when next is pressed there', () => {
    const last = goTo(createDeck(3), 2);
    expect(next(last)).toBe(last);
  });

  it('stays on the first slide when prev is pressed there', () => {
    const d = createDeck(3);
    expect(prev(d)).toBe(d);
  });

  it('clamps goTo', () => {
    const d = createDeck(5);
    expect(goTo(d, 99).index).toBe(4);
    expect(goTo(d, -99).index).toBe(0);
    expect(goTo(d, Infinity).index).toBe(4);
    expect(goTo(d, -Infinity).index).toBe(0);
  });

  it('rounds goTo towards zero', () => {
    const d = createDeck(5);
    expect(goTo(d, 2.9).index).toBe(2);
    expect(goTo(d, -0.5).index).toBe(0);
    expect(Object.is(goTo(goTo(d, 3), -0.5).index, 0)).toBe(true);
  });

  it('ignores NaN in goTo', () => {
    const d = goTo(createDeck(5), 3);
    expect(goTo(d, NaN)).toBe(d);
  });

  it('does not change its input', () => {
    const d = createDeck(4);
    next(d);
    goTo(d, 3);
    expect(d).toEqual({ pageCount: 4, index: 0 });
  });

  it('works for a one-slide deck', () => {
    const d = createDeck(1);
    expect(next(d)).toBe(d);
    expect(prev(d)).toBe(d);
    expect(goTo(d, 5)).toBe(d);
  });
});
