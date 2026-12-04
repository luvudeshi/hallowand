// Smoke tests for the canvas side of Last Ride (last-ride-view 1.x, 2.x, 3.x, 8.5, 9.1, 10.1).
// There is no browser here. The renderer is given a stand-in canvas that checks every
// call the way a real canvas would complain: numbers must be finite, radii must not be
// negative, gradient stops must be 0..1 with a colour a browser can read, and no bitmap
// may be empty. A frame that passes here cannot throw for those reasons in a browser.

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { blendRide } from '../../apps/last-ride/src/view/blend';
import type { Ctx } from '../../apps/last-ride/src/view/art-kit';
import { drawCountdown, drawHud } from '../../apps/last-ride/src/view/draw-hud';
import { layoutHud } from '../../apps/last-ride/src/view/hud';
import { hudLive } from '../../apps/last-ride/src/view/hud-live';
import { commandFor } from '../../apps/last-ride/src/view/input';
import { LAP_LENGTH, newRide, standingsOf, stepRide } from '../../apps/last-ride/src/view/logic';
import type { Ride } from '../../apps/last-ride/src/view/logic';
import { STEP } from '../../apps/last-ride/src/view/loop';
import { makeRenderer } from '../../apps/last-ride/src/view/renderer';
import type { Frame } from '../../apps/last-ride/src/view/renderer';
import type { RideInput } from '../../apps/last-ride/src/view/ride';
import { SCREENS } from '../../apps/last-ride/src/view/screens';

const COLOUR = /^#[0-9a-f]{6}$|^rgba\(\d{1,3}, \d{1,3}, \d{1,3}, (0|1|0?\.\d+)\)$/i;

interface FakeCanvas {
  width: number;
  height: number;
  calls: number;
  getContext(kind: string): unknown;
}

let problems: string[] = [];

function complain(message: string): void {
  if (problems.length < 20) problems.push(message);
}

function checkNumbers(name: string, args: readonly unknown[]): void {
  args.forEach((arg, i) => {
    if (typeof arg === 'number' && !Number.isFinite(arg)) complain(`${name}: argument ${i} is ${arg}`);
  });
}

function nonNegative(name: string, args: readonly unknown[], indexes: readonly number[]): void {
  for (const i of indexes) {
    const value = args[i];
    if (typeof value === 'number' && value < 0) complain(`${name}: radius at ${i} is ${value}`);
  }
}

function fakeGradient(): { addColorStop(offset: number, colour: string): void } {
  return {
    addColorStop(offset, colour) {
      if (!(offset >= 0 && offset <= 1)) complain(`addColorStop: offset ${offset}`);
      if (!COLOUR.test(colour)) complain(`addColorStop: colour ${colour}`);
    },
  };
}

function fakeCanvas(): FakeCanvas {
  const canvas: FakeCanvas = {
    width: 300,
    height: 150,
    calls: 0,
    getContext() {
      const state: Record<string, unknown> = {};
      return new Proxy(state, {
        get(target, key) {
          if (typeof key !== 'string') return undefined;
          if (key in target) return target[key];
          return (...args: unknown[]): unknown => {
            canvas.calls += 1;
            checkNumbers(key, args);
            if (key === 'arc') nonNegative(key, args, [2]);
            if (key === 'ellipse') nonNegative(key, args, [2, 3]);
            if (key === 'roundRect') nonNegative(key, args, [4]);
            if (key === 'createRadialGradient') nonNegative(key, args, [2, 5]);
            if (key === 'createLinearGradient' || key === 'createRadialGradient') return fakeGradient();
            if (key === 'drawImage') {
              const image = args[0] as FakeCanvas;
              if (!(image.width > 0 && image.height > 0)) complain('drawImage: empty bitmap');
            }
            return undefined;
          };
        },
        set(target, key, value) {
          if (typeof key !== 'string') return true;
          if ((key === 'fillStyle' || key === 'strokeStyle') && typeof value === 'string' && !COLOUR.test(value)) {
            complain(`${key}: colour ${value}`);
          }
          if ((key === 'globalAlpha' || key === 'lineWidth') && !Number.isFinite(value)) complain(`${key}: ${String(value)}`);
          target[key] = value;
          return true;
        },
      });
    },
  };
  return canvas;
}

const GAS: RideInput = { steer: 0, gas: true, brake: false, boost: false };

function drive(ride: Ride, input: RideInput, seconds: number): Ride {
  let now = ride;
  for (let i = 0; i < Math.round(seconds / STEP); i += 1) now = stepRide(now, input, STEP);
  return now;
}

function frameOf(ride: Ride, over: Partial<Frame> = {}): Frame {
  return {
    snapshot: ride.snapshot,
    screen: 'racing',
    time: 12.34,
    scroll: 345.6,
    lean: 0.4,
    slide: 0,
    hit: 0,
    boost: 0,
    brake: false,
    goAge: -1,
    reduced: false,
    ...over,
  };
}

describe('Last Ride view: drawing a frame', () => {
  beforeAll(() => {
    vi.stubGlobal('document', { createElement: () => fakeCanvas() });
  });

  afterAll(() => {
    vi.unstubAllGlobals();
  });

  it('draws every screen at three sizes without a call a canvas would refuse', () => {
    problems = [];
    const grid = newRide(11);
    const racing = drive(grid, GAS, 9);
    const drifting = drive(racing, { steer: 1, gas: true, brake: false, boost: false }, 1.5);
    const boosting = drive(drifting, { ...GAS, boost: true }, 0.2);
    for (const [width, height, ratio] of [
      [1280, 720, 1],
      [480, 270, 1],
      [1920, 1080, 2],
    ] as const) {
      const canvas = fakeCanvas();
      const renderer = makeRenderer(canvas as unknown as HTMLCanvasElement);
      renderer.resize(width, height, ratio);
      expect(canvas.width).toBeGreaterThanOrEqual(width);
      for (const reduced of [false, true]) {
        for (const screen of SCREENS) renderer.draw(frameOf(grid, { screen, reduced }));
        renderer.draw(frameOf(drive(grid, GAS, 1.4), { reduced })); // the countdown
        renderer.draw(frameOf(racing, { reduced, goAge: 0.3, hit: 0.7, brake: true }));
        renderer.draw(frameOf(drifting, { reduced, slide: 1, lean: 1 }));
        renderer.draw(frameOf(boosting, { reduced, slide: -1, boost: 1 }));
      }
      expect(canvas.calls).toBeGreaterThan(1000);
    }
    expect(problems).toEqual([]);
  });

  // Round 2 (last-ride-view 16.x, 17.7, 18.x): the HUD on its own, the way a 3D world calls it.
  it('draws the round 2 HUD and countdown in every state at three sizes', () => {
    problems = [];
    const grid = newRide(13);
    const racing = drive(grid, GAS, 8).snapshot;
    const states = [
      grid.snapshot,
      racing,
      { ...racing, time: racing.time + 0.1, position: Math.max(1, racing.position - 1) }, // a place gained: the badge pops
      { ...racing, time: racing.time + 0.3, position: 1, boostTier: 3 as const, boostCharge: 1 }, // leading, boost full
      { ...racing, time: racing.time + 0.5, boosting: true, boostTier: 2 as const, boostCharge: 0.5, speed: 62 },
      { ...racing, time: racing.time + 0.7, lives: 0, speed: Number.NaN, boostCharge: Number.NaN, lapLength: 0 },
    ];
    for (const [width, height] of [
      [1024, 576],
      [1280, 720],
      [1920, 1080],
    ] as const) {
      const canvas = fakeCanvas();
      const c = canvas.getContext('2d') as Ctx;
      const view = { width, height };
      const layout = layoutHud(view, 3);
      for (const reduced of [false, true]) {
        for (const phone of [false, true]) {
          for (const snapshot of states) {
            drawHud(c, view, layout, snapshot, reduced ? 0 : 3.3, { reduced, phone });
            drawHud(c, view, layout, snapshot, reduced ? 0 : 3.3); // the old call still works
          }
        }
        for (const countdown of [3, 2.6, 2, 1.01, 0.4]) drawCountdown(c, view, { ...grid.snapshot, countdown }, -1, reduced);
        for (const goAge of [0, 0.3, 0.89, 0.9, 5]) drawCountdown(c, view, racing, goAge, reduced);
      }
      expect(canvas.calls).toBeGreaterThan(500);
    }
    // On an end screen the HUD steps back and draws only the cobwebs.
    const canvas = fakeCanvas();
    const c = canvas.getContext('2d') as Ctx;
    const view = { width: 1280, height: 720 };
    const before = hudLive.screen;
    hudLive.screen = 'racing';
    drawHud(c, view, layoutHud(view), racing, 1);
    const whole = canvas.calls;
    hudLive.screen = 'finished';
    drawHud(c, view, layoutHud(view), racing, 1);
    hudLive.screen = before;
    expect(canvas.calls - whole).toBeLessThan(whole / 2);
    expect(problems).toEqual([]);
  });

  it('draws a whole race, frame by frame, from the grid to the results', () => {
    problems = [];
    const canvas = fakeCanvas();
    const renderer = makeRenderer(canvas as unknown as HTMLCanvasElement);
    renderer.resize(1280, 720, 1);
    let ride = newRide(5);
    let frames = 0;
    // Weave a little so drifts, boosts, bumps and hits all get drawn.
    for (let i = 0; i < 60 * 240 && !ride.snapshot.finished && !ride.snapshot.gameOver; i += 1) {
      const steer = Math.sin(i / 90) > 0.3 ? 1 : Math.sin(i / 90) < -0.3 ? -1 : 0;
      const before = ride.snapshot;
      ride = stepRide(ride, { steer, gas: true, brake: false, boost: i % 240 === 0 }, STEP);
      if (i % 6 === 0) {
        renderer.draw(frameOf(ride, { snapshot: blendRide(before, ride.snapshot, 0.5), time: i * STEP, scroll: i * 0.7, slide: steer }));
        frames += 1;
      }
    }
    expect(frames).toBeGreaterThan(300);
    expect(ride.snapshot.finished || ride.snapshot.gameOver).toBe(true);
    renderer.draw(frameOf(ride, { screen: ride.snapshot.finished ? 'finished' : 'over' }));
    expect(problems).toEqual([]);
  });
});

describe('Last Ride view: race wiring', () => {
  it('blends positions between two steps and nothing else', () => {
    const a = drive(newRide(21), GAS, 6);
    const b = stepRide(a, GAS, STEP);
    const mid = blendRide(a.snapshot, b.snapshot, 0.5);
    expect(mid.distance).toBeCloseTo((a.snapshot.distance + b.snapshot.distance) / 2, 9);
    expect(mid.rivals).toHaveLength(7);
    mid.rivals.forEach((rival, i) => {
      const from = a.snapshot.rivals[i]?.z ?? 0;
      const to = b.snapshot.rivals[i]?.z ?? 0;
      expect(rival.z).toBeGreaterThanOrEqual(Math.min(from, to) - 1e-9);
      expect(rival.z).toBeLessThanOrEqual(Math.max(from, to) + 1e-9);
    });
    expect(mid.time).toBe(b.snapshot.time);
    expect(blendRide(a.snapshot, b.snapshot, 1)).toBe(b.snapshot);
    expect(blendRide(a.snapshot, b.snapshot, Number.NaN)).toBe(b.snapshot);
    // A new race is never blended with the old one.
    expect(blendRide(b.snapshot, newRide(21).snapshot, 0.5).distance).toBe(0);
  });

  it('gives a results table of eight with the player in it once', () => {
    const ride = drive(newRide(8), GAS, 5);
    const table = standingsOf(ride);
    expect(table.map((row) => row.place)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(table.filter((row) => row.player)).toHaveLength(1);
    expect(new Set(table.map((row) => row.name)).size).toBe(8);
    expect(ride.snapshot.lapLength).toBe(LAP_LENGTH);
    expect(ride.snapshot.rivals.every((rival) => rival.name.length > 0)).toBe(true);
  });

  it('has a key for ride again', () => {
    expect(commandFor('KeyR')).toBe('restart');
  });
});
