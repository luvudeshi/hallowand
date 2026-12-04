import { describe, expect, it } from 'vitest';
import { DEFAULT_TUNING, type MotionFrame, type PadLayout } from '../../kit/src/types';
import {
  calibratePipeline,
  freshPipeline,
  pipelineStep,
  uncalibrate,
  type GestureEvent,
  type PipelineState,
} from '../../kit/src/screen/pipeline';
import { CLICKER_LAYOUT, RIDE_LAYOUT, frameAt } from '../../kit/src/screen/testing';

const RAW = { ...DEFAULT_TUNING, smoothing: 0 };
const RAD = Math.PI / 180;

/** Landscape, top edge to the user's left, turned like a wheel by `deg` (+ = right side lower). */
function wheel(seq: number, deg: number): MotionFrame {
  return frameAt(seq, { up: [Math.cos(deg * RAD), Math.sin(deg * RAD), 0] });
}

function feed(layout: PadLayout, frames: MotionFrame[], start?: PipelineState): [PipelineState, GestureEvent[][]] {
  let state = start ?? freshPipeline(layout);
  const out: GestureEvent[][] = [];
  for (const frame of frames) {
    const [next, events] = pipelineStep(state, frame, layout, RAW);
    state = next;
    out.push(events);
  }
  return [state, out];
}

describe('pipeline', () => {
  it('takes the first frame as the neutral pose', () => {
    const [state, out] = feed(RIDE_LAYOUT, [wheel(0, 15)]);
    expect(state.calibrated).toBe(true);
    expect(out[0]).toEqual([{ event: 'tilt', payload: { steer: 0, pitch: 0, t: 0 } }]);
  });

  it('turns a wheel angle into steer between the dead zone and full lock', () => {
    const [, out] = feed(RIDE_LAYOUT, [wheel(0, 0), wheel(1, 21), wheel(2, -21), wheel(3, 60), wheel(4, 1)]);
    const steers = out.map((events) => (events[0]?.event === 'tilt' ? events[0].payload.steer : null));
    // (21 - 2) / (40 - 2) = 0.5
    expect(steers[1]).toBeCloseTo(0.5, 9);
    expect(steers[2]).toBeCloseTo(-0.5, 9);
    expect(steers[3]).toBe(1);
    expect(steers[4]).toBe(0);
  });

  it('runs only the recognisers the layout names', () => {
    const shaken = frameAt(1, { ax: 40 });
    const [, tiltOnly] = feed(RIDE_LAYOUT, [frameAt(0), shaken]);
    expect(tiltOnly[1]?.map((e) => e.event)).toEqual(['tilt']);
    const [, nothing] = feed({ ...RIDE_LAYOUT, gestures: [] }, [frameAt(0), shaken]);
    expect(nothing).toEqual([[], []]);
    const [, all] = feed({ ...RIDE_LAYOUT, gestures: ['shake', 'point', 'tilt'] }, [frameAt(0), shaken]);
    expect(all[1]?.map((e) => e.event)).toEqual(['tilt', 'point', 'shake']);
  });

  it('puts the dot at the centre for the neutral pose and moves it with yaw and pitch', () => {
    const [, out] = feed(CLICKER_LAYOUT, [
      frameAt(0, { alpha: 100, beta: 5 }),
      // 11 degrees further right (alpha falls) and 6.5 degrees higher: a quarter of the way.
      frameAt(1, { alpha: 89, beta: 11.5 }),
      frameAt(2, { alpha: 100 + 60, beta: 5 }),
    ]);
    expect(out[0]).toEqual([{ event: 'point', payload: { x: 0.5, y: 0.5, onScreen: true, t: 0 } }]);
    const moved = out[1]?.[0];
    expect(moved?.event === 'point' && moved.payload.x).toBeCloseTo(0.75, 9);
    expect(moved?.event === 'point' && moved.payload.y).toBeCloseTo(0.25, 9);
    expect(out[2]).toEqual([{ event: 'point', payload: { x: 0, y: 0.5, onScreen: false, t: 32 } }]);
  });

  it('emits one shake for a hard spike and none inside the cooldown', () => {
    const layout: PadLayout = { ...RIDE_LAYOUT, gestures: ['shake'] };
    const [, out] = feed(layout, [frameAt(0), frameAt(1, { ax: 21 }), frameAt(2, { ax: 21 }), frameAt(40, { ax: 60 })]);
    expect(out[1]).toEqual([{ event: 'shake', payload: { strength: 0.5, t: 16 } }]);
    expect(out[2]).toEqual([]);
    expect(out[3]).toEqual([{ event: 'shake', payload: { strength: 1, t: 640 } }]);
  });

  it('calibratePipeline makes the given pose neutral and keeps the shake cooldown', () => {
    const [state] = feed({ ...RIDE_LAYOUT, gestures: ['tilt', 'shake'] }, [wheel(0, 0), { ...wheel(1, 0), ax: 30 }]);
    const again = calibratePipeline(state, wheel(2, 25), RIDE_LAYOUT);
    expect(again.shake).toBe(state.shake);
    const [, events] = pipelineStep(again, wheel(3, 25), RIDE_LAYOUT, RAW);
    expect(events).toEqual([{ event: 'tilt', payload: { steer: 0, pitch: 0, t: 48 } }]);
  });

  it('uncalibrate makes the next frame the neutral pose', () => {
    const [state] = feed(RIDE_LAYOUT, [wheel(0, 0)]);
    const [, out] = feed(RIDE_LAYOUT, [wheel(1, 30), wheel(2, 30)], uncalibrate(state));
    expect(out[0]).toEqual([{ event: 'tilt', payload: { steer: 0, pitch: 0, t: 16 } }]);
    expect(out[1]).toEqual([{ event: 'tilt', payload: { steer: 0, pitch: 0, t: 32 } }]);
    expect(uncalibrate(freshPipeline(RIDE_LAYOUT)).calibrated).toBe(false);
  });

  it('a frame with broken numbers gives no event and does not throw', () => {
    const broken = frameAt(1, { alpha: Number.NaN, up: [Number.NaN, 0, 0], ax: Number.POSITIVE_INFINITY });
    const layout: PadLayout = { ...RIDE_LAYOUT, gestures: ['tilt', 'point', 'shake'] };
    const [, out] = feed(layout, [frameAt(0), broken]);
    expect(out[1]).toEqual([]);
  });
});
