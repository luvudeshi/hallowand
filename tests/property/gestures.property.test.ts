import { describe, it } from 'vitest';
import fc from 'fast-check';
import { DEFAULT_TUNING, type MotionFrame, type PadLayout, type Tuning } from '../../kit/src/types';
import { upVector, type Vec3 } from '../../kit/src/sensors/up-vector';
import { calibrate } from '../../kit/src/gestures/calibrate';
import { tiltStep } from '../../kit/src/gestures/tilt';

const RUNS = { numRuns: 200 };
const num = (min: number, max: number) => fc.double({ min, max, noNaN: true, noDefaultInfinity: true });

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
