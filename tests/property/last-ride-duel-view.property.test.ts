// Properties T1 to T7 of .kiro/specs/last-ride-view/design.md ("Two players", #53 parts 2 and 3).
import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { createDuel, stepDuel } from '../../apps/last-ride/src/race';
import type { RaceInput, RaceState, Seat } from '../../apps/last-ride/src/race';
import { newRide, stepRide } from '../../apps/last-ride/src/view/logic';
import type { RideEvent, RideInput } from '../../apps/last-ride/src/view/ride';
import { duelTable, eventsOfRace, snapshotOfRace } from '../../apps/last-ride/src/view/duel/adapter';
import { RESULTS_HOLD, canStart, isReady, newFlow, reduceFlow } from '../../apps/last-ride/src/view/duel/flow';
import type { DuelFlow, FlowAction } from '../../apps/last-ride/src/view/duel/flow';
import { DUEL_TEXT_FLOOR, duelPlaques, layoutDuelHud } from '../../apps/last-ride/src/view/duel/hud';
import type { Box } from '../../apps/last-ride/src/view/hud';
import { NO_SEAT_KEYS, SEAT_CODES, applySeatKey, seatKeyFor } from '../../apps/last-ride/src/view/duel/keys';
import { DIVIDER_PX, splitHalves } from '../../apps/last-ride/src/view/duel/layout';
import { duelSounds } from '../../apps/last-ride/src/view/duel/sounds';

const RUNS = { numRuns: 200 };
const seedArb = fc.integer({ min: 0, max: 2 ** 32 - 1 });
const rideInputArb: fc.Arbitrary<RideInput> = fc.record({
  steer: fc.constantFrom(-1, -0.7, 0, 0.3, 0.7, 1),
  gas: fc.boolean(),
  brake: fc.constantFrom(false, false, false, true),
  boost: fc.constantFrom(false, false, false, true),
});
const raceInputArb: fc.Arbitrary<RaceInput> = rideInputArb.map((i) => ({ steer: i.steer, gas: i.gas, brake: i.brake, shake: i.boost }));

function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

describe('two players: the view', () => {
  // Property T1 (23.2, 26.2): the adapter's copy gives what view/logic.ts gives.
  it('Property T1: snapshotOfRace and eventsOfRace match newRide and stepRide', () => {
    fc.assert(
      fc.property(seedArb, fc.array(rideInputArb, { minLength: 1, maxLength: 400 }), (seed, inputs) => {
        let ride = newRide(seed);
        expect(snapshotOfRace(ride.raw as RaceState, 0)).toEqual(ride.snapshot);
        expect(eventsOfRace(ride.raw as RaceState)).toEqual(ride.events);
        for (const input of inputs) {
          ride = stepRide(ride, input, 1 / 20);
          expect(snapshotOfRace(ride.raw as RaceState, input.steer)).toEqual(ride.snapshot);
          expect(eventsOfRace(ride.raw as RaceState)).toEqual(ride.events);
        }
      }),
      { numRuns: 200 },
    );
  });

  // Property T2 (22.3): the two players' keys never mix.
  it('Property T2: each seat changes only with its own keys, and no code belongs to both', () => {
    const seat0 = new Set(['KeyA', 'KeyD', 'KeyW', 'KeyS', 'Space']);
    const seat1 = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter', 'NumpadEnter']);
    for (const code of SEAT_CODES) {
      const key = seatKeyFor(code);
      expect(key).not.toBeNull();
      expect(seat0.has(code) !== seat1.has(code)).toBe(true);
      expect(key?.seat).toBe(seat0.has(code) ? 0 : 1);
    }
    const codeArb = fc.constantFrom(...SEAT_CODES, 'KeyQ', 'ShiftLeft', 'KeyP', 'Digit1', 'Escape');
    fc.assert(
      fc.property(fc.array(fc.tuple(codeArb, fc.boolean()), { maxLength: 80 }), (presses) => {
        let keys = NO_SEAT_KEYS;
        for (const [code, down] of presses) {
          const next = applySeatKey(keys, code, down);
          if (!seat0.has(code)) expect(next[0]).toEqual(keys[0]);
          if (!seat1.has(code)) expect(next[1]).toEqual(keys[1]);
          keys = next;
        }
      }),
      RUNS,
    );
  });

  // Property T3 (23.1): the halves fill the width and never overlap.
  it('Property T3: the two halves and the divider fill the width exactly', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 8000 }), fc.integer({ min: 0, max: 5000 }), (w, h) => {
        const [a, b] = splitHalves(w, h);
        expect(a.x).toBe(0);
        expect(a.w).toBeGreaterThanOrEqual(0);
        expect(b.w).toBeGreaterThanOrEqual(0);
        expect(b.x).toBeGreaterThanOrEqual(a.x + a.w);
        expect(b.x + b.w).toBe(w);
        expect(b.x - (a.x + a.w)).toBe(Math.min(DIVIDER_PX, w));
        expect(a.h).toBe(h);
        expect(b.h).toBe(h);
        expect(Math.abs(a.w - b.w)).toBeLessThanOrEqual(1);
      }),
      RUNS,
    );
  });

  // Property T4 (23.3): the compact HUD fits a half with text of 18 px or more.
  it('Property T4: the compact HUD lies inside the half, plaques never overlap, text never under 18 px', () => {
    fc.assert(
      fc.property(fc.double({ min: 480, max: 1920, noNaN: true }), fc.double({ min: 540, max: 1440, noNaN: true }), (width, height) => {
        const l = layoutDuelHud({ width, height });
        const all = [...duelPlaques(l), l.wait];
        for (const b of all) {
          expect(b.x).toBeGreaterThanOrEqual(0);
          expect(b.y).toBeGreaterThanOrEqual(0);
          expect(b.x + b.w).toBeLessThanOrEqual(width + 1e-6);
          expect(b.y + b.h).toBeLessThanOrEqual(height + 1e-6);
        }
        for (let i = 0; i < all.length; i += 1) {
          for (let j = i + 1; j < all.length; j += 1) expect(overlaps(all[i] as Box, all[j] as Box)).toBe(false);
        }
        // The middle of the half, where the kart and the countdown are, is clear of the plaques.
        const centre: Box = { x: width / 3, y: height / 3, w: width / 3, h: height / 3 };
        for (const b of duelPlaques(l)) expect(overlaps(b, centre)).toBe(false);
        for (const px of [l.labelPx, l.valuePx, l.bigPx]) expect(px).toBeGreaterThanOrEqual(DUEL_TEXT_FLOOR);
        for (const c of l.candles) expect(c.x + c.w).toBeLessThanOrEqual(l.lap.x + l.lap.w + 1e-6);
        for (const p of l.pips) expect(p.x + p.w).toBeLessThanOrEqual(l.boost.x + l.boost.w + 1e-6);
      }),
      RUNS,
    );
  });

  // Property T5 (22.4, 22.5, 24.3, 24.4): ready and start.
  it('Property T5: the race starts only with both seats ready, and seats change only by their own actions', () => {
    const seatArb = fc.constantFrom<Seat>(0, 1);
    const actionArb: fc.Arbitrary<FlowAction> = fc.oneof(
      seatArb.map((seat) => ({ type: 'keys' as const, seat })),
      seatArb.map((seat) => ({ type: 'summon' as const, seat })),
      fc.tuple(seatArb, fc.constantFrom('connected' as const, 'reconnecting' as const, 'closed' as const, 'failed' as const)).map(([seat, status]) => ({ type: 'phone' as const, seat, status })),
      fc.constantFrom<FlowAction>({ type: 'start' }, { type: 'pause' }, { type: 'resume' }, { type: 'over' }, { type: 'again' }),
    );
    fc.assert(
      fc.property(fc.array(fc.tuple(actionArb, fc.double({ min: 0, max: 2, noNaN: true })), { maxLength: 60 }), (steps) => {
        let flow: DuelFlow = newFlow(0);
        let now = 0;
        for (const [action, wait] of steps) {
          now += wait;
          const next = reduceFlow(flow, action, now);
          if (flow.screen === 'pairing' && next.screen === 'racing') {
            expect(action.type).toBe('start');
            expect(isReady(flow.controllers[0]) && isReady(flow.controllers[1])).toBe(true);
          }
          if (action.type === 'start' && !canStart(flow)) expect(next.screen).toBe(flow.screen);
          if (next.screen === 'results' && flow.screen !== 'results') {
            expect(action.type).toBe('over');
            expect(['racing', 'paused']).toContain(flow.screen);
          }
          if (flow.screen === 'results' && action.type === 'again' && now - flow.shownAt < RESULTS_HOLD) expect(next).toBe(flow);
          for (const seat of [0, 1] as const) {
            const named = 'seat' in action && action.seat === seat;
            if (!named) expect(next.controllers[seat]).toBe(flow.controllers[seat]);
          }
          flow = next;
        }
      }),
      RUNS,
    );
  });

  // Property T6 (25.1): each sound once.
  it('Property T6: no event type twice, every type kept, countdown and go at most once', () => {
    const eventArb: fc.Arbitrary<RideEvent> = fc.constantFrom<RideEvent>(
      { type: 'hit' },
      { type: 'bump' },
      { type: 'go' },
      { type: 'countdown', count: 2 },
      { type: 'boost', tier: 2 },
      { type: 'lap', lap: 2 },
      { type: 'overtake' },
      { type: 'finish', place: 3, time: 60 },
    );
    fc.assert(
      fc.property(fc.array(eventArb, { maxLength: 8 }), fc.array(eventArb, { maxLength: 8 }), (a, b) => {
        const out = duelSounds(a, b);
        const types = out.map((e) => e.type);
        expect(new Set(types).size).toBe(types.length);
        expect(new Set(types)).toEqual(new Set([...a, ...b].map((e) => e.type)));
      }),
      RUNS,
    );
  });

  // Property T7 (24.1): one table of 8, each seat once.
  it('Property T7: duelTable has places 1 to 8 with each seat exactly once', () => {
    fc.assert(
      fc.property(seedArb, fc.array(fc.tuple(raceInputArb, raceInputArb), { maxLength: 300 }), (seed, inputs) => {
        let duel = createDuel(seed, { lapLength: 150, countdown: 0 });
        for (const [a, b] of inputs) duel = stepDuel(duel, [a, b], 1 / 20);
        const rows = duelTable(duel);
        expect(rows.length).toBe(8);
        expect(rows.map((r) => r.place)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
        expect(rows.filter((r) => r.seat === 0).length).toBe(1);
        expect(rows.filter((r) => r.seat === 1).length).toBe(1);
      }),
      RUNS,
    );
  });
});
