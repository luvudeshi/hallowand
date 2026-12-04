import { describe, expect, it } from 'vitest';
import { AT_REST, feelFromPointer, feelStep, freshFeel, type Feel, type FeelState } from '../../kit/src/pad/feel';
import type { MotionFrame, PadLayout } from '../../kit/src/types';

// What the pad shows of the hand. Spec: .kiro/specs/kit-pad/ (requirements 14.1 to 14.4, 14.6).

const LANDSCAPE: Pick<PadLayout, 'orientation'> = { orientation: 'landscape' };
const PORTRAIT: Pick<PadLayout, 'orientation'> = { orientation: 'portrait' };
const rad = (deg: number): number => (deg * Math.PI) / 180;

const frame = (seq: number, part: Partial<MotionFrame> = {}): MotionFrame => ({
  seq,
  t: seq * 16,
  alpha: 0,
  beta: 0,
  gamma: 0,
  ax: 0,
  ay: 0,
  az: 0,
  up: [1, 0, 0],
  ...part,
});

function runFrames(frames: MotionFrame[], layout = LANDSCAPE, from: FeelState = freshFeel()): [FeelState, Feel] {
  let state = from;
  let feel = state.feel;
  for (const f of frames) [state, feel] = feelStep(state, f, layout, 1);
  return [state, feel];
}

const many = (n: number, part: Partial<MotionFrame>, from = 0): MotionFrame[] =>
  Array.from({ length: n }, (_, i) => frame(from + i, part));

describe('feelStep (kit-pad 14)', () => {
  it('rests in the middle before any frame and on a level phone', () => {
    expect(freshFeel().feel).toEqual(AT_REST);
    const [, feel] = runFrames(many(30, {}));
    expect(feel).toEqual({ steer: 0, aimX: 0, aimY: 0, jolts: 0 });
  });

  it('steers right when the right side of a sideways phone goes lower', () => {
    // Top edge to the user's left: up is +x. Twenty degrees with the right side lower.
    const lean: Partial<MotionFrame> = { up: [Math.cos(rad(20)), Math.sin(rad(20)), 0] };
    const [, first] = runFrames(many(1, lean));
    expect(first.steer).toBeGreaterThan(0);
    expect(first.steer).toBeLessThan(0.5);
    const [, settled] = runFrames(many(60, lean));
    // 20 of the 40 degrees that mean full lock.
    expect(settled.steer).toBeCloseTo(0.5, 2);
    const [, left] = runFrames(many(60, { up: [Math.cos(rad(20)), -Math.sin(rad(20)), 0] }));
    expect(left.steer).toBeCloseTo(-0.5, 2);
  });

  it('never steers past full lock', () => {
    const [, feel] = runFrames(many(80, { up: [0, 1, 0] }));
    expect(feel.steer).toBeLessThanOrEqual(1);
    expect(feel.steer).toBeGreaterThan(0.99);
  });

  it('drifts the wisp with a change of aim and lets it settle back', () => {
    const still = many(5, { alpha: 100, beta: 40 });
    const [state] = runFrames(still, PORTRAIT);
    // Pointing further right is a smaller alpha; pointing higher is a larger beta.
    const [moved, feel] = runFrames(many(6, { alpha: 89, beta: 46 }, 5), PORTRAIT, state);
    expect(feel.aimX).toBeGreaterThan(0.2);
    expect(feel.aimY).toBeLessThan(-0.2);
    const [, later] = runFrames(many(600, { alpha: 89, beta: 46 }, 11), PORTRAIT, moved);
    expect(Math.abs(later.aimX)).toBeLessThan(0.05);
    expect(Math.abs(later.aimY)).toBeLessThan(0.05);
  });

  it('takes the short way round north', () => {
    const [state] = runFrames(many(3, { alpha: 2 }), PORTRAIT);
    const [, feel] = runFrames(many(4, { alpha: 356 }, 3), PORTRAIT, state);
    // Six degrees to the right, not 354 to the left.
    expect(feel.aimX).toBeGreaterThan(0);
    expect(feel.aimX).toBeLessThan(0.4);
  });

  it('counts a shake once, and again only after the cooldown', () => {
    const hard: Partial<MotionFrame> = { ax: 30 };
    let [state, feel] = runFrames([frame(0, hard)]);
    expect(feel.jolts).toBe(1);
    [state, feel] = runFrames([frame(1, hard), frame(2, hard)], LANDSCAPE, state);
    expect(feel.jolts).toBe(1);
    [state, feel] = runFrames([frame(40, hard)], LANDSCAPE, state);
    expect(feel.jolts).toBe(2);
    [, feel] = runFrames([frame(80, { ax: 5 })], LANDSCAPE, state);
    expect(feel.jolts).toBe(2);
  });

  it('keeps what it had when a frame cannot be read', () => {
    const [state, before] = runFrames(many(20, { up: [Math.cos(rad(20)), Math.sin(rad(20)), 0], alpha: 10 }));
    const [, after] = runFrames(
      [frame(20, { up: [Number.NaN, 0, 0], alpha: Number.NaN, beta: Number.POSITIVE_INFINITY, ax: Number.NaN })],
      LANDSCAPE,
      state,
    );
    expect(after).toEqual(before);
  });
});

describe('feelFromPointer (kit-pad 14.6)', () => {
  it('rests in the middle and leans gently toward the edges', () => {
    expect(feelFromPointer(0.5, 0.5, 0)).toEqual({ steer: 0, aimX: 0, aimY: 0, jolts: 0 });
    expect(feelFromPointer(1, 0, 3)).toEqual({ steer: 0.8, aimX: 0.8, aimY: -0.8, jolts: 3 });
    expect(feelFromPointer(-5, 9, 0).steer).toBe(-0.8);
    expect(feelFromPointer(Number.NaN, Number.NaN, Number.NaN)).toEqual({ steer: 0, aimX: 0, aimY: 0, jolts: 0 });
  });
});
