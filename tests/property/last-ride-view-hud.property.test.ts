import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import {
  MIN_TEXT_PX,
  fitPx,
  formatCount,
  formatDistance,
  formatLap,
  formatSpeed,
  formatTime,
  layoutHud,
  ordinal,
  plaques,
  progressMarks,
  textWidth,
} from '../../apps/last-ride/src/view/hud';
import type { Box } from '../../apps/last-ride/src/view/hud';
import type { RideSnapshot } from '../../apps/last-ride/src/view/ride';

const RUNS = { numRuns: 300 };
const EPS = 1e-6;

const viewArb = fc.record({
  width: fc.double({ min: 480, max: 3840, noNaN: true }),
  height: fc.double({ min: 270, max: 2160, noNaN: true }),
});
const bigViewArb = fc.record({
  width: fc.double({ min: 1280, max: 3840, noNaN: true }),
  height: fc.double({ min: 720, max: 2160, noNaN: true }),
});
const hostileArb = fc.oneof(
  fc.double(),
  fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -1, 0, 1e12),
);

function inside(inner: Box, outer: Box): boolean {
  return (
    inner.x >= outer.x - EPS &&
    inner.y >= outer.y - EPS &&
    inner.x + inner.w <= outer.x + outer.w + EPS &&
    inner.y + inner.h <= outer.y + outer.h + EPS
  );
}

function overlap(a: Box, b: Box): boolean {
  return a.x < b.x + b.w - EPS && b.x < a.x + a.w - EPS && a.y < b.y + b.h - EPS && b.y < a.y + a.h - EPS;
}

function snapshotWith(part: Partial<RideSnapshot>): RideSnapshot {
  return {
    seed: 1,
    time: 0,
    distance: 0,
    x: 0,
    speed: 0,
    maxSpeed: 22,
    steer: 0,
    lives: 3,
    lanterns: 0,
    score: 0,
    invulnerable: 0,
    offroad: false,
    gameOver: false,
    obstacles: [],
    rivals: [],
    position: 1,
    racers: 1,
    lap: 1,
    laps: 3,
    lapLength: 1200,
    countdown: 0,
    drifting: false,
    driftDir: 0,
    boostCharge: 0,
    boostTier: 0,
    boosting: false,
    finished: false,
    finishTime: 0,
    finishPlace: 0,
    ...part,
  };
}

describe('Last Ride view: HUD', () => {
  // Property 7 (last-ride-view 3.6): the HUD stays on the canvas
  it('Property 7: every plaque is inside the canvas and no two overlap', () => {
    fc.assert(
      fc.property(viewArb, fc.integer({ min: 1, max: 5 }), (view, lives) => {
        const layout = layoutHud(view, lives);
        const canvas: Box = { x: 0, y: 0, w: view.width, h: view.height };
        const all = plaques(layout);
        expect(all.length).toBe(8);
        for (const box of all) {
          expect(box.w).toBeGreaterThan(0);
          expect(box.h).toBeGreaterThan(0);
          expect(inside(box, canvas)).toBe(true);
        }
        for (let i = 0; i < all.length; i += 1) {
          for (let j = i + 1; j < all.length; j += 1) {
            const a = all[i];
            const b = all[j];
            if (a && b) expect(overlap(a, b)).toBe(false);
          }
        }
        expect(layout.candles.length).toBe(lives);
        for (const candle of layout.candles) expect(inside(candle, layout.lives)).toBe(true);
        expect(layout.boostTiers.length).toBe(3);
        for (const tier of layout.boostTiers) {
          expect(tier.w).toBeGreaterThan(0);
          expect(tier.h).toBeGreaterThan(0);
          expect(inside(tier, layout.boost)).toBe(true);
        }
      }),
      RUNS,
    );
  });

  // Property 8 (last-ride-view 3.7, 11.3): HUD text size
  it('Property 8: text is 18 px or more from 1280 by 720 up, and never under 12 px', () => {
    fc.assert(
      fc.property(bigViewArb, (view) => {
        const layout = layoutHud(view);
        expect(layout.labelPx).toBeGreaterThanOrEqual(18);
        expect(layout.valuePx).toBeGreaterThanOrEqual(18);
        expect(layout.bigPx).toBeGreaterThanOrEqual(56);
      }),
      RUNS,
    );
    fc.assert(
      fc.property(viewArb, (view) => {
        const layout = layoutHud(view);
        expect(layout.labelPx).toBeGreaterThanOrEqual(MIN_TEXT_PX);
        expect(layout.valuePx).toBeGreaterThanOrEqual(MIN_TEXT_PX);
      }),
      RUNS,
    );
  });

  // Property 9 (last-ride-view 3.8, 3.9): HUD text fits
  it('Property 9: every format is safe for hostile numbers', () => {
    fc.assert(
      fc.property(hostileArb, hostileArb, (a, b) => {
        const texts = [ordinal(a), formatTime(a), formatSpeed(a), formatLap(a, b), formatCount(a), formatDistance(a)];
        for (const text of texts) {
          expect(text.length).toBeGreaterThan(0);
          expect(text.length).toBeLessThanOrEqual(9);
          expect(text).not.toMatch(/NaN|Infinity|undefined|-/);
        }
        expect(formatTime(a)).toMatch(/^\d{1,2}:\d{2}\.\d{2}$/);
        expect(formatLap(a, b)).toMatch(/^\d{1,2} \/ \d{1,2}$/);
        expect(ordinal(a)).toMatch(/^\d{1,2}(st|nd|rd|th)$/);
      }),
      RUNS,
    );
  });

  it('Property 9: every HUD text fits its plaque at the layout sizes', () => {
    fc.assert(
      fc.property(viewArb, hostileArb, hostileArb, (view, a, b) => {
        const layout = layoutHud(view);
        const inner = (box: Box): number => box.w - 2 * layout.pad;
        const checks: Array<[string, number, number, boolean]> = [
          [ordinal(a), layout.bigPx, inner(layout.place), false],
          [formatLap(a, b), layout.valuePx, inner(layout.lap), true],
          [formatTime(a), layout.valuePx, inner(layout.timer), true],
          [formatSpeed(a), layout.valuePx, inner(layout.speed), true],
          [formatCount(a), layout.valuePx, inner(layout.lanterns) - layout.lanterns.h * 0.6, true],
          ['Soul boost', layout.labelPx, inner(layout.boost), false],
        ];
        for (const [text, px, width, mono] of checks) {
          const fitted = fitPx(text, px, width, mono);
          expect(fitted).toBeLessThanOrEqual(px);
          expect(fitted).toBeGreaterThanOrEqual(MIN_TEXT_PX);
          // It fits, or it has been shrunk all the way to the floor.
          expect(textWidth(text, fitted, mono) <= width + EPS || fitted === MIN_TEXT_PX).toBe(true);
          // At the design size and up, nothing needs shrinking below 18 px.
          if (view.width >= 1280 && view.height >= 720) expect(fitted).toBeGreaterThanOrEqual(18);
        }
      }),
      RUNS,
    );
  });

  // Property 10 (last-ride-view 3.5): progress marks
  it('Property 10: one mark per racer, one of them the player, all inside the strip', () => {
    const rivalArb = fc.record({
      id: fc.integer({ min: 0, max: 20 }),
      character: fc.constantFrom('witch' as const, 'reaper' as const, 'mummy' as const),
      name: fc.constant('Rival'),
      z: hostileArb,
      x: fc.double({ min: -6, max: 6, noNaN: true }),
    });
    fc.assert(
      fc.property(viewArb, fc.array(rivalArb, { maxLength: 9 }), hostileArb, hostileArb, (view, rivals, distance, lapLength) => {
        const layout = layoutHud(view);
        const marks = progressMarks(snapshotWith({ rivals, distance, lapLength }), layout.progress);
        expect(marks.length).toBe(rivals.length + 1);
        expect(marks.filter((m) => m.player).length).toBe(1);
        expect(marks[marks.length - 1]?.player).toBe(true);
        for (const mark of marks) {
          expect(mark.x).toBeGreaterThanOrEqual(layout.progress.x - EPS);
          expect(mark.x).toBeLessThanOrEqual(layout.progress.x + layout.progress.w + EPS);
        }
      }),
      RUNS,
    );
  });
});
