import { describe, expect, it, vi } from 'vitest';
import * as fc from 'fast-check';
import { curvatureAt, ROAD_HALF_WIDTH } from '../../apps/last-ride/src/logic';
import { BASE_FOV, CHASE_BACK, CLOSE_BACK, cameraPose } from '../../apps/last-ride/src/view3d/camera';
import type { CameraInput } from '../../apps/last-ride/src/view3d/camera';
import { AHEAD, BEHIND, CHUNK_LENGTH, POOL, slotOf, visibleChunks } from '../../apps/last-ride/src/view3d/chunks';
import { CLEAR, placeChunk } from '../../apps/last-ride/src/view3d/placement';
import { BUDGET_SECONDS, MAX_LEVEL, WINDOW_SECONDS, startQuality, stepQuality } from '../../apps/last-ride/src/view3d/quality';
import { makeTrack } from '../../apps/last-ride/src/view3d/track';
import type { Track, TrackFrame, Vec3 } from '../../apps/last-ride/src/view3d/track';

const RUNS = { numRuns: 300 };
const EPS = 1e-9;

const seedArb = fc.integer({ min: 0, max: 0xffffffff });
const distanceArb = fc.double({ min: -200, max: 6000, noNaN: true });
const lateralArb = fc.double({ min: -40, max: 40, noNaN: true });
const hostile = fc.oneof(
  fc.double(),
  fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 1e308, -1e308),
);

function track(seed: number): Track {
  return makeTrack(seed, curvatureAt);
}

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function gap(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

function numbers(f: TrackFrame): number[] {
  return [f.position, f.forward, f.right, f.up].flatMap((v) => [v.x, v.y, v.z]);
}

// These properties build whole tracks and scenes for every case. A busy CI runner needs more
// than the default five seconds; the number of cases stays the same.
vi.setConfig({ testTimeout: 30_000 });

describe('last-ride-3d track', () => {
  // Property 1 (last-ride-3d 1.3): frames are orthonormal.
  it('gives unit vectors at right angles', () => {
    fc.assert(
      fc.property(seedArb, distanceArb, (seed, d) => {
        const f = track(seed).frameAt(d);
        for (const v of [f.forward, f.right, f.up]) expect(Math.abs(Math.hypot(v.x, v.y, v.z) - 1)).toBeLessThan(EPS);
        expect(Math.abs(dot(f.forward, f.right))).toBeLessThan(EPS);
        expect(Math.abs(dot(f.forward, f.up))).toBeLessThan(EPS);
        expect(Math.abs(dot(f.right, f.up))).toBeLessThan(EPS);
        // Up points up, and right is the driver's right: right x forward = up.
        expect(f.up.y).toBeGreaterThan(0.9);
        const cx = f.right.y * f.forward.z - f.right.z * f.forward.y;
        const cy = f.right.z * f.forward.x - f.right.x * f.forward.z;
        const cz = f.right.x * f.forward.y - f.right.y * f.forward.x;
        expect(Math.hypot(cx - f.up.x, cy - f.up.y, cz - f.up.z)).toBeLessThan(1e-8);
      }),
      RUNS,
    );
  });

  // Property 2 (last-ride-3d 1.5): a small step in distance is a small step in space.
  it('is continuous', () => {
    fc.assert(
      fc.property(seedArb, distanceArb, fc.double({ min: 1e-3, max: 2, noNaN: true }), (seed, d, h) => {
        const t = track(seed);
        expect(gap(t.frameAt(d).position, t.frameAt(d + h).position)).toBeLessThanOrEqual(1.5 * h + EPS);
      }),
      RUNS,
    );
  });

  // Property 3 (last-ride-3d 1.6): toWorld(d, x) is |x| from the centre line.
  it('puts side offsets exactly that far from the centre line', () => {
    fc.assert(
      fc.property(seedArb, distanceArb, lateralArb, (seed, d, x) => {
        const t = track(seed);
        expect(Math.abs(gap(t.toWorld(d, x), t.frameAt(d).position) - Math.abs(x))).toBeLessThan(EPS);
        // Positive offsets go to the driver's right.
        const f = t.frameAt(d);
        const p = t.toWorld(d, x);
        const side = (p.x - f.position.x) * f.right.x + (p.y - f.position.y) * f.right.y + (p.z - f.position.z) * f.right.z;
        expect(Math.abs(side - x)).toBeLessThan(1e-8);
      }),
      RUNS,
    );
  });

  // Property 4 (last-ride-3d 1.4): same input, same output, whatever was asked before.
  it('is a pure function of seed and distance', () => {
    fc.assert(
      fc.property(seedArb, fc.array(distanceArb, { minLength: 1, maxLength: 12 }), (seed, ds) => {
        const used = track(seed);
        const first = ds.map((d) => numbers(used.frameAt(d)));
        const again = [...ds].reverse().map((d) => numbers(used.frameAt(d))).reverse();
        expect(again).toEqual(first);
        // A fresh track asked for one distance only agrees with the used one.
        for (let i = 0; i < ds.length; i += 1) {
          expect(numbers(track(seed).frameAt(ds[i] as number))).toEqual(first[i]);
        }
      }),
      { numRuns: 200 },
    );
  });

  // Property 5 (last-ride-3d 1.7): hostile numbers never throw and never leak.
  it('stays finite for any numbers', () => {
    fc.assert(
      fc.property(hostile, fc.oneof(hostile, fc.double({ min: -500, max: 5000, noNaN: true })), hostile, (seed, d, x) => {
        const t = track(seed);
        for (const n of numbers(t.frameAt(d))) expect(Number.isFinite(n)).toBe(true);
        const p = t.toWorld(d, x);
        const s = t.surface(d, x);
        for (const n of [p.x, p.y, p.z, s.x, s.y, s.z, t.heading(d), t.bend(d)]) expect(Number.isFinite(n)).toBe(true);
      }),
      RUNS,
    );
  });

  // Part of Property 1's promise for the road mesh: the ground meets the road at the shoulder.
  it('joins the verge to the road without a step', () => {
    fc.assert(
      fc.property(seedArb, distanceArb, fc.constantFrom(-1, 1), (seed, d, side) => {
        const t = track(seed);
        const inside = t.surface(d, side * 5.999);
        const outside = t.surface(d, side * 6.001);
        expect(gap(inside, outside)).toBeLessThan(0.02);
      }),
      RUNS,
    );
  });
});

const inputArb: fc.Arbitrary<CameraInput> = fc.record({
  mode: fc.constantFrom<'chase' | 'orbit'>('chase', 'orbit'),
  distance: fc.double({ min: -50, max: 4000, noNaN: true }),
  lateral: fc.double({ min: -6, max: 6, noNaN: true }),
  time: fc.double({ min: 0, max: 1e6, noNaN: true }),
  lean: fc.double({ min: -1, max: 1, noNaN: true }),
  slide: fc.double({ min: -1, max: 1, noNaN: true }),
  boost: fc.double({ min: 0, max: 1, noNaN: true }),
  hit: fc.double({ min: 0, max: 1, noNaN: true }),
  countdown: fc.double({ min: 0, max: 3, noNaN: true }),
  close: fc.boolean(),
  reduced: fc.boolean(),
});

/** The ground under a point, found by looking for the nearest piece of centre line. No help from camera.ts. */
function groundUnder(t: Track, p: Vec3, near: number): number {
  let best = Number.POSITIVE_INFINITY;
  let at = near;
  for (let d = near - 24; d <= near + 24; d += 0.25) {
    const c = t.frameAt(d).position;
    const far = Math.hypot(c.x - p.x, c.z - p.z);
    if (far < best) {
      best = far;
      at = d;
    }
  }
  const f = t.frameAt(at);
  const side = (p.x - f.position.x) * f.right.x + (p.z - f.position.z) * f.right.z;
  return t.surface(at, side).y;
}

describe('last-ride-3d camera', () => {
  // Property 6 (last-ride-3d 5.2): above the ground, and every number finite.
  it('stays above the ground with finite numbers', () => {
    fc.assert(
      fc.property(seedArb, inputArb, (seed, input) => {
        const t = track(seed);
        const pose = cameraPose(t, input);
        for (const n of [pose.position, pose.target, pose.up].flatMap((v) => [v.x, v.y, v.z]).concat(pose.fov)) {
          expect(Number.isFinite(n)).toBe(true);
        }
        expect(pose.position.y - groundUnder(t, pose.position, input.distance)).toBeGreaterThanOrEqual(1);
        expect(pose.fov).toBeGreaterThan(30);
        expect(pose.fov).toBeLessThan(90);
      }),
      { numRuns: 200 },
    );
  });

  it('stays finite for hostile input', () => {
    fc.assert(
      fc.property(seedArb, hostile, hostile, hostile, hostile, fc.boolean(), fc.boolean(), (seed, a, b, c, d, orbit, reduced) => {
        const pose = cameraPose(track(seed), {
          mode: orbit ? 'orbit' : 'chase',
          distance: a,
          lateral: b,
          time: c,
          lean: d,
          slide: a,
          boost: b,
          hit: c,
          countdown: d,
          close: orbit !== reduced,
          reduced,
        });
        for (const n of [pose.position, pose.target, pose.up].flatMap((v) => [v.x, v.y, v.z]).concat(pose.fov)) {
          expect(Number.isFinite(n)).toBe(true);
        }
      }),
      RUNS,
    );
  });

  // Property 7 (last-ride-3d 5.1): the chase camera is behind the kart and looks ahead of it.
  it('rides behind the kart', () => {
    fc.assert(
      fc.property(seedArb, inputArb, (seed, raw) => {
        const input: CameraInput = { ...raw, mode: 'chase' };
        const t = track(seed);
        const pose = cameraPose(t, input);
        const kart = t.frameAt(input.distance);
        const spot = t.toWorld(input.distance, input.lateral);
        const behind = (pose.position.x - spot.x) * kart.forward.x + (pose.position.y - spot.y) * kart.forward.y + (pose.position.z - spot.z) * kart.forward.z;
        expect(behind).toBeLessThan(-(input.close ? CLOSE_BACK : CHASE_BACK) * 0.8);
        const ahead = (pose.target.x - spot.x) * kart.forward.x + (pose.target.y - spot.y) * kart.forward.y + (pose.target.z - spot.z) * kart.forward.z;
        expect(ahead).toBeGreaterThan(0);
        expect(pose.position.y).toBeGreaterThan(spot.y - 4);
      }),
      RUNS,
    );
  });

  // Property 8 (last-ride-3d 5.6, 5.7): reduced motion means no roll, no shake, no zoom.
  it('is calm with reduced motion', () => {
    fc.assert(
      fc.property(seedArb, inputArb, inputArb, (seed, raw, other) => {
        const t = track(seed);
        const input: CameraInput = { ...raw, reduced: true };
        const pose = cameraPose(t, input);
        expect(pose.up).toEqual({ x: 0, y: 1, z: 0 });
        expect(pose.fov).toBe(BASE_FOV);
        // The things that only shake, lean or zoom the picture change nothing.
        const moved = cameraPose(t, {
          ...input,
          hit: other.hit,
          lean: other.lean,
          slide: other.slide,
          boost: other.boost,
          countdown: other.countdown,
          time: input.mode === 'orbit' ? other.time : input.time,
        });
        expect(moved).toEqual(pose);
        // And in the chase the clock changes nothing either (no shake).
        if (input.mode === 'chase') expect(cameraPose(t, { ...input, time: other.time, hit: 1 })).toEqual(pose);
      }),
      RUNS,
    );
  });

  it('shakes and rolls only without reduced motion', () => {
    const t = track(7);
    const base: CameraInput = { mode: 'chase', distance: 300, lateral: 0, time: 12.3, lean: 0, slide: 0, boost: 0, hit: 0, countdown: 0, close: false, reduced: false };
    const calm = cameraPose(t, base);
    const hit = cameraPose(t, { ...base, hit: 1 });
    expect(Math.hypot(hit.position.x - calm.position.x, hit.position.y - calm.position.y, hit.position.z - calm.position.z)).toBeGreaterThan(0.01);
    expect(cameraPose(t, { ...base, boost: 1 }).fov).toBeGreaterThan(calm.fov);
    expect(cameraPose(t, { ...base, lean: 1 }).up).not.toEqual(calm.up);
  });
});

describe('last-ride-3d road chunks', () => {
  // Property 9 (last-ride-3d 2.1, 2.2): the chunks cover the view and fit the pool.
  it('covers the visible range for any distance', () => {
    fc.assert(
      fc.property(fc.double({ min: -1e5, max: 1e6, noNaN: true }), (d) => {
        const { first, count } = visibleChunks(d);
        expect(count).toBeGreaterThan(0);
        expect(count).toBeLessThanOrEqual(POOL);
        expect(first * CHUNK_LENGTH).toBeLessThanOrEqual(d - BEHIND);
        expect((first + count) * CHUNK_LENGTH).toBeGreaterThanOrEqual(d + AHEAD);
        const slots = new Set<number>();
        for (let i = first; i < first + count; i += 1) {
          const slot = slotOf(i);
          expect(slot).toBeGreaterThanOrEqual(0);
          expect(slot).toBeLessThan(POOL);
          slots.add(slot);
        }
        expect(slots.size).toBe(count);
      }),
      RUNS,
    );
  });

  it('never throws for hostile distances', () => {
    fc.assert(
      fc.property(hostile, (d) => {
        const { first, count } = visibleChunks(d);
        expect(Number.isFinite(first)).toBe(true);
        expect(count).toBeGreaterThan(0);
        expect(count).toBeLessThanOrEqual(POOL);
        expect(slotOf(d)).toBeGreaterThanOrEqual(0);
      }),
      RUNS,
    );
  });
});

describe('last-ride-3d quality', () => {
  // Property 10 (last-ride-3d 6.4): quality only falls, and only after a slow two second window.
  it('only ever steps down, one step at a time, after a slow window', () => {
    fc.assert(
      fc.property(fc.array(fc.oneof(fc.double({ min: 0.001, max: 0.2, noNaN: true }), hostile), { maxLength: 600 }), (times) => {
        let q = startQuality();
        for (const dt of times) {
          const next = stepQuality(q, dt);
          expect(next.level).toBeGreaterThanOrEqual(q.level);
          expect(next.level - q.level).toBeLessThanOrEqual(1);
          expect(next.level).toBeLessThanOrEqual(MAX_LEVEL);
          if (next.level > q.level) {
            const elapsed = q.elapsed + dt;
            expect(elapsed).toBeGreaterThanOrEqual(WINDOW_SECONDS);
            expect(elapsed / (q.frames + 1)).toBeGreaterThan(BUDGET_SECONDS);
          }
          if (q.settled) expect(next).toBe(q);
          q = next;
        }
      }),
      RUNS,
    );
  });

  it('settles at full quality on a fast machine and at the lowest on a slow one', () => {
    fc.assert(
      fc.property(fc.double({ min: 0.004, max: 0.019, noNaN: true }), fc.double({ min: 0.021, max: 0.2, noNaN: true }), (fast, slow) => {
        let a = startQuality();
        let b = startQuality();
        for (let i = 0; i < 4000; i += 1) {
          a = stepQuality(a, fast);
          b = stepQuality(b, slow);
        }
        expect(a.level).toBe(0);
        expect(a.settled).toBe(true);
        expect(b.level).toBe(MAX_LEVEL);
        expect(b.settled).toBe(true);
      }),
      { numRuns: 200 },
    );
  });
});

describe('last-ride-3d scenery placement', () => {
  // Property 11 (last-ride-3d 3.4): scenery keeps off the road, inside its chunk, the same every time.
  it('keeps every piece off the road and inside its chunk', () => {
    fc.assert(
      fc.property(fc.integer({ min: -50, max: 5000 }), fc.constantFrom(550, 800, 1200), (chunk, lap) => {
        const items = placeChunk(chunk, lap, ROAD_HALF_WIDTH);
        expect(placeChunk(chunk, lap, ROAD_HALF_WIDTH)).toEqual(items);
        for (const item of items) {
          expect(Math.abs(item.lateral)).toBeGreaterThanOrEqual(ROAD_HALF_WIDTH + CLEAR - EPS);
          expect(item.distance).toBeGreaterThanOrEqual(chunk * CHUNK_LENGTH);
          expect(item.distance).toBeLessThan((chunk + 1) * CHUNK_LENGTH);
          expect(item.variant).toBeGreaterThanOrEqual(0);
          expect(item.variant).toBeLessThanOrEqual(3);
          expect(item.scale).toBeGreaterThan(0.3);
          expect(Number.isFinite(item.turn)).toBe(true);
        }
      }),
      RUNS,
    );
  });

  it('never throws for hostile input', () => {
    fc.assert(
      fc.property(hostile, hostile, hostile, (chunk, lap, half) => {
        for (const item of placeChunk(chunk, lap, half)) {
          expect(Number.isFinite(item.distance)).toBe(true);
          expect(Number.isFinite(item.lateral)).toBe(true);
        }
      }),
      { numRuns: 200 },
    );
  });
});
