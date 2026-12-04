import { describe, expect, it } from 'vitest';
import { SETTLED, SETTLE_FRAMES, holdChanged, holdFor, settleStep, startSettle, type Settle } from '../../kit/src/workshop/hold';
import { presetDesign, reduceDesign, toLayout } from '../../kit/src/workshop/model';

// How the ghost hand holds the preview phone, and when the preview re-centres.
// Spec: .kiro/specs/kit-workshop/ (requirement 14; property 9).

const wheel = toLayout(presetDesign('wheel'));
const remote = toLayout(presetDesign('remote'));
const blank = toLayout(presetDesign('blank'));
const withMotion = (start: 'wheel' | 'remote' | 'blank', motion: 'tilt' | 'point' | 'shake', on: boolean) =>
  toLayout(reduceDesign(presetDesign(start), { type: 'motion', motion, on }));

describe('holdFor', () => {
  it('is flat for a pointer and upright for a wheel', () => {
    expect(holdFor(remote)).toBe('remote');
    expect(holdFor(wheel)).toBe('wheel-landscape');
    expect(holdFor({ gestures: ['tilt'], orientation: 'portrait' })).toBe('wheel-portrait');
    expect(holdFor({ gestures: ['tilt', 'point'], orientation: 'landscape' })).toBe('remote');
    expect(holdFor(blank)).toBe('wheel-portrait');
  });
});

describe('holdChanged', () => {
  it('is true when Point goes on or off', () => {
    expect(holdChanged(wheel, withMotion('wheel', 'point', true))).toBe(true);
    expect(holdChanged(remote, withMotion('remote', 'point', false))).toBe(true);
    expect(holdChanged(blank, withMotion('blank', 'point', true))).toBe(true);
  });

  it('is true when a wheel turns between upright and sideways', () => {
    expect(holdChanged({ gestures: ['tilt'], orientation: 'portrait' }, { gestures: ['tilt'], orientation: 'landscape' })).toBe(true);
  });

  it('is false when the hand holds the phone the same way', () => {
    expect(holdChanged(wheel, withMotion('wheel', 'shake', false))).toBe(false);
    expect(holdChanged(remote, withMotion('remote', 'tilt', true))).toBe(false);
    expect(holdChanged({ gestures: ['point'], orientation: 'portrait' }, { gestures: ['point'], orientation: 'landscape' })).toBe(false);
    expect(holdChanged(wheel, wheel)).toBe(false);
  });
});

describe('settleStep', () => {
  const run = (start: Settle, frames: number): boolean[] => {
    const said: boolean[] = [];
    let state = start;
    for (let i = 0; i < frames; i++) {
      const [next, recenter] = settleStep(state);
      state = next;
      said.push(recenter);
    }
    return said;
  };

  it('waits three frames', () => {
    expect(SETTLE_FRAMES).toBe(3);
  });

  it('says re-centre once, on the last frame of the wait', () => {
    expect(run(startSettle(), 6)).toEqual([false, false, true, false, false, false]);
  });

  it('says nothing when no hold changed', () => {
    expect(run(SETTLED, 5)).toEqual([false, false, false, false, false]);
  });

  it('starts the wait again when the hold changes during it', () => {
    const [afterOne] = settleStep(startSettle());
    expect(afterOne.left).toBe(2);
    expect(run(startSettle(), 3)).toEqual([false, false, true]);
  });
});
