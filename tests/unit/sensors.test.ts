import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { upVector, type Vec3 } from '../../kit/src/sensors/up-vector';
import { highPassStep } from '../../kit/src/sensors/high-pass';
import {
  ACCEL_STALE_MS,
  applyMotion,
  applyOrientation,
  initialAssembler,
  type MotionSample,
  type OrientationSample,
} from '../../kit/src/sensors/assemble';
import type { MotionFrame } from '../../kit/src/types';
import { readMotion, type ReadMotionOptions } from '../../kit/src/sensors/read-motion';
import { needsPermission, requestPermission, type PermissionEnv } from '../../kit/src/sensors/permission';
import { INITIAL_THROTTLE, throttleStep, type ThrottleState } from '../../kit/src/sensors/throttle';

function expectVec(actual: Vec3, expected: Vec3): void {
  expect(actual[0]).toBeCloseTo(expected[0], 9);
  expect(actual[1]).toBeCloseTo(expected[1], 9);
  expect(actual[2]).toBeCloseTo(expected[2], 9);
}

describe('upVector', () => {
  it('flat on a table, face up, is (0, 0, 1)', () => {
    expectVec(upVector(0, 0), [0, 0, 1]);
  });
  it('upright portrait is (0, 1, 0)', () => {
    expectVec(upVector(90, 0), [0, 1, 0]);
  });
  it('right side lowered (gamma > 0) gives a negative x', () => {
    expectVec(upVector(0, 30), [-0.5, 0, Math.cos(Math.PI / 6)]);
  });
  it('upright landscape, either way round, lies in the x-y plane', () => {
    expectVec(upVector(0, -90), [1, 0, 0]);
    expectVec(upVector(0, 90), [-1, 0, 0]);
  });
  it('is continuous across the gamma flip: the same pose reported either way gives the same vector', () => {
    // Beyond gamma = 90 the browser reports (180 - beta, gamma - 180) for the same physical pose.
    expectVec(upVector(20, 91), upVector(160, -89));
    expectVec(upVector(-35, 100), upVector(215, -80));
  });
});

describe('highPassStep', () => {
  it('returns zero for the first sample', () => {
    const [, out] = highPassStep(null, [0, 0, 9.81], 0);
    expect(out).toEqual([0, 0, 0]);
  });
  it('lets a sudden change through and then lets it fade', () => {
    let [state] = highPassStep(null, [0, 0, 9.81], 0);
    let out: Vec3;
    [state, out] = highPassStep(state, [20, 0, 9.81], 16);
    expect(out[0]).toBeGreaterThan(15);
    for (let t = 32; t < 5000; t += 16) [state, out] = highPassStep(state, [20, 0, 9.81], t);
    expect(Math.abs(out[0])).toBeLessThan(1e-3);
  });
  it('ignores the sign of gravity: flipped input gives the same magnitude', () => {
    const run = (sign: number) => {
      let [state] = highPassStep(null, [0, 0, 9.81 * sign], 0);
      let out: Vec3 = [0, 0, 0];
      [state, out] = highPassStep(state, [12 * sign, 3 * sign, 9.81 * sign], 16);
      return Math.hypot(...out);
    };
    expect(run(1)).toBeCloseTo(run(-1), 9);
  });
  it('does not blow up when time repeats or goes backwards', () => {
    const [s1] = highPassStep(null, [1, 2, 3], 100);
    const [, out] = highPassStep(s1, [4, 5, 6], 50);
    expect(out.every(Number.isFinite)).toBe(true);
  });
});

describe('throttleStep', () => {
  const I = 1000 / 60;
  const run = (times: number[]) => {
    let s: ThrottleState = INITIAL_THROTTLE;
    return times.filter((t) => {
      let ok: boolean;
      [s, ok] = throttleStep(s, t, I);
      return ok;
    });
  };
  it('passes the first frame and drops one that comes too soon', () => {
    expect(run([0, 5, 10])).toEqual([0]);
  });
  it('keeps 60 Hz with jittery timestamps instead of halving it', () => {
    const times = Array.from({ length: 60 }, (_, i) => i * 16 + (i % 2 === 0 ? 0 : 1)); // 16, 17 ms gaps
    expect(run(times).length).toBeGreaterThanOrEqual(55);
  });
  it('thins a 200 Hz sensor to at most 60 per second', () => {
    const times = Array.from({ length: 200 }, (_, i) => i * 5);
    expect(run(times).length).toBeLessThanOrEqual(61);
  });
  it('restarts when the clock goes backwards', () => {
    expect(run([10_000, 10_020, 5, 30])).toEqual([10_000, 10_020, 5, 30]);
  });
});

describe('frame assembler', () => {
  const orient = (t: number, beta: number | null = 10, gamma: number | null = 20, alpha: number | null = 30): OrientationSample => ({
    t,
    alpha,
    beta,
    gamma,
  });

  it('builds a frame from orientation with up from beta and gamma, and seq starting at 0', () => {
    const [state, frame] = applyOrientation(initialAssembler(), orient(1000));
    expect(frame).not.toBeNull();
    expect(frame?.seq).toBe(0);
    expect(frame?.alpha).toBe(30);
    expect(frame?.up).toEqual(upVector(10, 20));
    expect(frame?.ax).toBe(0);
    expect(state.seq).toBe(1);
  });

  it('numbers frames 0, 1, 2 and skips throttled ones without using a number', () => {
    let s = initialAssembler();
    const seqs: number[] = [];
    for (const t of [0, 5, 17, 20, 34]) {
      let f: MotionFrame | null;
      [s, f] = applyOrientation(s, orient(t));
      if (f) seqs.push(f.seq);
    }
    expect(seqs).toEqual([0, 1, 2]);
  });

  it('uses gravity-free acceleration when the phone provides it', () => {
    let s = applyMotion(initialAssembler(), {
      t: 990,
      acceleration: { x: 1, y: -2, z: 3 },
      accelerationIncludingGravity: { x: 0, y: 0, z: 9.8 },
    });
    let f: MotionFrame | null;
    [s, f] = applyOrientation(s, orient(1000));
    expect([f?.ax, f?.ay, f?.az]).toEqual([1, -2, 3]);
  });

  it('falls back to high-passed acceleration with gravity and reports its magnitude in ax', () => {
    const withG = (x: number, y: number, z: number): MotionSample => ({
      t: 0,
      acceleration: { x: null, y: null, z: null },
      accelerationIncludingGravity: { x, y, z },
    });
    let s = initialAssembler();
    s = applyMotion(s, { ...withG(0, 0, 9.8), t: 0 });
    s = applyMotion(s, { ...withG(15, 0, 9.8), t: 16 });
    const [, f] = applyOrientation(s, orient(20));
    expect(f?.ax).toBeGreaterThan(12);
    expect(f?.ay).toBe(0);
    expect(f?.az).toBe(0);
  });

  it('fallback magnitude is the same whichever way the platform signs gravity', () => {
    const run = (sign: number) => {
      let s = initialAssembler();
      s = applyMotion(s, { t: 0, acceleration: null, accelerationIncludingGravity: { x: 0, y: 0, z: 9.8 * sign } });
      s = applyMotion(s, { t: 16, acceleration: null, accelerationIncludingGravity: { x: 15 * sign, y: 0, z: 9.8 * sign } });
      return applyOrientation(s, orient(20))[1]?.ax;
    };
    expect(run(1)).toBeCloseTo(run(-1) as number, 9);
  });

  it('treats a partly null acceleration as missing', () => {
    let s = applyMotion(initialAssembler(), {
      t: 0,
      acceleration: { x: 4, y: null, z: 1 },
      accelerationIncludingGravity: null,
    });
    const [, f] = applyOrientation(s, orient(10));
    expect([f?.ax, f?.ay, f?.az]).toEqual([0, 0, 0]);
  });

  it('reports zeros once the motion stream is stale', () => {
    let s = applyMotion(initialAssembler(), { t: 0, acceleration: { x: 30, y: 0, z: 0 }, accelerationIncludingGravity: null });
    expect(applyOrientation(s, orient(100))[1]?.ax).toBe(30);
    expect(applyOrientation(s, orient(ACCEL_STALE_MS + 1))[1]?.ax).toBe(0);
  });

  it('reads a null alpha as 0 and skips frames with null or non-finite beta or gamma', () => {
    const [, f] = applyOrientation(initialAssembler(), orient(0, 10, 20, null));
    expect(f?.alpha).toBe(0);
    for (const bad of [orient(0, null, 20), orient(0, 10, null), orient(0, NaN, 20), orient(0, 10, Infinity)]) {
      const [s, none] = applyOrientation(initialAssembler(), bad);
      expect(none).toBeNull();
      expect(s.seq).toBe(0);
    }
  });
});

describe('permission', () => {
  const answer = (value: string) => ({ requestPermission: () => Promise.resolve(value) });

  it('Android-like: no permission functions, nothing needed, granted', async () => {
    const env: PermissionEnv = { DeviceOrientationEvent: {}, DeviceMotionEvent: {} };
    expect(needsPermission(env)).toBe(false);
    expect(await requestPermission(env)).toBe('granted');
    expect(needsPermission({})).toBe(false);
    expect(await requestPermission({})).toBe('granted');
  });

  it('iOS-like: needs a tap, and both requests are started before either is awaited', async () => {
    const order: string[] = [];
    const env: PermissionEnv = {
      DeviceOrientationEvent: { requestPermission: () => (order.push('orientation'), Promise.resolve('granted')) },
      DeviceMotionEvent: { requestPermission: () => (order.push('motion'), Promise.resolve('granted')) },
    };
    expect(needsPermission(env)).toBe(true);
    const pending = requestPermission(env);
    expect(order).toEqual(['orientation', 'motion']); // both called synchronously
    expect(await pending).toBe('granted');
  });

  it('is denied when either answer is not granted', async () => {
    expect(await requestPermission({ DeviceOrientationEvent: answer('granted'), DeviceMotionEvent: answer('denied') })).toBe('denied');
    expect(await requestPermission({ DeviceOrientationEvent: answer('denied'), DeviceMotionEvent: answer('granted') })).toBe('denied');
    expect(await requestPermission({ DeviceOrientationEvent: answer('prompt') })).toBe('denied');
  });

  it('is denied, not rejected, when a request rejects or throws', async () => {
    const rejects = { requestPermission: () => Promise.reject(new Error('NotAllowedError')) };
    const throws = {
      requestPermission: (): Promise<string> => {
        throw new Error('not in a user gesture');
      },
    };
    expect(await requestPermission({ DeviceOrientationEvent: rejects, DeviceMotionEvent: answer('granted') })).toBe('denied');
    expect(await requestPermission({ DeviceOrientationEvent: throws })).toBe('denied');
    expect(await requestPermission({ DeviceOrientationEvent: answer('granted'), DeviceMotionEvent: throws })).toBe('denied');
  });

  it('works when only one of the two APIs has a permission function', async () => {
    const env: PermissionEnv = { DeviceOrientationEvent: answer('granted'), DeviceMotionEvent: {} };
    expect(needsPermission(env)).toBe(true);
    expect(await requestPermission(env)).toBe('granted');
  });

  it('keeps `this` when calling the browser method', async () => {
    const api = {
      ok: 'granted',
      requestPermission(this: { ok: string }) {
        return Promise.resolve(this.ok);
      },
    };
    expect(await requestPermission({ DeviceOrientationEvent: api })).toBe('granted');
  });

  it('defaults to the global environment, which has no motion APIs in Node', async () => {
    expect(needsPermission()).toBe(false);
    expect(await requestPermission()).toBe('granted');
  });
});

describe('readMotion', () => {
  /** Node's EventTarget stands in for window; events carry the same fields as the browser's. */
  function setup(options: Partial<ReadMotionOptions> = {}) {
    const target = new EventTarget();
    let clock = 1000;
    const frames: MotionFrame[] = [];
    const listeners = { added: 0, removed: 0 };
    const spy = {
      addEventListener: (...a: Parameters<EventTarget['addEventListener']>) => (listeners.added++, target.addEventListener(...a)),
      removeEventListener: (...a: Parameters<EventTarget['removeEventListener']>) => (listeners.removed++, target.removeEventListener(...a)),
    } as unknown as ReadMotionOptions['target'];
    const stop = readMotion((f) => frames.push(f), { target: spy, now: () => clock, ...options });
    const orient = (fields: object) => target.dispatchEvent(Object.assign(new Event('deviceorientation'), fields));
    const motion = (fields: object) => target.dispatchEvent(Object.assign(new Event('devicemotion'), fields));
    return { frames, stop, orient, motion, listeners, advance: (ms: number) => (clock += ms) };
  }

  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('turns events into frames with growing seq, up from beta/gamma, and attaches acceleration', () => {
    const h = setup();
    h.motion({ acceleration: { x: 3, y: 0, z: 4 }, accelerationIncludingGravity: null });
    h.orient({ alpha: 10, beta: 20, gamma: 30 });
    h.advance(20);
    h.orient({ alpha: 11, beta: 20, gamma: 30 });
    expect(h.frames.map((f) => f.seq)).toEqual([0, 1]);
    expect(h.frames[0]).toMatchObject({ alpha: 10, beta: 20, gamma: 30, ax: 3, ay: 0, az: 4, t: 1000 });
    expect(h.frames[0]?.up).toEqual(upVector(20, 30));
    h.stop();
  });

  it('caps the rate at 60 fps', () => {
    const h = setup();
    for (let i = 0; i < 200; i++) {
      h.orient({ alpha: 0, beta: 0, gamma: 0 });
      h.advance(5); // a 200 Hz sensor
    }
    expect(h.frames.length).toBeLessThanOrEqual(61);
    expect(h.frames.length).toBeGreaterThan(50);
    h.stop();
  });

  it('uses the high-passed fallback when acceleration is null', () => {
    const h = setup();
    h.motion({ acceleration: null, accelerationIncludingGravity: { x: 0, y: 0, z: 9.8 } });
    h.advance(16);
    h.motion({ acceleration: null, accelerationIncludingGravity: { x: 18, y: 0, z: 9.8 } });
    h.orient({ alpha: 0, beta: 0, gamma: 0 });
    expect(h.frames[0]?.ax).toBeGreaterThan(14);
    expect(h.frames[0]?.az).toBe(0);
    h.stop();
  });

  it('removes every listener and its timer when stopped, and calls nothing afterwards', () => {
    const onUnavailable = vi.fn();
    const h = setup({ onUnavailable });
    expect(h.listeners.added).toBe(2);
    h.stop();
    expect(h.listeners.removed).toBe(2);
    h.orient({ alpha: 0, beta: 0, gamma: 0 });
    expect(h.frames).toHaveLength(0);
    vi.advanceTimersByTime(10_000);
    expect(onUnavailable).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('calls onUnavailable once when no usable orientation arrives in time', () => {
    const onUnavailable = vi.fn();
    const h = setup({ onUnavailable, unavailableAfterMs: 1500 });
    h.orient({ alpha: null, beta: null, gamma: null }); // what desktop Chrome fires
    vi.advanceTimersByTime(1499);
    expect(onUnavailable).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onUnavailable).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(10_000);
    expect(onUnavailable).toHaveBeenCalledTimes(1);
    h.stop();
  });

  it('does not call onUnavailable once a usable event has arrived', () => {
    const onUnavailable = vi.fn();
    const h = setup({ onUnavailable });
    h.orient({ alpha: 0, beta: 5, gamma: 5 });
    vi.advanceTimersByTime(10_000);
    expect(onUnavailable).not.toHaveBeenCalled();
    h.stop();
  });
});
