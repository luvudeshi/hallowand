import { describe, it } from 'vitest';
import fc from 'fast-check';
import { upVector, type Vec3 } from '../../kit/src/sensors/up-vector';
import { INITIAL_THROTTLE, throttleStep, type ThrottleState } from '../../kit/src/sensors/throttle';
import { applyMotion, applyOrientation, initialAssembler, FRAME_INTERVAL_MS } from '../../kit/src/sensors/assemble';
import { highPassStep, type HighPassState } from '../../kit/src/sensors/high-pass';
import type { MotionFrame } from '../../kit/src/types';

const RUNS = { numRuns: 200 };
const num = (min: number, max: number) => fc.double({ min, max, noNaN: true, noDefaultInfinity: true });

describe('sensors properties', () => {
  // Property 9 (kit-gestures 2.2): the up vector has length 1
  it('upVector is a unit vector', () => {
    fc.assert(
      fc.property(num(-360, 360), num(-360, 360), (beta, gamma) => {
        const [x, y, z] = upVector(beta, gamma);
        return Math.abs(Math.hypot(x, y, z) - 1) < 1e-9;
      }),
      RUNS,
    );
  });

  // Property 25 (kit-gestures 8.10): the throttle never lets more than 60 fps through
  it('throttle stays within the frame budget, with jittery timestamps', () => {
    fc.assert(
      fc.property(fc.array(num(0.01, 60), { minLength: 1, maxLength: 200 }), num(0, 1e5), (gaps, start) => {
        let t = start;
        let state: ThrottleState = INITIAL_THROTTLE;
        const emitted: number[] = [];
        for (const gap of gaps) {
          t += gap;
          let ok: boolean;
          [state, ok] = throttleStep(state, t, FRAME_INTERVAL_MS);
          if (ok) emitted.push(t);
        }
        const I = FRAME_INTERVAL_MS;
        const e0 = emitted[0];
        if (e0 === undefined) return false; // the first frame always passes
        for (let j = 0; j < emitted.length; j++) {
          const ej = emitted[j] as number;
          if (ej - e0 < j * I - 1e-6) return false;
          for (let i = 0; i < j; i++) {
            if (ej - (emitted[i] as number) < (j - i - 1) * I - 1e-6) return false;
          }
        }
        return true;
      }),
      RUNS,
    );
  });

  // Property 26 (kit-gestures 8.5, 8.6): seq counts 0, 1, 2 with no gaps, and up comes from beta and gamma
  it('assembled frames have gap-free seq and up = upVector(beta, gamma)', () => {
    const angle = fc.oneof(num(-360, 360), fc.constant(null));
    const reading = fc.option(fc.record({ x: fc.oneof(num(-50, 50), fc.constant(null)), y: num(-50, 50), z: num(-50, 50) }), { nil: null });
    const step = fc.record({
      gap: num(0.5, 40),
      alpha: angle,
      beta: angle,
      gamma: angle,
      acceleration: reading,
      withGravity: reading,
    });
    fc.assert(
      fc.property(fc.array(step, { minLength: 1, maxLength: 80 }), (steps) => {
        let s = initialAssembler();
        let t = 0;
        const frames: MotionFrame[] = [];
        for (const st of steps) {
          t += st.gap;
          s = applyMotion(s, { t, acceleration: st.acceleration, accelerationIncludingGravity: st.withGravity });
          let f: MotionFrame | null;
          [s, f] = applyOrientation(s, { t, alpha: st.alpha, beta: st.beta, gamma: st.gamma });
          if (f) frames.push(f);
        }
        return frames.every((f, i) => {
          const up = upVector(f.beta, f.gamma);
          return (
            f.seq === i &&
            f.up.every((c, k) => c === up[k]) &&
            [f.alpha, f.beta, f.gamma, f.ax, f.ay, f.az].every(Number.isFinite)
          );
        });
      }),
      RUNS,
    );
  });

  // Property 27 (kit-gestures 8.14): a constant input is high-passed to zero
  it('high-pass output goes to zero for a constant input', () => {
    const vec = fc.tuple(num(-30, 30), num(-30, 30), num(-30, 30));
    fc.assert(
      fc.property(vec, vec, num(10, 50), (start, constant, dt) => {
        let [state] = highPassStep(null, start as Vec3, 0);
        let out: Vec3 = [0, 0, 0];
        for (let i = 1; i <= 1000; i++) [state, out] = highPassStep(state as HighPassState, constant as Vec3, i * dt);
        return Math.hypot(...out) < 1e-6;
      }),
      RUNS,
    );
  });
});
