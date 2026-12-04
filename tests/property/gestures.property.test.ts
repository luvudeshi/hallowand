import { describe, it } from 'vitest';
import fc from 'fast-check';
import { DEFAULT_TUNING, type MotionFrame, type PadLayout, type Tuning, type ZoneSpec } from '../../kit/src/types';
import { upVector, type Vec3 } from '../../kit/src/sensors/up-vector';
import { calibrate } from '../../kit/src/gestures/calibrate';
import { tiltStep } from '../../kit/src/gestures/tilt';
import { freshPointState, pointStep, type PointState } from '../../kit/src/gestures/point';
import { emptyZoneState, releaseAll, zoneStep, type ZoneEvent, type ZoneTouch } from '../../kit/src/gestures/zones';
import { freshShakeState, shakeStep, type ShakeState } from '../../kit/src/gestures/shake';
import { wrap180 } from '../../kit/src/filters/angle';

import { num } from './gestures-arbitraries';

const RUNS = { numRuns: 200 };

function makeFrame(beta: number, gamma: number, extra: Partial<MotionFrame> = {}): MotionFrame {
  return { seq: 0, t: 0, alpha: 0, beta, gamma, ax: 0, ay: 0, az: 0, up: upVector(beta, gamma), ...extra };
}

/** A frame whose up vector is given directly (beta and gamma are irrelevant to tilt). */
function upFrame(up: Vec3): MotionFrame {
  return makeFrame(0, 0, { up });
}

const orientation = fc.constantFrom<PadLayout['orientation']>('portrait', 'landscape');
const anyFrame = fc.record({ beta: num(-180, 180), gamma: num(-180, 180) }).map(({ beta, gamma }) => makeFrame(beta, gamma));

const tuning: fc.Arbitrary<Tuning> = fc
  .record({ dead: num(0, 10), extra: num(1, 80), smoothing: num(0, 1) })
  .map(({ dead, extra, smoothing }) => ({
    ...DEFAULT_TUNING,
    steerDeadDeg: dead,
    steerMaxDeg: dead + extra,
    smoothing,
  }));

/**
 * Ways of lowering the phone's right side by `x` degrees (x in -90..90), each with the
 * layout it belongs to. Every family has steer angle = x exactly (up to rounding).
 */
const families: Array<{ name: string; layout: PadLayout['orientation']; at: (x: number) => MotionFrame }> = [
  { name: 'portrait tray (gamma)', layout: 'portrait', at: (x) => makeFrame(0, x) },
  { name: 'portrait wheel (up in the x-y plane)', layout: 'portrait', at: (x) => upFrame([-Math.sin((x * Math.PI) / 180), Math.cos((x * Math.PI) / 180), 0]) },
  { name: 'landscape, top edge left (beta)', layout: 'landscape', at: (x) => makeFrame(x, -90) },
  { name: 'landscape, top edge right (beta)', layout: 'landscape', at: (x) => makeFrame(-x, 90) },
];
const family = fc.constantFrom(...families);

describe('tilt properties', () => {
  // Property 10 (kit-gestures 4.4): steer and pitch are always within -1..1
  it('steer and pitch stay within -1..1 for any pose, calibration and tuning', () => {
    fc.assert(
      fc.property(anyFrame, anyFrame, orientation, tuning, (calibrationFrame, f, layout, tun) => {
        const { tilt } = calibrate(calibrationFrame, { orientation: layout });
        const [, ev] = tiltStep(tilt, f, tun);
        return ev !== null && Math.abs(ev.steer) <= 1 && Math.abs(ev.pitch) <= 1;
      }),
      RUNS,
    );
  });

  // Property 11 (kit-gestures 4.5): steer is odd about the zero
  it('steer is odd about the calibrated zero in every holding style', () => {
    fc.assert(
      fc.property(family, num(-60, 60), num(0, 30), tuning, (fam, x0, d, tun) => {
        const { tilt } = calibrate(fam.at(x0), { orientation: fam.layout });
        const hi = tiltStep(tilt, fam.at(x0 + d), tun)[1];
        const lo = tiltStep(tilt, fam.at(x0 - d), tun)[1];
        return hi !== null && lo !== null && Math.abs(hi.steer + lo.steer) < 1e-9;
      }),
      RUNS,
    );
  });

  // Property 12 (kit-gestures 4.6): steer never decreases as the right side goes lower
  it('steer is non-decreasing as the right side goes lower', () => {
    fc.assert(
      fc.property(family, num(-90, 90), num(-90, 90), num(-90, 90), tuning, (fam, x0, a, b, tun) => {
        const { tilt } = calibrate(fam.at(x0), { orientation: fam.layout });
        const [lo, hi] = a <= b ? [a, b] : [b, a];
        const sLo = tiltStep(tilt, fam.at(lo), tun)[1];
        const sHi = tiltStep(tilt, fam.at(hi), tun)[1];
        // 1e-12 absorbs asin/sin rounding at the +-90 degree ends
        return sLo !== null && sHi !== null && sLo.steer <= sHi.steer + 1e-12;
      }),
      RUNS,
    );
  });

  // Property 13 (kit-gestures 4.7): inside the dead zone steer is exactly 0
  it('steer is exactly 0 within the dead zone', () => {
    fc.assert(
      fc.property(family, num(-60, 60), num(-1, 1), tuning, (fam, x0, f, tun) => {
        const { tilt } = calibrate(fam.at(x0), { orientation: fam.layout });
        // stay clear of the edge so rounding in asin(sin(x)) cannot step over it
        const offset = f * Math.max(tun.steerDeadDeg - 1e-6, 0);
        const ev = tiltStep(tilt, fam.at(x0 + offset), tun)[1];
        return ev !== null && ev.steer === 0;
      }),
      RUNS,
    );
  });

  // Property 28 (kit-gestures 3.2-3.5): calibrate picks r from the layout and the sign of up[0]
  it('calibrate chooses the right axis from orientation and up[0]', () => {
    fc.assert(
      fc.property(anyFrame, orientation, (f, layout) => {
        const { r } = calibrate(f, { orientation: layout }).tilt;
        const expected: Vec3 = layout === 'portrait' ? [1, 0, 0] : f.up[0] < 0 ? [0, 1, 0] : [0, -1, 0];
        return r.every((c, i) => c === expected[i]);
      }),
      RUNS,
    );
  });
});

// ---- point ----

const pointTuning: fc.Arbitrary<Tuning> = fc
  .record({ yaw: num(1, 90), pitch: num(1, 90), smoothing: fc.oneof(num(0, 1), fc.constantFrom(0, 1)) })
  .map(({ yaw, pitch, smoothing }) => ({ ...DEFAULT_TUNING, pointYawDeg: yaw, pointPitchDeg: pitch, smoothing }));

const pose = fc.record({ alpha: num(-720, 720), beta: num(-180, 180) });
const poseFrame = (p: { alpha: number; beta: number }, t = 0, extra: Partial<MotionFrame> = {}) =>
  makeFrame(p.beta, 0, { alpha: p.alpha, t, ...extra });

/** Run frames through the recogniser, returning every event and the final state. */
function runPoint(state: PointState, frames: MotionFrame[], tun: Tuning) {
  const events = [];
  for (const f of frames) {
    const [next, ev] = pointStep(state, f, tun);
    state = next;
    events.push(ev);
  }
  return { state, events };
}

const timedPoses = fc
  .array(fc.record({ gap: num(0, 100), pose }), { minLength: 1, maxLength: 40 })
  .map((steps) => {
    let t = 1000;
    return steps.map(({ gap, pose: p }) => poseFrame(p, (t += gap)));
  });

describe('point properties', () => {
  // Property 14 (kit-gestures 5.5): the dot never leaves 0..1
  it('x and y stay within 0..1 for any frames, state and tuning', () => {
    fc.assert(
      fc.property(timedPoses, fc.option(anyFrame, { nil: null }), orientation, pointTuning, (frames, cal, layout, tun) => {
        const start = cal ? calibrate(cal, { orientation: layout }).point : freshPointState();
        const { events } = runPoint(start, frames, tun);
        return events.every((e) => e !== null && e.x >= 0 && e.x <= 1 && e.y >= 0 && e.y <= 1);
      }),
      RUNS,
    );
  });

  // Property 15 (kit-gestures 3.7, 5.2): right after recenter the dot is at the centre
  it('after calibrate, the same pose gives exactly (0.5, 0.5) with any smoothing', () => {
    fc.assert(
      fc.property(pose, orientation, pointTuning, (p, layout, tun) => {
        const f = poseFrame(p, 1e6);
        const [state, ev] = pointStep(calibrate(f, { orientation: layout }).point, f, tun);
        if (ev === null || ev.x !== 0.5 || ev.y !== 0.5 || !ev.onScreen) return false;
        // and it stays there while the phone stays put
        const [, again] = pointStep(state, poseFrame(p, 1e6 + 16), tun);
        return again !== null && Math.abs(again.x - 0.5) < 1e-12 && Math.abs(again.y - 0.5) < 1e-12;
      }),
      RUNS,
    );
  });

  // Property 16 (kit-gestures 5.7): pointing further right never decreases x
  it('turning further right never decreases x (unsmoothed, any state)', () => {
    fc.assert(
      fc.property(pose, num(-179, 179), num(-179, 179), pointTuning, (p0, a, b, tun) => {
        const raw: Tuning = { ...tun, smoothing: 0 };
        const start = calibrate(poseFrame(p0), { orientation: 'portrait' }).point;
        const [lo, hi] = a <= b ? [a, b] : [b, a]; // degrees turned to the right of the zero
        const at = (d: number) => pointStep(start, poseFrame({ alpha: p0.alpha - d, beta: p0.beta }), raw)[1];
        const xLo = at(lo);
        const xHi = at(hi);
        return xLo !== null && xHi !== null && xLo.x <= xHi.x + 1e-9;
      }),
      RUNS,
    );
  });

  it('turning further right never decreases x (smoothed, from a freshly calibrated state)', () => {
    fc.assert(
      fc.property(pose, num(-179, 179), num(-179, 179), num(0.01, 1), (p0, a, b, smoothing) => {
        const tun = { ...DEFAULT_TUNING, smoothing };
        const start = calibrate(poseFrame(p0), { orientation: 'portrait' }).point;
        // two samples: the first is the same for both, the second differs
        const [s1] = pointStep(start, poseFrame(p0, 16), tun);
        const [lo, hi] = a <= b ? [a, b] : [b, a];
        const at = (d: number) => pointStep(s1, poseFrame({ alpha: p0.alpha - d, beta: p0.beta }, 32), tun)[1];
        const xLo = at(lo);
        const xHi = at(hi);
        return xLo !== null && xHi !== null && xLo.x <= xHi.x + 1e-9;
      }),
      RUNS,
    );
  });

  // Property 17 (kit-gestures 5.8): alpha and alpha + 360k are the same direction
  it('alpha plus a multiple of 360 gives the same point', () => {
    fc.assert(
      fc.property(pose, pose, fc.integer({ min: -50, max: 50 }), pointTuning, (p0, p, k, tun) => {
        // At exactly 180 degrees from the zero one ulp decides which end of the interval wins.
        fc.pre(Math.abs(Math.abs(wrap180(p.alpha - p0.alpha)) - 180) > 1e-6);
        const start = calibrate(poseFrame(p0), { orientation: 'portrait' }).point;
        const a = pointStep(start, poseFrame(p), tun)[1];
        const b = pointStep(start, poseFrame({ alpha: p.alpha + 360 * k, beta: p.beta }), tun)[1];
        if (a === null || b === null) return false;
        const nearEdge = [a.x, a.y].some((v) => v < 1e-9 || v > 1 - 1e-9);
        return Math.abs(a.x - b.x) < 1e-9 && Math.abs(a.y - b.y) < 1e-9 && (nearEdge || a.onScreen === b.onScreen);
      }),
      RUNS,
    );
  });

  // Property 18 (kit-gestures 5.9): wrist roll, up and acceleration do not move the dot
  it('gamma, up and acceleration have no effect on the point or its state', () => {
    const noise = fc.record({ gamma: num(-180, 180), ax: num(-50, 50), ay: num(-50, 50), az: num(-50, 50), up: fc.tuple(num(-1, 1), num(-1, 1), num(-1, 1)) });
    fc.assert(
      fc.property(timedPoses, fc.array(noise, { minLength: 40, maxLength: 40 }), pointTuning, (frames, noises, tun) => {
        const rolled = frames.map((f, i) => {
          const n = noises[i] as (typeof noises)[number];
          return { ...f, gamma: n.gamma, ax: n.ax, ay: n.ay, az: n.az, up: n.up as Vec3 };
        });
        const a = runPoint(freshPointState(), frames, tun);
        const b = runPoint(freshPointState(), rolled, tun);
        return JSON.stringify(a) === JSON.stringify(b);
      }),
      RUNS,
    );
  });

  // Property 19 (kit-gestures 5.3): onScreen is decided before clamping and smoothing
  it('onScreen matches the unclamped, unsmoothed position', () => {
    fc.assert(
      fc.property(timedPoses, pose, pointTuning, (history, p0, tun) => {
        const start = calibrate(poseFrame(p0), { orientation: 'portrait' }).point;
        const frames = history.map((f) => ({ ...f }));
        const { events } = runPoint(start, frames, tun);
        return events.every((ev, i) => {
          const f = frames[i] as MotionFrame;
          const x = 0.5 - wrap180(f.alpha - p0.alpha) / (2 * tun.pointYawDeg);
          const y = 0.5 - (f.beta - p0.beta) / (2 * tun.pointPitchDeg);
          return ev !== null && ev.onScreen === (x >= 0 && x <= 1 && y >= 0 && y <= 1);
        });
      }),
      RUNS,
    );
  });
});

// ---- shake ----

const shakeTuning: fc.Arbitrary<Tuning> = num(1, 40).map((shakeThreshold) => ({ ...DEFAULT_TUNING, shakeThreshold }));

describe('shake properties', () => {
  // Property 20 (kit-gestures 6.2, 6.3, 6.6): at most one shake per 400 ms, strength in (0, 1]
  it('shake events are at least 400 ms apart with strength in (0, 1]', () => {
    // Mostly strong frames at tight spacing, so the cooldown is what decides whether an event fires.
    const step = fc.record({ gap: fc.oneof(num(0, 50), num(0, 600)), ax: num(-60, 60), ay: num(-60, 60), az: num(-60, 60) });
    const lowThreshold = num(1, 8).map((shakeThreshold) => ({ ...DEFAULT_TUNING, shakeThreshold }));
    fc.assert(
      fc.property(fc.array(step, { minLength: 1, maxLength: 150 }), lowThreshold, num(0, 1e6), (steps, tun, start) => {
        let state: ShakeState = freshShakeState();
        let t = start;
        const fired: Array<{ t: number; strength: number }> = [];
        for (const { gap, ax, ay, az } of steps) {
          t += gap;
          let ev;
          [state, ev] = shakeStep(state, makeFrame(0, 0, { t, ax, ay, az }), tun);
          if (ev) fired.push(ev);
        }
        return fired.every((e, i) => {
          const prev = fired[i - 1];
          return e.strength > 0 && e.strength <= 1 && (prev === undefined || e.t - prev.t >= 400);
        });
      }),
      RUNS,
    );
  });

  // Property 21 (kit-gestures 6.5): a frame at or below the threshold changes nothing
  it('a frame at or below the threshold gives no event and no state change', () => {
    fc.assert(
      fc.property(
        shakeTuning,
        fc.option(num(0, 1e6), { nil: null }),
        fc.tuple(num(-1, 1), num(-1, 1), num(-1, 1)),
        num(0, 1),
        num(0, 1e6),
        (tun, lastT, dir, scale, t) => {
          const norm = Math.hypot(...dir) || 1;
          const mag = tun.shakeThreshold * scale; // at most the threshold
          const [ax, ay, az] = dir.map((c) => (c / norm) * mag) as Vec3;
          const state: ShakeState = { lastT };
          const f = makeFrame(0, 0, { t, ax, ay, az });
          // |a| can exceed the threshold by one rounding step; skip those
          fc.pre(Math.hypot(ax, ay, az) <= tun.shakeThreshold);
          const [next, ev] = shakeStep(state, f, tun);
          return ev === null && next === state;
        },
      ),
      RUNS,
    );
  });
});

// ---- zones ----

const zoneLayout: ZoneSpec[] = [
  { id: 'a', label: 'A', area: 'left', mode: 'tap' },
  { id: 'b', label: 'B', area: 'right', mode: 'tap' },
  { id: 'gas', label: 'Gas', area: 'right', mode: 'hold' },
  { id: 'brake', label: 'Brake', area: 'left', mode: 'hold' },
];
const zoneIds = ['a', 'b', 'gas', 'brake', 'ghost']; // 'ghost' is not in the layout

const touchKind = fc.constantFrom('down', 'down', 'move-in', 'move-out', 'up', 'up', 'cancel');
const touchScript = fc
  .array(fc.record({ kind: touchKind, pointer: fc.integer({ min: 0, max: 3 }), zone: fc.constantFrom(...zoneIds), gap: fc.oneof(num(0, 100), num(0, 600)) }), { minLength: 0, maxLength: 80 })
  .map((steps) => {
    let t = 0;
    return steps.map(({ kind, pointer, zone, gap }): ZoneTouch => {
      t += gap;
      if (kind === 'down') return { phase: 'down', pointer, zone, t };
      if (kind === 'move-in') return { phase: 'move', pointer, inside: true, t };
      if (kind === 'move-out') return { phase: 'move', pointer, inside: false, t };
      return { phase: kind, pointer, t };
    });
  });

function runTouches(touches: ZoneTouch[]) {
  let state = emptyZoneState();
  const events: ZoneEvent[] = [];
  for (const touch of touches) {
    let ev: ZoneEvent[];
    [state, ev] = zoneStep(state, touch, zoneLayout);
    events.push(...ev);
  }
  return { state, events };
}

describe('zone properties', () => {
  // Property 22 (kit-gestures 7.5, 7.6): a tap is exactly: released in time, never left, not cancelled
  it('a tap zone emits a tap if and only if released within 250 ms without leaving', () => {
    const move = fc.record({ inside: fc.boolean(), gap: num(0, 120) });
    fc.assert(
      fc.property(
        fc.constantFrom('a', 'b'),
        num(0, 1e6),
        fc.array(move, { maxLength: 5 }),
        fc.oneof(num(0, 400), fc.constantFrom(0, 249, 250, 251)),
        fc.constantFrom<'up' | 'cancel'>('up', 'up', 'cancel'),
        (zone, t0, moves, total, end) => {
          // moves happen before the release; the release is `total` ms after the touch began
          const touches: ZoneTouch[] = [{ phase: 'down', pointer: 1, zone, t: t0 }];
          let t = t0;
          let left = false;
          for (const m of moves) {
            t = Math.min(t + m.gap, t0 + total);
            touches.push({ phase: 'move', pointer: 1, inside: m.inside, t });
            if (!m.inside) left = true;
          }
          const tEnd = t0 + total;
          touches.push({ phase: end, pointer: 1, t: tEnd });
          const { events, state } = runTouches(touches);
          const expectTap = end === 'up' && !left && tEnd - t0 <= 250; // the literal from requirement 7.5, not the constant under test
          const ok = expectTap ? events.length === 1 && events[0]?.phase === 'tap' && events[0].id === zone && events[0].t === tEnd : events.length === 0;
          return ok && Object.keys(state.touches).length === 0;
        },
      ),
      RUNS,
    );
  });

  // Property 23 (kit-gestures 7.4, 7.9, 7.10): nothing is left pressed after releaseAll,
  // and down/up always alternate per hold zone
  it('downs and ups match per hold zone, alternate, and releaseAll leaves nothing held', () => {
    fc.assert(
      fc.property(touchScript, num(0, 1e6), (touches, tEnd) => {
        let state = emptyZoneState();
        const events: ZoneEvent[] = [];
        for (const touch of touches) {
          let ev: ZoneEvent[];
          [state, ev] = zoneStep(state, touch, zoneLayout);
          events.push(...ev);
        }
        let last: ZoneEvent[];
        [state, last] = releaseAll(state, zoneLayout, tEnd);
        events.push(...last);

        if (Object.keys(state.touches).length !== 0) return false;
        for (const id of ['gas', 'brake']) {
          const phases = events.filter((e) => e.id === id).map((e) => e.phase);
          // strictly alternating down, up, down, up ... ending on up
          if (!phases.every((p, i) => p === (i % 2 === 0 ? 'down' : 'up'))) return false;
          if (phases.length % 2 !== 0) return false;
        }
        return true;
      }),
      RUNS,
    );
  });

  // Property 24 (kit-gestures 7.7): tap zones only ever tap; hold zones never tap
  it('tap zones emit only tap and hold zones emit only down and up', () => {
    fc.assert(
      fc.property(touchScript, (touches) => {
        const { events } = runTouches(touches);
        return events.every((e) => {
          const mode = zoneLayout.find((z) => z.id === e.id)?.mode;
          return mode === 'tap' ? e.phase === 'tap' : mode === 'hold' && e.phase !== 'tap';
        });
      }),
      RUNS,
    );
  });
});
