import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import {
  DRAW_DISTANCE,
  NEAR,
  SEGMENT_LENGTH,
  fogAt,
  makeCamera,
  projectRoad,
  scaleAt,
  screenY,
  spriteBox,
} from '../../apps/last-ride/src/view/projection';
import {
  MAX_SCENERY_PER_SLICE,
  SECTION_KINDS,
  lapLineAhead,
  sceneryAt,
  sectionAt,
} from '../../apps/last-ride/src/view/roadside';

const RUNS = { numRuns: 300 };
const EPS = 1e-6;
const ROAD_HALF = 4.5;
const CURVE_MAX = 0.6; // the logic's CURVE_MAX; the view bends the road by the logic's own value

const viewArb = fc.record({
  width: fc.double({ min: 320, max: 3840, noNaN: true }),
  height: fc.double({ min: 180, max: 2160, noNaN: true }),
});
const kartXArb = fc.double({ min: -6, max: 6, noNaN: true });
const distanceArb = fc.double({ min: 0, max: 20000, noNaN: true });
const depthArb = fc.double({ min: NEAR, max: DRAW_DISTANCE, noNaN: true });

/** A bounded, wobbly curvature function picked by three numbers. */
const curveArb = fc
  .tuple(
    fc.double({ min: -CURVE_MAX, max: CURVE_MAX, noNaN: true }),
    fc.double({ min: 0.001, max: 0.2, noNaN: true }),
    fc.double({ min: 0, max: 6.3, noNaN: true }),
  )
  .map(([amp, freq, phase]) => (z: number) => amp * Math.sin(z * freq + phase));

describe('Last Ride view: projection', () => {
  // Property 1 (last-ride-view 1.2): depth order
  it('Property 1: a further point is never lower on screen and never larger', () => {
    fc.assert(
      fc.property(viewArb, kartXArb, distanceArb, depthArb, depthArb, (view, kartX, distance, a, b) => {
        const camera = makeCamera(view, kartX, distance);
        const near = Math.min(a, b);
        const far = Math.max(a, b);
        expect(screenY(camera, far)).toBeLessThanOrEqual(screenY(camera, near) + EPS);
        expect(scaleAt(camera, far)).toBeLessThanOrEqual(scaleAt(camera, near) + EPS);
        expect(scaleAt(camera, far)).toBeGreaterThan(0);
        expect(Number.isFinite(screenY(camera, near))).toBe(true);
        // The road is always below the horizon line.
        expect(screenY(camera, far)).toBeGreaterThan(camera.horizonY);
      }),
      RUNS,
    );
  });

  // Property 2 (last-ride-view 1.1, 1.2, 1.4): road strip shape
  it('Property 2: the road strip runs near to far, never dropping and never widening', () => {
    fc.assert(
      fc.property(viewArb, kartXArb, distanceArb, curveArb, (view, kartX, distance, curve) => {
        const camera = makeCamera(view, kartX, distance);
        const slices = projectRoad(camera, curve, ROAD_HALF);
        expect(slices.length).toBeGreaterThan(DRAW_DISTANCE / SEGMENT_LENGTH - 4);
        expect(slices[0]?.depth).toBeCloseTo(NEAR, 9);
        // The nearest line is at or under the bottom edge, so the road fills the screen.
        expect(slices[0]?.y ?? 0).toBeGreaterThanOrEqual(view.height);
        for (let i = 0; i < slices.length; i += 1) {
          const s = slices[i];
          if (!s) throw new Error('missing slice');
          for (const v of [s.x, s.y, s.halfWidth, s.scale, s.fog, s.depth, s.z, s.offset]) expect(Number.isFinite(v)).toBe(true);
          expect(s.depth).toBeLessThanOrEqual(DRAW_DISTANCE + EPS);
          const prev = slices[i - 1];
          if (prev) {
            expect(s.depth).toBeGreaterThan(prev.depth);
            expect(s.y).toBeLessThanOrEqual(prev.y + EPS);
            expect(s.halfWidth).toBeLessThanOrEqual(prev.halfWidth + EPS);
            expect(s.fog).toBeGreaterThanOrEqual(prev.fog - EPS);
            expect(s.index).toBeGreaterThanOrEqual(prev.index);
          }
        }
      }),
      RUNS,
    );
  });

  // Property 3 (last-ride-view 1.3): the camera follows
  it('Property 3: on a straight road the strip is centred on the camera, and moves against the kart', () => {
    fc.assert(
      fc.property(viewArb, kartXArb, kartXArb, distanceArb, (view, x1, x2, distance) => {
        const left = Math.min(x1, x2);
        const right = Math.max(x1, x2);
        const camLeft = makeCamera(view, left, distance);
        const camRight = makeCamera(view, right, distance);
        const a = projectRoad(camLeft, () => 0, ROAD_HALF);
        const b = projectRoad(camRight, () => 0, ROAD_HALF);
        expect(a.length).toBe(b.length);
        for (let i = 0; i < a.length; i += 1) {
          const sa = a[i];
          const sb = b[i];
          if (!sa || !sb) throw new Error('missing slice');
          expect(sa.x).toBeCloseTo(camLeft.centreX - camLeft.x * sa.scale, 6);
          // Kart further right: the road is drawn no further right.
          expect(sb.x).toBeLessThanOrEqual(sa.x + EPS);
        }
      }),
      RUNS,
    );
  });

  // Property 4 (last-ride-view 1.6): fog only thickens
  it('Property 4: fog stays in 0..1 and never thins with distance', () => {
    fc.assert(
      fc.property(fc.double({ min: -50, max: 500, noNaN: true }), fc.double({ min: -50, max: 500, noNaN: true }), (a, b) => {
        const near = Math.min(a, b);
        const far = Math.max(a, b);
        expect(fogAt(near)).toBeGreaterThanOrEqual(0);
        expect(fogAt(far)).toBeLessThanOrEqual(1);
        expect(fogAt(far)).toBeGreaterThanOrEqual(fogAt(near));
      }),
      RUNS,
    );
    for (const hostile of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(fogAt(hostile)).toBeGreaterThanOrEqual(0);
      expect(fogAt(hostile)).toBeLessThanOrEqual(1);
    }
  });

  // Property 5 (last-ride-view 2.2, 2.3, 2.4): sprite boxes
  it('Property 5: a sprite stands on its road line, and a further one is never larger', () => {
    fc.assert(
      fc.property(
        viewArb,
        kartXArb,
        distanceArb,
        curveArb,
        depthArb,
        depthArb,
        fc.double({ min: -15, max: 15, noNaN: true }),
        fc.double({ min: 0.2, max: 8, noNaN: true }),
        fc.double({ min: 0.2, max: 8, noNaN: true }),
        fc.double({ min: 0, max: 3, noNaN: true }),
        (view, kartX, distance, curve, d1, d2, x, w, h, lift) => {
          const camera = makeCamera(view, kartX, distance);
          const slices = projectRoad(camera, curve, ROAD_HALF);
          const near = spriteBox(camera, slices, camera.z + Math.min(d1, d2), x, w, h, lift);
          const far = spriteBox(camera, slices, camera.z + Math.max(d1, d2), x, w, h, lift);
          if (!near || !far) throw new Error('a sprite in range must have a box');
          for (const box of [near, far]) {
            expect(box.width).toBeGreaterThan(0);
            expect(box.height).toBeGreaterThan(0);
            expect(box.y + box.height).toBeCloseTo(screenY(camera, box.depth) - lift * box.scale, 6);
            expect(Number.isFinite(box.x)).toBe(true);
          }
          expect(far.width).toBeLessThanOrEqual(near.width + EPS);
          expect(far.height).toBeLessThanOrEqual(near.height + EPS);
        },
      ),
      RUNS,
    );
  });

  it('Property 5: nothing behind the near plane or beyond the draw distance gets a box', () => {
    fc.assert(
      fc.property(viewArb, distanceArb, fc.double({ min: 0.01, max: 400, noNaN: true }), (view, distance, beyond) => {
        const camera = makeCamera(view, 0, distance);
        const slices = projectRoad(camera, () => 0, ROAD_HALF);
        expect(spriteBox(camera, slices, camera.z + NEAR - beyond, 0, 1, 1)).toBeNull();
        expect(spriteBox(camera, slices, camera.z + DRAW_DISTANCE + beyond, 0, 1, 1)).toBeNull();
        expect(spriteBox(camera, slices, Number.NaN, 0, 1, 1)).toBeNull();
      }),
      RUNS,
    );
  });
});

describe('Last Ride view: roadside', () => {
  const lapArb = fc.integer({ min: 25, max: 500 }).map((n) => n * 8); // 200..4000 m, whole sections
  const indexArb = fc.integer({ min: -5000, max: 50000 });

  // Property 6 (last-ride-view 1.8, 1.9): scenery rule
  it('Property 6: scenery is fixed, sparse, off the road and true to its section', () => {
    fc.assert(
      fc.property(indexArb, lapArb, fc.double({ min: 2, max: 8, noNaN: true }), (index, lap, half) => {
        const items = sceneryAt(index, lap, half);
        expect(sceneryAt(index, lap, half)).toEqual(items);
        expect(items.length).toBeLessThanOrEqual(MAX_SCENERY_PER_SLICE);
        const allowed = SECTION_KINDS[sectionAt(index * SEGMENT_LENGTH, lap)];
        for (const item of items) {
          expect(Math.abs(item.x)).toBeGreaterThan(half);
          expect(allowed).toContain(item.kind);
          expect(item.size).toBeGreaterThanOrEqual(0.8);
          expect(item.size).toBeLessThanOrEqual(1.25);
          expect([0, 1, 2, 3]).toContain(item.variant);
        }
        // The same stretch looks the same on every lap.
        expect(sceneryAt(index + lap / SEGMENT_LENGTH, lap, half)).toEqual(items);
      }),
      RUNS,
    );
  });

  it('Property 6: the section depends only on the position within the lap', () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 30000, noNaN: true }), lapArb, fc.integer({ min: 0, max: 5 }), (z, lap, laps) => {
        const within = z % lap;
        expect(sectionAt(within + laps * lap, lap)).toBe(sectionAt(within, lap));
      }),
      RUNS,
    );
    expect(sectionAt(0, 1200)).toBe('graveyard');
    expect(sectionAt(301, 1200)).toBe('pumpkin-field');
    expect(sectionAt(601, 1200)).toBe('dead-forest');
    expect(sectionAt(901, 1200)).toBe('mansion-gates');
    expect(sectionAt(Number.NaN, Number.NaN)).toBe('graveyard');
  });

  it('the lap line is a whole number of laps away and within sight, or null', () => {
    fc.assert(
      fc.property(fc.double({ min: -10, max: 20000, noNaN: true }), lapArb, (cameraZ, lap) => {
        const line = lapLineAhead(cameraZ, lap, DRAW_DISTANCE);
        if (line === null) return;
        expect(line).toBeGreaterThanOrEqual(cameraZ - 1e-9);
        expect(line - cameraZ).toBeLessThanOrEqual(DRAW_DISTANCE);
        expect(Math.abs(line / lap - Math.round(line / lap))).toBeLessThan(1e-9);
      }),
      RUNS,
    );
  });
});
