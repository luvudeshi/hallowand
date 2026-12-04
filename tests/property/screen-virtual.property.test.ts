import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { decode, encode } from '../../kit/src/protocol';
import { upVector } from '../../kit/src/sensors/up-vector';
import type { GestureName, PadLayout, Tuning } from '../../kit/src/types';
import { freshPipeline, pipelineStep } from '../../kit/src/screen/pipeline';
import {
  GHOST_RAMP_MS,
  NO_GHOST_INPUT,
  freshGhost,
  ghostFrame,
  ghostSent,
  ghostStep,
  neutralGhostFrame,
  type GhostInput,
} from '../../kit/src/screen/virtual-model';

const span = (min: number, max: number): fc.Arbitrary<number> =>
  fc.oneof(
    { weight: 5, arbitrary: fc.integer({ min: 0, max: 10000 }).map((i) => min + ((max - min) * i) / 10000) },
    { weight: 1, arbitrary: fc.constantFrom(min, max) },
    { weight: 1, arbitrary: fc.double({ min, max, noNaN: true, noDefaultInfinity: true }) },
  );

const orientation = fc.constantFrom('portrait' as const, 'landscape' as const);

function layoutWith(o: PadLayout['orientation'], gestures: GestureName[]): PadLayout {
  return { orientation: o, gestures, zones: [] };
}

const anyLayout: fc.Arbitrary<PadLayout> = fc
  .tuple(orientation, fc.subarray<GestureName>(['tilt', 'point', 'shake']))
  .map(([o, gestures]) => layoutWith(o, gestures));

/** Tunings an app might really pass. */
const saneTuning: fc.Arbitrary<Tuning> = fc
  .record({
    steerMaxDeg: span(5, 80),
    deadShare: span(0, 0.8),
    pointYawDeg: span(1, 80),
    pointPitchDeg: span(1, 40),
    shakeThreshold: span(1, 40),
  })
  .map(({ deadShare, ...t }) => ({ ...t, steerDeadDeg: t.steerMaxDeg * deadShare, smoothing: 0 }));

/** Tunings with anything in them. The ghost phone must still make a readable frame. */
const wild = fc.oneof(span(-200, 200), fc.constantFrom(0, Number.NaN, Infinity, -Infinity));
const wildTuning: fc.Arbitrary<Tuning> = fc.record({
  steerMaxDeg: wild,
  steerDeadDeg: wild,
  pointYawDeg: wild,
  pointPitchDeg: wild,
  smoothing: wild,
  shakeThreshold: wild,
});

const inputArb: fc.Arbitrary<GhostInput> = fc.record({
  left: fc.boolean(),
  right: fc.boolean(),
  aim: fc.option(fc.record({ x: fc.oneof(span(-3, 4), fc.constant(Number.NaN)), y: fc.oneof(span(-3, 4), fc.constant(Infinity)) }), { nil: null }),
  shake: fc.boolean(),
});

const RUNS = { numRuns: 300 };

describe('kit-screen ghost phone properties', () => {
  // Property 11 (kit-screen 9.8): for any ghost inputs, layout and tuning, every frame has
  // finite fields, `up` equal to upVector(beta, gamma) within 1e-9, `seq` rising by 1, and
  // is a frame the protocol accepts.
  it('Property 11: ghost frames are consistent', () => {
    fc.assert(
      fc.property(
        anyLayout,
        fc.oneof(saneTuning, wildTuning),
        fc.array(fc.tuple(inputArb, fc.oneof(span(0, 50), fc.constantFrom(-5, 5000, Number.NaN)), fc.oneof(span(0, 1e6), fc.constant(Number.NaN))), { maxLength: 40 }),
        (layout, tuning, steps) => {
          let ghost = freshGhost();
          const frames = [neutralGhostFrame(layout, tuning, ghost.seq, 0)];
          ghost = ghostSent(ghost);
          for (const [input, dt, t] of steps) {
            ghost = ghostStep(ghost, input, dt, tuning);
            frames.push(ghostFrame(ghost, input, layout, tuning, t));
            ghost = ghostSent(ghost);
          }
          frames.forEach((frame, index) => {
            expect(frame.seq).toBe(index);
            const numbers = [frame.t, frame.alpha, frame.beta, frame.gamma, frame.ax, frame.ay, frame.az, ...frame.up];
            expect(numbers.every(Number.isFinite)).toBe(true);
            const up = upVector(frame.beta, frame.gamma);
            for (const i of [0, 1, 2] as const) expect(Math.abs(frame.up[i] - up[i])).toBeLessThanOrEqual(1e-9);
            expect(Math.abs(Math.hypot(...frame.up) - 1)).toBeLessThanOrEqual(1e-9);
            expect(decode(encode({ k: 'motion', frame })).ok).toBe(true);
            // A landscape wheel pose always has its top edge clearly to the left, so the
            // screen can never read the steering backwards.
            if (layout.orientation === 'landscape' && !layout.gestures.includes('point')) {
              expect(frame.up[0]).toBeGreaterThan(0.08);
            }
          });
        },
      ),
      RUNS,
    );
  });

  // Property 12 (kit-screen 9.3, 5.6): for any layout that names tilt (the ghost phone cannot
  // steer a landscape layout that also names point) and any tuning, through the real pipeline:
  // no key gives steer 0; holding Right never gives a negative steer, never steps back and
  // reaches exactly 1; holding Left is the mirror image.
  it('Property 12: the ghost phone steers the right way', () => {
    const tiltLayout = fc
      .tuple(orientation, fc.boolean(), fc.boolean())
      .filter(([o, withPoint]) => !(o === 'landscape' && withPoint))
      .map(([o, withPoint, withShake]) =>
        layoutWith(o, ['tilt', ...(withPoint ? (['point'] as const) : []), ...(withShake ? (['shake'] as const) : [])]),
      );
    fc.assert(
      fc.property(tiltLayout, saneTuning, span(4, 40), fc.integer({ min: 0, max: 5 }), (layout, tuning, dt, idle) => {
        const run = (held: GhostInput): number[] => {
          let ghost = freshGhost();
          let pipeline = freshPipeline(layout);
          const steers: number[] = [];
          const feed = (frame: ReturnType<typeof ghostFrame>): void => {
            const [next, events] = pipelineStep(pipeline, frame, layout, tuning);
            pipeline = next;
            for (const e of events) if (e.event === 'tilt') steers.push(e.payload.steer);
          };
          feed(neutralGhostFrame(layout, tuning, ghost.seq, 0));
          ghost = ghostSent(ghost);
          const frames = idle + Math.ceil(GHOST_RAMP_MS / dt) + 2;
          for (let i = 0; i < frames; i++) {
            const input = i < idle ? NO_GHOST_INPUT : held;
            ghost = ghostStep(ghost, input, dt, tuning);
            feed(ghostFrame(ghost, input, layout, tuning, (i + 1) * dt));
            ghost = ghostSent(ghost);
          }
          return steers;
        };

        const right = run({ ...NO_GHOST_INPUT, right: true });
        const left = run({ ...NO_GHOST_INPUT, left: true });
        for (let i = 0; i <= idle; i++) expect(right[i]).toBe(0);
        for (let i = 1; i < right.length; i++) {
          expect(right[i]!).toBeGreaterThanOrEqual(0);
          expect(right[i]!).toBeGreaterThanOrEqual(right[i - 1]!);
        }
        expect(right[right.length - 1]).toBe(1);
        expect(left.length).toBe(right.length);
        left.forEach((steer, i) => expect(Math.abs(steer + right[i]!)).toBeLessThanOrEqual(1e-9));
        expect(left[left.length - 1]).toBe(-1);
      }),
      RUNS,
    );
  });

  // Property 13 (kit-screen 9.4, 5.5): for any layout that names point, any tuning with
  // smoothing 0 and any aim in 0..1, the neutral frame and then the aimed frame give a point
  // within 1e-9 of the aim, on screen. Wrist roll (the steer keys) does not move it.
  it('Property 13: the pointer follows the mouse', () => {
    const pointLayout = fc
      .tuple(orientation, fc.subarray<GestureName>(['tilt', 'shake']))
      .map(([o, extra]) => layoutWith(o, ['point', ...extra]));
    fc.assert(
      fc.property(pointLayout, saneTuning, span(0, 1), span(0, 1), fc.boolean(), fc.boolean(), (layout, tuning, x, y, left, right) => {
        let pipeline = freshPipeline(layout);
        [pipeline] = pipelineStep(pipeline, neutralGhostFrame(layout, tuning, 0, 0), layout, tuning);
        const input: GhostInput = { left, right, aim: { x, y }, shake: false };
        const ghost = ghostStep(ghostSent(freshGhost()), input, 100, tuning);
        const [, events] = pipelineStep(pipeline, ghostFrame(ghost, input, layout, tuning, 16), layout, tuning);
        const point = events.find((e) => e.event === 'point');
        expect(point).toBeDefined();
        if (point?.event !== 'point') return;
        expect(Math.abs(point.payload.x - x)).toBeLessThanOrEqual(1e-9);
        expect(Math.abs(point.payload.y - y)).toBeLessThanOrEqual(1e-9);
        // Right on the edge, rounding may fall either way. Anywhere inside it is on screen.
        const inside = x > 1e-9 && x < 1 - 1e-9 && y > 1e-9 && y < 1 - 1e-9;
        if (inside) expect(point.payload.onScreen).toBe(true);
      }),
      RUNS,
    );
  });
});
