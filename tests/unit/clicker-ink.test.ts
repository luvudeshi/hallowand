import { describe, expect, it } from 'vitest';
import {
  beginStroke,
  clearAllInk,
  clearSlide,
  createInk,
  endStroke,
  extendStroke,
  strokesFor,
} from '../../apps/clicker/src/logic/ink';

describe('clicker ink', () => {
  it('starts with no strokes', () => {
    const ink = createInk(3);
    expect(strokesFor(ink, 0)).toEqual([]);
    expect(ink.open).toBeNull();
  });

  it('draws a stroke from several points', () => {
    let ink = beginStroke(createInk(3), 1, 0.1, 0.2);
    ink = extendStroke(ink, 1, 0.3, 0.4);
    ink = extendStroke(ink, 1, 0.5, 0.6);
    expect(strokesFor(ink, 1)).toEqual([
      {
        points: [
          { x: 0.1, y: 0.2 },
          { x: 0.3, y: 0.4 },
          { x: 0.5, y: 0.6 },
        ],
      },
    ]);
    expect(ink.open).toBe(1);
  });

  it('keeps strokes oldest first and separate after a stroke ends', () => {
    let ink = endStroke(extendStroke(beginStroke(createInk(2), 0, 0, 0), 0, 1, 1));
    ink = endStroke(beginStroke(ink, 0, 0.5, 0.5));
    expect(strokesFor(ink, 0).map((s) => s.points.length)).toEqual([2, 1]);
    expect(ink.open).toBeNull();
  });

  it('starts a stroke when extend is called with none open', () => {
    const ink = extendStroke(createInk(2), 0, 0.2, 0.2);
    expect(strokesFor(ink, 0)).toHaveLength(1);
    expect(ink.open).toBe(0);
  });

  it('starts a new stroke when extend is called for another slide', () => {
    let ink = beginStroke(createInk(3), 0, 0.1, 0.1);
    ink = extendStroke(ink, 2, 0.5, 0.5);
    expect(strokesFor(ink, 0)[0]?.points).toHaveLength(1);
    expect(strokesFor(ink, 2)).toHaveLength(1);
    expect(ink.open).toBe(2);
  });

  it('closes the open stroke when a new one begins', () => {
    let ink = beginStroke(createInk(2), 0, 0.1, 0.1);
    ink = beginStroke(ink, 0, 0.9, 0.9);
    ink = extendStroke(ink, 0, 0.8, 0.8);
    expect(strokesFor(ink, 0).map((s) => s.points.length)).toEqual([1, 2]);
  });

  it('clamps coordinates into 0..1', () => {
    let ink = beginStroke(createInk(1), 0, -5, 7);
    ink = extendStroke(ink, 0, Infinity, -Infinity);
    expect(strokesFor(ink, 0)[0]?.points).toEqual([{ x: 0, y: 1 }]);
    ink = extendStroke(ink, 0, 1.5, -0.5);
    expect(strokesFor(ink, 0)[0]?.points[1]).toEqual({ x: 1, y: 0 });
  });

  it('stores negative zero as zero', () => {
    const p = strokesFor(beginStroke(createInk(1), 0, -0, -0), 0)[0]?.points[0];
    expect(Object.is(p?.x, 0)).toBe(true);
    expect(Object.is(p?.y, 0)).toBe(true);
  });

  it('ignores points that are not finite numbers', () => {
    const ink = createInk(1);
    expect(beginStroke(ink, 0, NaN, 0.5)).toBe(ink);
    expect(extendStroke(ink, 0, 0.5, Infinity)).toBe(ink);
  });

  it('ignores slides outside the deck', () => {
    const ink = createInk(2);
    expect(beginStroke(ink, 2, 0.5, 0.5)).toBe(ink);
    expect(beginStroke(ink, -1, 0.5, 0.5)).toBe(ink);
    expect(extendStroke(ink, 0.5, 0.5, 0.5)).toBe(ink);
    expect(clearSlide(ink, 9)).toBe(ink);
  });

  it('clears one slide and leaves the others', () => {
    let ink = endStroke(beginStroke(createInk(3), 0, 0.1, 0.1));
    ink = endStroke(beginStroke(ink, 1, 0.2, 0.2));
    const other = strokesFor(ink, 1);
    ink = clearSlide(ink, 0);
    expect(strokesFor(ink, 0)).toEqual([]);
    expect(strokesFor(ink, 1)).toBe(other);
  });

  it('closes the open stroke when its slide is cleared', () => {
    const ink = clearSlide(beginStroke(createInk(2), 1, 0.5, 0.5), 1);
    expect(ink.open).toBeNull();
    expect(strokesFor(ink, 1)).toEqual([]);
  });

  it('keeps the open stroke when another slide is cleared', () => {
    let ink = endStroke(beginStroke(createInk(2), 0, 0.1, 0.1));
    ink = beginStroke(ink, 1, 0.5, 0.5);
    expect(clearSlide(ink, 0).open).toBe(1);
  });

  it('clears everything', () => {
    let ink = beginStroke(createInk(2), 0, 0.1, 0.1);
    ink = beginStroke(ink, 1, 0.2, 0.2);
    ink = clearAllInk(ink);
    expect(strokesFor(ink, 0)).toEqual([]);
    expect(strokesFor(ink, 1)).toEqual([]);
    expect(ink.open).toBeNull();
  });

  it('does not change its input', () => {
    const a = beginStroke(createInk(2), 0, 0.1, 0.1);
    const snapshot = JSON.stringify(a);
    extendStroke(a, 0, 0.2, 0.2);
    clearSlide(a, 0);
    endStroke(a);
    expect(JSON.stringify(a)).toBe(snapshot);
  });
});
