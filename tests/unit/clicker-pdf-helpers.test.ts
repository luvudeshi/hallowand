import { describe, expect, it } from 'vitest';
import { fitBox } from '../../apps/clicker/src/pdf/fit';
import { THUMBNAIL_LADDER, THUMBNAIL_MAX_CHARS } from '../../apps/clicker/src/pdf/thumbnail-ladder';

describe('clicker fitBox', () => {
  it('fits a 16:9 page into a 1920x1080 box exactly', () => {
    const r = fitBox(960, 540, 1920, 1080);
    expect(r).toMatchObject({ cssWidth: 1920, cssHeight: 1080, pixelWidth: 1920, pixelHeight: 1080, scale: 2 });
  });

  it('letterboxes a wide page in a tall box', () => {
    const r = fitBox(960, 540, 500, 1000);
    expect(r.cssWidth).toBe(500);
    expect(r.cssHeight).toBeCloseTo(281.25, 9);
  });

  it('pillarboxes a tall page in a wide box', () => {
    const r = fitBox(612, 792, 2000, 792);
    expect(r.cssHeight).toBe(792);
    expect(r.cssWidth).toBeCloseTo(612, 9);
  });

  it('multiplies the backing size by the pixel ratio but not the CSS size', () => {
    const r = fitBox(960, 540, 800, 450, 2);
    expect(r.cssWidth).toBe(800);
    expect(r.pixelWidth).toBe(1600);
    expect(r.pixelHeight).toBe(900);
    expect(r.scale).toBeCloseTo(1600 / 960, 12);
  });

  it('rounds the backing size to whole pixels', () => {
    const r = fitBox(612, 792, 333, 333, 1.5);
    expect(Number.isInteger(r.pixelWidth)).toBe(true);
    expect(Number.isInteger(r.pixelHeight)).toBe(true);
  });

  it('never returns a zero-sized canvas', () => {
    const r = fitBox(10000, 1, 1, 1);
    expect(r.pixelWidth).toBeGreaterThanOrEqual(1);
    expect(r.pixelHeight).toBeGreaterThanOrEqual(1);
  });

  it.each([0, -5, NaN, Infinity])('treats %s as 1', (bad) => {
    for (const r of [fitBox(bad, 540, 100, 100), fitBox(960, bad, 100, 100), fitBox(960, 540, bad, 100), fitBox(960, 540, 100, bad), fitBox(960, 540, 100, 100, bad)]) {
      expect(Number.isFinite(r.scale) && r.scale > 0).toBe(true);
      expect(r.pixelWidth).toBeGreaterThanOrEqual(1);
    }
  });
});

describe('clicker thumbnail ladder', () => {
  it('limits the data URL to 40 000 characters', () => {
    expect(THUMBNAIL_MAX_CHARS).toBe(40_000);
  });

  it('starts at 320 wide and ends small', () => {
    expect(THUMBNAIL_LADDER[0]?.width).toBe(320);
    expect(THUMBNAIL_LADDER.at(-1)?.width).toBeLessThanOrEqual(80);
  });

  it('only gets smaller', () => {
    for (let i = 1; i < THUMBNAIL_LADDER.length; i++) {
      const a = THUMBNAIL_LADDER[i - 1];
      const b = THUMBNAIL_LADDER[i];
      expect(b?.width).toBeLessThanOrEqual(a?.width ?? 0);
      expect(b?.quality).toBeLessThanOrEqual(a?.quality ?? 0);
      expect(b?.width !== a?.width || b?.quality !== a?.quality).toBe(true);
    }
  });

  it('has valid widths and qualities', () => {
    for (const s of THUMBNAIL_LADDER) {
      expect(s.width).toBeGreaterThan(0);
      expect(s.quality).toBeGreaterThan(0);
      expect(s.quality).toBeLessThanOrEqual(1);
    }
  });
});
