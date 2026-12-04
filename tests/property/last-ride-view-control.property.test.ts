import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { ENGINE_MAX_HZ, ENGINE_MIN_HZ, chimeHz, engineHz, engineLevel } from '../../apps/last-ride/src/audio/tones';
import { SHAKE_MAX, boostGlow, ease, parallax, shakeOffset, skyTraffic, sparkTint } from '../../apps/last-ride/src/view/effects';
import { NO_KEYS, NO_PAD, applyKey, commandFor, easeSteer, mergeInput, reducePad } from '../../apps/last-ride/src/view/input';
import type { Keys, PadInput, PadSignal } from '../../apps/last-ride/src/view/input';
import { MAX_STEPS, STEP, advance } from '../../apps/last-ride/src/view/loop';
import { TOKENS, alpha, mix, rgbOf } from '../../apps/last-ride/src/view/palette';
import { readoutPatch } from '../../apps/last-ride/src/view/readouts';
import type { Readouts } from '../../apps/last-ride/src/view/readouts';
import { parseRecords, serialiseRecords, withFinish, withScore } from '../../apps/last-ride/src/view/records';
import type { Records } from '../../apps/last-ride/src/view/records';
import { END_HOLD, SCREENS, reduceScreen, startsNewRace } from '../../apps/last-ride/src/view/screens';
import type { Screen, ScreenAction } from '../../apps/last-ride/src/view/screens';
import { MAX_PIXEL_RATIO, PIXEL_BUDGET, canvasSize } from '../../apps/last-ride/src/view/viewport';

const RUNS = { numRuns: 300 };
const EPS = 1e-9;

const hostileArb = fc.oneof(
  fc.double(),
  fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -1, 0, 1, 1e12),
);
const keysArb: fc.Arbitrary<Keys> = fc.record({ left: fc.boolean(), right: fc.boolean(), gas: fc.boolean(), brake: fc.boolean() });
const padArb: fc.Arbitrary<PadInput> = fc.record({ steer: hostileArb, gas: fc.boolean(), brake: fc.boolean() });

const DRIVE_CODES = ['ArrowLeft', 'KeyA', 'ArrowRight', 'KeyD', 'ArrowUp', 'KeyW', 'ArrowDown', 'KeyS'] as const;
const OTHER_CODES = ['Space', 'ShiftLeft', 'KeyP', 'Escape', 'Enter', 'KeyM', 'KeyQ', 'F5', 'toString', '__proto__', ''] as const;

describe('Last Ride view: input', () => {
  // Property 11 (last-ride-view 5.3, 6.9): input range
  it('Property 11: merged input is always in range, and neutral when nothing is held', () => {
    fc.assert(
      fc.property(hostileArb, keysArb, fc.option(padArb, { nil: null }), fc.boolean(), (keySteer, keys, pad, boost) => {
        const input = mergeInput(keySteer, keys, pad, boost);
        expect(Number.isFinite(input.steer)).toBe(true);
        expect(input.steer).toBeGreaterThanOrEqual(-1);
        expect(input.steer).toBeLessThanOrEqual(1);
        expect(typeof input.gas).toBe('boolean');
        expect(typeof input.brake).toBe('boolean');
        expect(input.gas).toBe(keys.gas || pad?.gas === true);
        expect(input.brake).toBe(keys.brake || pad?.brake === true);
        expect(input.boost).toBe(boost);
      }),
      RUNS,
    );
    expect(mergeInput(0, NO_KEYS, null, false)).toEqual({ steer: 0, gas: false, brake: false, boost: false });
    expect(mergeInput(0, NO_KEYS, NO_PAD, false)).toEqual({ steer: 0, gas: false, brake: false, boost: false });
  });

  it('Property 11: eased keyboard steering stays in range and heads for its target', () => {
    fc.assert(
      fc.property(hostileArb, keysArb, hostileArb, (current, keys, dt) => {
        const next = easeSteer(current, keys, dt);
        expect(Number.isFinite(next)).toBe(true);
        expect(next).toBeGreaterThanOrEqual(-1);
        expect(next).toBeLessThanOrEqual(1);
        const target = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
        const from = Number.isFinite(current) ? Math.max(-1, Math.min(1, current)) : 0;
        expect(Math.abs(target - next)).toBeLessThanOrEqual(Math.abs(target - from) + EPS);
      }),
      RUNS,
    );
  });

  // Property 12 (last-ride-view 5.1, 5.2): key bookkeeping
  it('Property 12: a drive key is held exactly when its last event was a press', () => {
    const eventArb = fc.record({ code: fc.constantFrom(...DRIVE_CODES, ...OTHER_CODES), down: fc.boolean() });
    fc.assert(
      fc.property(fc.array(eventArb, { maxLength: 60 }), (events) => {
        let keys = NO_KEYS;
        const last: Record<string, boolean> = {};
        for (const event of events) {
          const before = keys;
          keys = applyKey(keys, event.code, event.down);
          const command = commandFor(event.code);
          if (command === 'left' || command === 'right' || command === 'gas' || command === 'brake') last[command] = event.down;
          else expect(keys).toBe(before); // not a drive key: nothing changes
        }
        expect(keys).toEqual({
          left: last['left'] ?? false,
          right: last['right'] ?? false,
          gas: last['gas'] ?? false,
          brake: last['brake'] ?? false,
        });
      }),
      RUNS,
    );
  });

  // Property 13 (last-ride-view 6.7): a dropped pad lets go
  it('Property 13: after the pad drops, it holds nothing', () => {
    const signalArb: fc.Arbitrary<PadSignal> = fc.oneof(
      fc.record({ type: fc.constant('tilt' as const), steer: hostileArb }),
      fc.record({
        type: fc.constant('zone' as const),
        id: fc.constantFrom('gas', 'brake', 'other'),
        phase: fc.constantFrom('down' as const, 'up' as const, 'tap' as const),
      }),
      fc.record({ type: fc.constant('status' as const), status: fc.constantFrom('connected', 'reconnecting', 'closed') }),
    );
    fc.assert(
      fc.property(fc.array(signalArb, { maxLength: 40 }), fc.constantFrom('reconnecting', 'closed'), (signals, drop) => {
        let pad = NO_PAD;
        for (const signal of signals) {
          pad = reducePad(pad, signal);
          expect(Number.isFinite(pad.steer)).toBe(true);
          expect(Math.abs(pad.steer)).toBeLessThanOrEqual(1);
        }
        pad = reducePad(pad, { type: 'status', status: drop });
        expect(pad).toEqual({ steer: 0, gas: false, brake: false });
      }),
      RUNS,
    );
  });
});

describe('Last Ride view: loop and canvas', () => {
  // Property 14 (last-ride-view 8.1, 8.2): fixed step
  it('Property 14: a frame owes 0 to MAX_STEPS steps and never more time than it took', () => {
    const frameArb = fc.oneof(fc.double({ min: 0, max: 0.05, noNaN: true }), fc.double({ min: 0, max: 3, noNaN: true }), hostileArb);
    fc.assert(
      fc.property(fc.array(frameArb, { minLength: 1, maxLength: 200 }), (frames) => {
        let carry = 0;
        let simulated = 0;
        let real = 0;
        for (const frame of frames) {
          const step = advance(carry, frame);
          expect(Number.isInteger(step.steps)).toBe(true);
          expect(step.steps).toBeGreaterThanOrEqual(0);
          expect(step.steps).toBeLessThanOrEqual(MAX_STEPS);
          expect(step.carry).toBeGreaterThanOrEqual(0);
          expect(step.carry).toBeLessThan(STEP);
          expect(step.blend).toBeGreaterThanOrEqual(0);
          expect(step.blend).toBeLessThan(1);
          simulated += step.steps * STEP;
          if (Number.isFinite(frame) && frame > 0) real += frame;
          carry = step.carry;
          expect(simulated + carry).toBeLessThanOrEqual(real + 1e-6);
        }
      }),
      RUNS,
    );
  });

  it('Property 14: steady 60 Hz frames give one step each', () => {
    let carry = 0;
    let steps = 0;
    for (let i = 0; i < 600; i += 1) {
      const step = advance(carry, STEP);
      carry = step.carry;
      steps += step.steps;
    }
    expect(Math.abs(steps - 600)).toBeLessThanOrEqual(1);
  });

  // Property 15 (last-ride-view 9.2): canvas size
  it('Property 15: the backing store is whole, at least 1 by 1, and inside the pixel budget', () => {
    fc.assert(
      fc.property(hostileArb, hostileArb, hostileArb, (w, h, ratio) => {
        const size = canvasSize(w, h, ratio);
        expect(Number.isInteger(size.width)).toBe(true);
        expect(Number.isInteger(size.height)).toBe(true);
        expect(size.width).toBeGreaterThanOrEqual(1);
        expect(size.height).toBeGreaterThanOrEqual(1);
        expect(size.ratio).toBeGreaterThan(0);
        expect(size.ratio).toBeLessThanOrEqual(MAX_PIXEL_RATIO);
        // The 1 px floor may add a row or column to a sliver of a canvas; nothing else may pass the budget.
        if (size.width > 1 && size.height > 1) expect(size.width * size.height).toBeLessThanOrEqual(PIXEL_BUDGET);
      }),
      RUNS,
    );
    expect(canvasSize(1280, 720, 1)).toEqual({ width: 1280, height: 720, ratio: 1 });
    expect(canvasSize(1280, 720, 2)).toEqual({ width: 2560, height: 1440, ratio: 2 });
    expect(canvasSize(1280, 720, 3).ratio).toBe(2);
  });
});

describe('Last Ride view: records and screens', () => {
  // Property 16 (last-ride-view 4.7, 4.8): records
  it('Property 16: reading records never throws and always gives usable numbers', () => {
    fc.assert(
      fc.property(fc.oneof(fc.string(), fc.json(), fc.constant(null)), (raw) => {
        const records = parseRecords(raw);
        expect(records.bestTime === null || (Number.isFinite(records.bestTime) && records.bestTime > 0)).toBe(true);
        expect(Number.isInteger(records.bestScore)).toBe(true);
        expect(records.bestScore).toBeGreaterThanOrEqual(0);
      }),
      RUNS,
    );
  });

  it('Property 16: the best time never goes up and the best score never goes down', () => {
    const resultArb = fc.record({ finish: fc.boolean(), value: hostileArb });
    fc.assert(
      fc.property(fc.array(resultArb, { maxLength: 40 }), (results) => {
        let records: Records = parseRecords(null);
        for (const result of results) {
          const next = result.finish ? withFinish(records, result.value) : withScore(records, result.value);
          if (records.bestTime !== null) {
            expect(next.bestTime).not.toBeNull();
            expect(next.bestTime ?? 0).toBeLessThanOrEqual(records.bestTime);
          }
          expect(next.bestScore).toBeGreaterThanOrEqual(records.bestScore);
          // What is stored reads back the same.
          expect(parseRecords(serialiseRecords(next))).toEqual(next);
          records = next;
        }
      }),
      RUNS,
    );
  });

  // Property 17 (last-ride-view 4.2, 4.3, 4.9): screens
  it('Property 17: the screen only changes in the ways the rules allow', () => {
    const actionArb = fc.constantFrom<ScreenAction>('start', 'restart', 'pause', 'resume', 'toggle-pause', 'blur', 'finish', 'gameover');
    const stepArb = fc.record({ action: actionArb, since: fc.double({ min: 0, max: 3, noNaN: true }) });
    fc.assert(
      fc.property(fc.array(stepArb, { maxLength: 60 }), (steps) => {
        let screen: Screen = 'title';
        for (const { action, since } of steps) {
          const next = reduceScreen(screen, action, since);
          expect(SCREENS).toContain(next);
          if (next !== screen) {
            if (next === 'racing') expect(['start', 'restart', 'resume', 'toggle-pause']).toContain(action);
            if (next === 'paused') expect(screen).toBe('racing');
            if (next === 'finished') expect(action).toBe('finish');
            if (next === 'over') expect(action).toBe('gameover');
            if (next === 'finished' || next === 'over') expect(['racing', 'paused']).toContain(screen);
            expect(next).not.toBe('title'); // nothing leads back to the title
          }
          if ((screen === 'finished' || screen === 'over') && action === 'start' && since < END_HOLD) expect(next).toBe(screen);
          // Ride again works on every screen but the title, and always makes a new race.
          if (action === 'restart') {
            expect(next).toBe(screen === 'title' ? 'title' : 'racing');
            expect(startsNewRace(screen, next, action)).toBe(screen !== 'title');
          }
          screen = next;
        }
      }),
      RUNS,
    );
  });
});

describe('Last Ride view: effects, tones and colours', () => {
  // Property 18 (last-ride-view 1.5, 10.1, 10.3): calm effects
  it('Property 18: reduced motion means no shake, no parallax and a still sky', () => {
    fc.assert(
      fc.property(hostileArb, hostileArb, hostileArb, fc.double({ min: 1, max: 5000, noNaN: true }), (time, strength, rate, tile) => {
        expect(shakeOffset(time, strength, true)).toEqual({ x: 0, y: 0 });
        expect(parallax(time, rate, tile, true)).toBe(0);
        const still = skyTraffic(time, true);
        expect(still).toEqual(skyTraffic(0, true));
        expect(still.witch).toBeNull();
      }),
      RUNS,
    );
  });

  it('Property 18: with motion, the shake is small, the parallax wraps and the bats stay near the moon', () => {
    fc.assert(
      fc.property(hostileArb, hostileArb, hostileArb, fc.double({ min: 1, max: 5000, noNaN: true }), (time, strength, rate, tile) => {
        const shake = shakeOffset(time, strength, false);
        expect(Math.abs(shake.x)).toBeLessThanOrEqual(SHAKE_MAX);
        expect(Math.abs(shake.y)).toBeLessThanOrEqual(SHAKE_MAX);
        expect(Math.hypot(shake.x, shake.y)).toBeLessThan(10);
        const offset = parallax(time, rate, tile, false);
        expect(offset).toBeGreaterThanOrEqual(0);
        expect(offset).toBeLessThan(tile);
        const sky = skyTraffic(time, false);
        for (const bat of sky.bats) {
          for (const v of [bat.u, bat.v]) {
            expect(v).toBeGreaterThanOrEqual(0);
            expect(v).toBeLessThanOrEqual(1);
          }
          expect(Math.abs(bat.flap)).toBeLessThanOrEqual(1);
        }
        if (sky.witch) {
          expect(sky.witch.u).toBeGreaterThanOrEqual(0);
          expect(sky.witch.u).toBeLessThanOrEqual(1);
        }
      }),
      RUNS,
    );
    expect(shakeOffset(1, 0, false)).toEqual({ x: 0, y: 0 });
    expect([sparkTint(1), sparkTint(2), sparkTint(3)]).toEqual(['bone', 'ember', 'spectral']);
  });

  it('Property 18: easing never overshoots and the boost glow stays in 0..1', () => {
    fc.assert(
      fc.property(
        fc.double({ min: -100, max: 100, noNaN: true }),
        fc.double({ min: -100, max: 100, noNaN: true }),
        hostileArb,
        hostileArb,
        fc.boolean(),
        (from, to, rate, dt, boosting) => {
          const next = ease(from, to, rate, dt);
          expect(next).toBeGreaterThanOrEqual(Math.min(from, to) - EPS);
          expect(next).toBeLessThanOrEqual(Math.max(from, to) + EPS);
          const glow = boostGlow(from, boosting, dt);
          expect(glow).toBeGreaterThanOrEqual(0);
          expect(glow).toBeLessThanOrEqual(1);
        },
      ),
      RUNS,
    );
  });

  // Property 19 (last-ride-view 7.2): engine tone
  it('Property 19: the engine pitch stays in range and never falls as speed rises', () => {
    fc.assert(
      fc.property(hostileArb, hostileArb, hostileArb, fc.boolean(), (a, b, top, gas) => {
        for (const speed of [a, b]) {
          const hz = engineHz(speed, top);
          expect(hz).toBeGreaterThanOrEqual(ENGINE_MIN_HZ);
          expect(hz).toBeLessThanOrEqual(ENGINE_MAX_HZ);
          const level = engineLevel(speed, top, gas);
          expect(level).toBeGreaterThanOrEqual(0);
          expect(level).toBeLessThanOrEqual(1);
          expect(chimeHz(speed)).toBeGreaterThan(400);
        }
        if (Number.isFinite(a) && Number.isFinite(b)) {
          expect(engineHz(Math.max(a, b), top)).toBeGreaterThanOrEqual(engineHz(Math.min(a, b), top));
        }
      }),
      RUNS,
    );
  });

  // Property 20 (last-ride-view 11.1): colour maths
  it('Property 20: mixes of tokens are valid colours and end on the tokens themselves', () => {
    const tokenArb = fc.constantFrom(...Object.values(TOKENS));
    fc.assert(
      fc.property(tokenArb, tokenArb, hostileArb, (a, b, t) => {
        const mixed = mix(a, b, t);
        expect(mixed).toMatch(/^#[0-9a-f]{6}$/);
        expect(mix(a, b, 0)).toBe(a);
        expect(mix(a, b, 1)).toBe(b);
        const [ar, ag, ab] = rgbOf(a);
        const [br, bg, bb] = rgbOf(b);
        const [r, g, bl] = rgbOf(mixed);
        expect(r).toBeGreaterThanOrEqual(Math.min(ar, br));
        expect(r).toBeLessThanOrEqual(Math.max(ar, br));
        expect(g).toBeGreaterThanOrEqual(Math.min(ag, bg));
        expect(g).toBeLessThanOrEqual(Math.max(ag, bg));
        expect(bl).toBeGreaterThanOrEqual(Math.min(ab, bb));
        expect(bl).toBeLessThanOrEqual(Math.max(ab, bb));
        const match = /^rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/.exec(alpha(a, t));
        expect(match).not.toBeNull();
        const opacity = Number(match?.[4]);
        expect(opacity).toBeGreaterThanOrEqual(0);
        expect(opacity).toBeLessThanOrEqual(1);
      }),
      RUNS,
    );
  });
});

describe('Last Ride view: phone read-outs', () => {
  // Property 21 (last-ride-view 6.5): pad read-outs
  it('Property 21: a patch holds exactly what changed, or is null', () => {
    const readoutsArb: fc.Arbitrary<Readouts> = fc.record({
      place: fc.constantFrom('1st of 8', '2nd of 8', '8th of 8'),
      lap: fc.constantFrom('Lap 1 / 3', 'Lap 2 / 3'),
      speed: fc.constantFrom('0 km/h', '88 km/h', '142 km/h'),
      boost: fc.constantFrom(0, 0.5, 1),
      status: fc.constantFrom('Tilt to steer.', 'Ready.'),
    });
    fc.assert(
      fc.property(readoutsArb, readoutsArb, (prev, next) => {
        const patch = readoutPatch(prev, next);
        const changed = (Object.keys(next) as Array<keyof Readouts>).filter((id) => prev[id] !== next[id]);
        if (changed.length === 0) {
          expect(patch).toBeNull();
        } else {
          expect(Object.keys(patch ?? {}).sort()).toEqual([...changed].sort());
          for (const id of changed) expect(patch?.[id]).toBe(next[id]);
        }
        expect(readoutPatch(next, next)).toBeNull();
        expect(readoutPatch(null, next)).toEqual(next);
      }),
      RUNS,
    );
  });
});
