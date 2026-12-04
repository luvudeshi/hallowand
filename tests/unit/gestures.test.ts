import { describe, expect, it } from 'vitest';
import { DEFAULT_TUNING, type MotionFrame, type Tuning, type ZoneSpec } from '../../kit/src/types';
import { upVector } from '../../kit/src/sensors/up-vector';
import { calibrate } from '../../kit/src/gestures/calibrate';
import { emptyZoneState, releaseAll, zoneStep, type ZoneEvent, type ZoneTouch } from '../../kit/src/gestures/zones';
import { freshShakeState, shakeStep } from '../../kit/src/gestures/shake';
import { freshPointState, pointStep } from '../../kit/src/gestures/point';
import { neutralTilt, rightAxis, tiltAngles, tiltStep, type TiltState } from '../../kit/src/gestures/tilt';

/** A frame at the given pose. `up` always comes from upVector so tests cannot drift from the formula. */
export function frame(pose: Partial<MotionFrame> & { beta?: number; gamma?: number } = {}): MotionFrame {
  const beta = pose.beta ?? 0;
  const gamma = pose.gamma ?? 0;
  return {
    seq: 0,
    t: 0,
    alpha: 0,
    ax: 0,
    ay: 0,
    az: 0,
    ...pose,
    beta,
    gamma,
    up: pose.up ?? upVector(beta, gamma),
  };
}

const T: Tuning = DEFAULT_TUNING;

describe('tilt', () => {
  it('picks r from the layout and the sign of up[0]', () => {
    expect(rightAxis('portrait', 0.7)).toEqual([1, 0, 0]);
    expect(rightAxis('portrait', -0.7)).toEqual([1, 0, 0]);
    expect(rightAxis('landscape', 0.7)).toEqual([0, -1, 0]);
    expect(rightAxis('landscape', -0.7)).toEqual([0, 1, 0]);
    expect(rightAxis('landscape', 0)).toEqual([0, -1, 0]);
    expect(neutralTilt({ orientation: 'portrait' })).toEqual({ r: [1, 0, 0], steerZero: 0, pitchZero: 0 });
    expect(neutralTilt({ orientation: 'landscape' }).r).toEqual([0, -1, 0]);
  });

  it('flat phone, right side lowered, steers right (portrait)', () => {
    // A flat phone has up[2] = 1, i.e. pitch angle 90. Calibrated flat, pitch reads 0.
    const state: TiltState = { r: [1, 0, 0], steerZero: 0, pitchZero: 90 };
    const [, ev] = tiltStep(state, frame({ gamma: 20, t: 123 }), T);
    expect(ev?.t).toBe(123);
    expect(ev?.steer).toBeCloseTo((20 - 2) / (40 - 2), 9);
    // pitchAngle = asin(up[2]) measures the screen's lean from level in any direction,
    // so rolling the phone also lowers it. This coupling is in sensors.md as written.
    expect(ev?.pitch).toBeCloseTo((70 - 90 + 2) / 38, 9);
    const [, left] = tiltStep(state, frame({ gamma: -20 }), T);
    expect(left?.steer).toBeCloseTo(-(20 - 2) / (40 - 2), 9);
  });

  it('saturates at +-1', () => {
    const state = neutralTilt({ orientation: 'portrait' });
    expect(tiltStep(state, frame({ gamma: 80 }), T)[1]?.steer).toBe(1);
    expect(tiltStep(state, frame({ gamma: -80 }), T)[1]?.steer).toBe(-1);
  });

  it('landscape, top edge to the left: right side lower is beta increasing', () => {
    // Upright landscape with the top edge to the user's left has gamma = -90 (up[0] > 0).
    const state: TiltState = { r: [0, -1, 0], steerZero: 0, pitchZero: 0 };
    const level = frame({ beta: 0, gamma: -90 });
    expect(level.up[0]).toBeGreaterThan(0.99);
    expect(tiltStep(state, level, T)[1]?.steer).toBe(0);
    const right = tiltStep(state, frame({ beta: 20, gamma: -90 }), T)[1];
    expect(right?.steer).toBeCloseTo((20 - 2) / 38, 9);
    expect(tiltStep(state, frame({ beta: -20, gamma: -90 }), T)[1]?.steer).toBeLessThan(0);
  });

  it('landscape, top edge to the right: the mirror image', () => {
    const state: TiltState = { r: [0, 1, 0], steerZero: 0, pitchZero: 0 };
    expect(tiltStep(state, frame({ beta: 20, gamma: 90 }), T)[1]?.steer).toBeLessThan(0);
    expect(tiltStep(state, frame({ beta: -20, gamma: 90 }), T)[1]?.steer).toBeCloseTo(18 / 38, 9);
  });

  it('a neutral state has zero pitch for an upright phone, and a flat phone reads full pitch', () => {
    const state = neutralTilt({ orientation: 'portrait' });
    expect(tiltStep(state, frame({ beta: 90 }), T)[1]?.pitch).toBe(0);
    expect(tiltStep(state, frame({ beta: 0 }), T)[1]?.pitch).toBe(1);
  });

  it('pitch + means the screen faces more upward', () => {
    const state = neutralTilt({ orientation: 'portrait' });
    // Upright (beta 90) has up[2] = 0. Leaning the top back towards the face reduces beta below 90
    // and makes the screen face more upward.
    const [, ev] = tiltStep(state, frame({ beta: 60 }), T);
    expect(ev?.pitch).toBeCloseTo((tiltAngles(frame({ beta: 60 }).up, [1, 0, 0]).pitch - 2) / 38, 9);
    expect(ev?.pitch).toBeGreaterThan(0);
  });

  it('subtracts the stored zero', () => {
    const state: TiltState = { r: [1, 0, 0], steerZero: 15, pitchZero: 0 };
    expect(tiltStep(state, frame({ gamma: 15 }), T)[1]?.steer).toBe(0);
    expect(tiltStep(state, frame({ gamma: 25 }), T)[1]?.steer).toBeCloseTo(8 / 38, 9);
  });

  it('is not smoothed and does not change state', () => {
    const state = neutralTilt({ orientation: 'portrait' });
    const [s1, e1] = tiltStep(state, frame({ gamma: 30 }), { ...T, smoothing: 1 });
    const [s2, e2] = tiltStep(s1, frame({ gamma: 30 }), { ...T, smoothing: 0 });
    expect(s1).toBe(state);
    expect(s2).toBe(state);
    expect(e1).toEqual(e2);
  });

  it('ignores frames with a non-finite up vector', () => {
    const state = neutralTilt({ orientation: 'portrait' });
    const [s, ev] = tiltStep(state, frame({ up: [NaN, 0, 1] }), T);
    expect(ev).toBeNull();
    expect(s).toBe(state);
  });
});

describe('point', () => {
  const raw: Tuning = { ...DEFAULT_TUNING, smoothing: 0 };
  const at = (alpha: number, beta: number, gamma = 0, t = 0) => frame({ alpha, beta, gamma, t });

  it('puts the first frame at the centre when no calibration was given', () => {
    const [state, ev] = pointStep(freshPointState(), at(123, 50), raw);
    expect(ev).toEqual({ x: 0.5, y: 0.5, onScreen: true, t: 0 });
    expect(state.zero).toEqual({ alpha: 123, beta: 50 });
  });

  it('turning right (alpha decreases) moves the dot right', () => {
    const [s0] = pointStep(freshPointState(), at(100, 50), raw);
    const [, ev] = pointStep(s0, at(100 - 11, 50), raw); // half the 22 degree half-width
    expect(ev?.x).toBeCloseTo(0.75, 9);
    expect(ev?.y).toBeCloseTo(0.5, 9);
  });

  it('pointing up (beta increases) moves the dot up, towards y = 0', () => {
    const [s0] = pointStep(freshPointState(), at(100, 50), raw);
    const [, ev] = pointStep(s0, at(100, 50 + 6.5), raw); // half the 13 degree half-height
    expect(ev?.y).toBeCloseTo(0.25, 9);
  });

  it('clamps to the edge and reports onScreen = false beyond it, true on the edge', () => {
    const [s0] = pointStep(freshPointState(), at(0, 0), raw);
    const edge = pointStep(s0, at(-22, 0), raw)[1];
    expect(edge?.x).toBeCloseTo(1, 9);
    expect(edge?.onScreen).toBe(true);
    const off = pointStep(s0, at(-40, 0), raw)[1];
    expect(off?.x).toBe(1);
    expect(off?.onScreen).toBe(false);
    const offY = pointStep(s0, at(0, -60), raw)[1];
    expect(offY?.y).toBe(1);
    expect(offY?.onScreen).toBe(false);
  });

  it('handles the alpha wrap at 0/360', () => {
    const [s0] = pointStep(freshPointState(), at(355, 0), raw);
    const [, ev] = pointStep(s0, at(5, 0), raw); // turned 10 degrees left across the seam
    expect(ev?.x).toBeCloseTo(0.5 - 10 / 44, 9);
  });

  it('ignores wrist roll', () => {
    const [s0] = pointStep(freshPointState(), at(100, 50), raw);
    const a = pointStep(s0, at(95, 55, 0), raw)[1];
    const b = pointStep(s0, at(95, 55, 70), raw)[1];
    expect(a).toEqual(b);
  });

  it('smooths when smoothing > 0 and leaves the first sample alone', () => {
    const smooth: Tuning = { ...DEFAULT_TUNING, smoothing: 0.8 };
    const [s0, e0] = pointStep(freshPointState(), at(100, 50, 0, 0), smooth);
    expect(e0?.x).toBe(0.5);
    const [, e1] = pointStep(s0, at(90, 50, 0, 16), smooth);
    const target = 0.5 + 10 / 44;
    expect(e1?.x).toBeGreaterThan(0.5);
    expect(e1?.x).toBeLessThan(target);
  });

  it('applies the smoothing to the clamped value, not the raw one', () => {
    const smooth: Tuning = { ...DEFAULT_TUNING, smoothing: 0.8 };
    const [s0] = pointStep(freshPointState(), at(0, 0, 0, 0), smooth);
    const [s1, e1] = pointStep(s0, at(-300, 0, 0, 16), smooth); // far off to the right
    expect(e1?.x).toBeLessThanOrEqual(1);
    expect(s1.fx?.x).toBeLessThanOrEqual(1);
  });

  it('ignores frames with non-finite alpha, beta or t, and degenerate tuning', () => {
    const state = freshPointState();
    for (const bad of [at(NaN, 0), at(0, Infinity), at(0, 0, 0, NaN)]) {
      const [s, ev] = pointStep(state, bad, raw);
      expect(ev).toBeNull();
      expect(s).toBe(state);
    }
    expect(pointStep(state, at(0, 0), { ...raw, pointYawDeg: 0 })[1]).toBeNull();
  });
});

describe('calibrate', () => {
  const portrait = { orientation: 'portrait' } as const;
  const landscape = { orientation: 'landscape' } as const;

  it('uses (1,0,0) for portrait whatever the pose', () => {
    expect(calibrate(frame({ beta: 0, gamma: -90 }), portrait).tilt.r).toEqual([1, 0, 0]);
    expect(calibrate(frame({ beta: 90 }), portrait).tilt.r).toEqual([1, 0, 0]);
  });

  it('picks the landscape axis from the sign of up[0]', () => {
    expect(calibrate(frame({ beta: 0, gamma: -90 }), landscape).tilt.r).toEqual([0, -1, 0]);
    expect(calibrate(frame({ beta: 0, gamma: 90 }), landscape).tilt.r).toEqual([0, 1, 0]);
    expect(calibrate(frame({ up: [0, 1, 0] }), landscape).tilt.r).toEqual([0, -1, 0]);
  });

  it('stores the pose angles as zero, so the calibrated pose reads steer 0 and pitch 0', () => {
    for (const [layout, pose] of [
      [portrait, frame({ beta: 70, gamma: 12 })],
      [landscape, frame({ beta: 15, gamma: -80 })],
      [landscape, frame({ beta: -15, gamma: 80 })],
    ] as const) {
      const cal = calibrate(pose, layout);
      const [, ev] = tiltStep(cal.tilt, pose, DEFAULT_TUNING);
      expect(ev).toEqual({ steer: 0, pitch: 0, t: pose.t });
    }
  });

  it('stores alpha and beta and empties the point filters', () => {
    const cal = calibrate(frame({ alpha: 200, beta: 33 }), portrait);
    expect(cal.point).toEqual({ zero: { alpha: 200, beta: 33 }, fx: null, fy: null });
  });

  it('puts the dot at the centre right after, even with smoothing and an old filter state', () => {
    const heavy: Tuning = { ...DEFAULT_TUNING, smoothing: 1 };
    let [s] = pointStep(freshPointState(), frame({ alpha: 0, beta: 0, t: 0 }), heavy);
    [s] = pointStep(s, frame({ alpha: -20, beta: 0, t: 16 }), heavy);
    expect(s.fx?.x).not.toBe(0.5);
    const pose = frame({ alpha: -20, beta: 0, t: 32 });
    const [, ev] = pointStep(calibrate(pose, portrait).point, pose, heavy);
    expect(ev).toMatchObject({ x: 0.5, y: 0.5, onScreen: true });
  });

  it('never stores NaN from a bad frame', () => {
    const bad = calibrate(frame({ up: [NaN, 0, 1], alpha: NaN }), landscape);
    expect(bad.tilt).toEqual(neutralTilt(landscape));
    expect(bad.point).toEqual(freshPointState());
  });
});

describe('shake', () => {
  const at = (t: number, mag: number) => frame({ t, ax: mag, ay: 0, az: 0 });

  it('stays quiet at or below the threshold and leaves the state alone', () => {
    const s = freshShakeState();
    for (const mag of [0, 9.8, 14]) {
      const [next, ev] = shakeStep(s, at(0, mag), T);
      expect(ev).toBeNull();
      expect(next).toBe(s);
    }
  });

  it('scales strength from the threshold to twice the threshold', () => {
    expect(shakeStep(freshShakeState(), at(0, 21), T)[1]?.strength).toBeCloseTo(0.5, 9);
    expect(shakeStep(freshShakeState(), at(0, 28), T)[1]?.strength).toBe(1);
    expect(shakeStep(freshShakeState(), at(0, 80), T)[1]?.strength).toBe(1);
  });

  it('uses the magnitude of all three axes', () => {
    const f = frame({ t: 5, ax: 10, ay: -10, az: 10 }); // 17.3
    expect(shakeStep(freshShakeState(), f, T)[1]?.strength).toBeCloseTo(Math.hypot(10, 10, 10) / 14 - 1, 9);
  });

  it('fires once, then waits 400 ms of frame time', () => {
    let s = freshShakeState();
    const fired: number[] = [];
    for (let t = 1000; t <= 1900; t += 50) {
      let ev;
      [s, ev] = shakeStep(s, at(t, 30), T);
      if (ev) fired.push(ev.t);
    }
    expect(fired).toEqual([1000, 1400, 1800]);
  });

  it('allows a shake exactly 400 ms later but not 399', () => {
    const [s] = shakeStep(freshShakeState(), at(100, 30), T);
    expect(shakeStep(s, at(499, 30), T)[1]).toBeNull();
    expect(shakeStep(s, at(500, 30), T)[1]).not.toBeNull();
  });

  it('treats an earlier timestamp as a clock restart', () => {
    const [s] = shakeStep(freshShakeState(), at(50_000, 30), T);
    expect(shakeStep(s, at(10, 30), T)[1]).not.toBeNull();
  });

  it('does not start the cooldown from weak frames', () => {
    const [s] = shakeStep(freshShakeState(), at(0, 30), T);
    const [s2] = shakeStep(s, at(100, 5), T);
    expect(s2).toBe(s);
    expect(shakeStep(s2, at(400, 30), T)[1]).not.toBeNull();
  });

  it('ignores non-finite frames', () => {
    const s = freshShakeState();
    expect(shakeStep(s, frame({ ax: NaN, t: 0 }), T)).toEqual([s, null]);
    expect(shakeStep(s, frame({ ax: 30, t: Infinity }), T)).toEqual([s, null]);
  });
});

describe('zones', () => {
  const zones: ZoneSpec[] = [
    { id: 'next', label: 'Next', area: 'right', mode: 'tap' },
    { id: 'gas', label: 'Gas', area: 'right', mode: 'hold' },
    { id: 'brake', label: 'Brake', area: 'left', mode: 'hold' },
  ];
  const run = (touches: ZoneTouch[]) => {
    let s = emptyZoneState();
    const events: ZoneEvent[] = [];
    for (const touch of touches) {
      let ev: ZoneEvent[];
      [s, ev] = zoneStep(s, touch, zones);
      events.push(...ev);
    }
    return { state: s, events };
  };
  const down = (pointer: number, zone: string, t: number): ZoneTouch => ({ phase: 'down', pointer, zone, t });
  const up = (pointer: number, t: number): ZoneTouch => ({ phase: 'up', pointer, t });
  const move = (pointer: number, inside: boolean, t: number): ZoneTouch => ({ phase: 'move', pointer, inside, t });
  const cancel = (pointer: number, t: number): ZoneTouch => ({ phase: 'cancel', pointer, t });

  it('a quick press on a tap zone is a tap, stamped with the release time', () => {
    expect(run([down(1, 'next', 100), up(1, 180)]).events).toEqual([{ id: 'next', phase: 'tap', t: 180 }]);
  });

  it('250 ms is still a tap, 251 ms is not', () => {
    expect(run([down(1, 'next', 100), up(1, 350)]).events).toHaveLength(1);
    expect(run([down(1, 'next', 100), up(1, 351)]).events).toHaveLength(0);
  });

  it('a tap zone ignores a press that left the zone, even if it came back', () => {
    expect(run([down(1, 'next', 0), move(1, false, 50), move(1, true, 80), up(1, 100)]).events).toEqual([]);
  });

  it('a cancelled press is not a tap', () => {
    const r = run([down(1, 'next', 0), cancel(1, 50)]);
    expect(r.events).toEqual([]);
    expect(r.state.touches).toEqual({});
  });

  it('a tap zone emits no down or up', () => {
    expect(run([down(1, 'next', 0), up(1, 10)]).events.map((e) => e.phase)).toEqual(['tap']);
  });

  it('a hold zone emits down then up, however long, and never a tap', () => {
    expect(run([down(1, 'gas', 0), up(1, 20)]).events).toEqual([
      { id: 'gas', phase: 'down', t: 0 },
      { id: 'gas', phase: 'up', t: 20 },
    ]);
    expect(run([down(1, 'gas', 0), up(1, 5000)]).events.map((e) => e.phase)).toEqual(['down', 'up']);
  });

  it('a hold continues when the finger slides out, and ends on release', () => {
    expect(run([down(1, 'gas', 0), move(1, false, 10), move(1, true, 20)]).events.map((e) => e.phase)).toEqual(['down']);
    expect(run([down(1, 'gas', 0), move(1, false, 10), up(1, 30)]).events.map((e) => e.phase)).toEqual(['down', 'up']);
  });

  it('a cancelled hold still ends with up', () => {
    expect(run([down(1, 'gas', 0), cancel(1, 40)]).events).toEqual([
      { id: 'gas', phase: 'down', t: 0 },
      { id: 'gas', phase: 'up', t: 40 },
    ]);
  });

  it('two fingers on one hold zone give one down and one up', () => {
    const r = run([down(1, 'gas', 0), down(2, 'gas', 10), up(1, 20), up(2, 30)]);
    expect(r.events).toEqual([
      { id: 'gas', phase: 'down', t: 0 },
      { id: 'gas', phase: 'up', t: 30 },
    ]);
  });

  it('gas and brake together are independent', () => {
    const r = run([down(1, 'gas', 0), down(2, 'brake', 5), up(1, 10)]);
    expect(r.events.map((e) => `${e.id}:${e.phase}`)).toEqual(['gas:down', 'brake:down', 'gas:up']);
    expect(Object.keys(r.state.touches)).toEqual(['2']);
  });

  it('ignores a second down for a pointer already down, unknown pointers and unknown zones', () => {
    const r = run([down(1, 'gas', 0), down(1, 'brake', 5), up(9, 6), move(9, false, 7), down(3, 'nope', 8)]);
    expect(r.events).toEqual([{ id: 'gas', phase: 'down', t: 0 }]);
    expect(Object.keys(r.state.touches)).toEqual(['1']);
  });

  it('releaseAll lets go of every held zone once and empties the state', () => {
    const s = run([down(1, 'gas', 0), down(2, 'gas', 1), down(3, 'brake', 2), down(4, 'next', 3)]).state;
    const [after, events] = releaseAll(s, zones, 99);
    expect(events).toEqual([
      { id: 'gas', phase: 'up', t: 99 },
      { id: 'brake', phase: 'up', t: 99 },
    ]);
    expect(after).toEqual(emptyZoneState());
    expect(releaseAll(after, zones, 100)[1]).toEqual([]);
  });

  it('does not touch the state it was given', () => {
    const s = emptyZoneState();
    zoneStep(s, down(1, 'gas', 0), zones);
    expect(s).toEqual({ touches: {} });
  });
});
