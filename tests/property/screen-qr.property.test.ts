import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { matrixFromBytes, qrPath, qrSpan } from '../../kit/src/screen/qr';

interface Rect {
  x: number;
  y: number;
  w: number;
}

/** Read the path back into its rectangles. Fails the test if anything else is in it. */
function rectsOf(path: string): Rect[] {
  const rects: Rect[] = [];
  let rest = path;
  const one = /^M(\d+) (\d+)h(\d+)v1h-(\d+)z/;
  while (rest.length > 0) {
    const match = one.exec(rest);
    if (!match) throw new Error(`not a rectangle: ${rest.slice(0, 30)}`);
    expect(match[3]).toBe(match[4]);
    rects.push({ x: Number(match[1]), y: Number(match[2]), w: Number(match[3]) });
    rest = rest.slice(match[0].length);
  }
  return rects;
}

const matrixArb = fc
  .integer({ min: 0, max: 30 })
  .chain((size) => fc.tuple(fc.constant(size), fc.array(fc.constantFrom(0, 1), { minLength: size * size, maxLength: size * size })));

describe('kit-screen QR properties', () => {
  // Property 15 (kit-screen 3.5): for any square matrix, the rectangles in qrPath cover the
  // dark modules and nothing else, each exactly once, and all of them lie inside the quiet zone.
  it('Property 15: QR path covers exactly the dark modules', () => {
    fc.assert(
      fc.property(matrixArb, fc.integer({ min: 0, max: 6 }), ([size, bytes], quiet) => {
        const matrix = matrixFromBytes(size, bytes);
        const rects = rectsOf(qrPath(matrix, quiet));
        const span = qrSpan(size, quiet);

        const covered = new Map<string, number>();
        for (const rect of rects) {
          expect(rect.w).toBeGreaterThan(0);
          expect(rect.x).toBeGreaterThanOrEqual(quiet);
          expect(rect.y).toBeGreaterThanOrEqual(quiet);
          expect(rect.x + rect.w).toBeLessThanOrEqual(span - quiet);
          expect(rect.y + 1).toBeLessThanOrEqual(span - quiet);
          for (let dx = 0; dx < rect.w; dx++) {
            const key = `${rect.y - quiet},${rect.x - quiet + dx}`;
            covered.set(key, (covered.get(key) ?? 0) + 1);
          }
        }

        let dark = 0;
        for (let row = 0; row < size; row++) {
          for (let col = 0; col < size; col++) {
            const isDark = bytes[row * size + col] === 1;
            if (isDark) dark++;
            expect(covered.get(`${row},${col}`) ?? 0).toBe(isDark ? 1 : 0);
          }
        }
        expect(rects.reduce((sum, rect) => sum + rect.w, 0)).toBe(dark);
      }),
      { numRuns: 300 },
    );
  });
});
