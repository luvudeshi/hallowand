// Example tests for the two-player race (#53). Spec: .kiro/specs/last-ride-race, requirement 16.
import { describe, expect, it } from 'vitest';
import { LANE_WIDTH } from '../../apps/last-ride/src/logic';
import {
  DUEL_RIVALS,
  ROSTER,
  SEAT_NAMES,
  autopilot,
  createDuel,
  createRace,
  duelStandings,
  seatView,
  standings,
  stepDuel,
} from '../../apps/last-ride/src/race';
import type { DuelInputs, DuelState, RaceInput } from '../../apps/last-ride/src/race';
import { createRivals, spareRacer } from '../../apps/last-ride/src/race/roster';

const IDLE: RaceInput = { steer: 0, gas: false, brake: false };
const GAS: RaceInput = { steer: 0, gas: true, brake: false };
const DT = 1 / 30;

function run(state: DuelState, inputs: DuelInputs, steps: number): DuelState {
  let s = state;
  for (let i = 0; i < steps; i += 1) s = stepDuel(s, inputs, DT);
  return s;
}

describe('createDuel', () => {
  it('puts two humans side by side at 0 m with six rivals ahead (16.2, 16.6, 16.7)', () => {
    const d = createDuel(42);
    expect(d.rivals).toHaveLength(DUEL_RIVALS);
    expect(d.racers).toBe(8);
    expect(d.phase).toBe('countdown');
    const [a, b] = d.seats;
    expect([a.game.distance, b.game.distance]).toEqual([0, 0]);
    expect([a.game.x, b.game.x]).toEqual([0, LANE_WIDTH]);
    expect([a.name, b.name]).toEqual([...SEAT_NAMES]);
    expect(a.game.obstacles).toEqual(b.game.obstacles);
    expect([a.position, b.position]).toEqual([7, 8]);
    expect(a.events).toEqual([{ type: 'countdown', count: 3 }]);
    expect(b.events).toEqual([{ type: 'countdown', count: 3 }]);
  });

  it('keeps the one-player grid and road for seat 0 (16.6)', () => {
    const one = createRace(7, { rivals: 6 });
    const d = createDuel(7);
    expect(d.rivals).toEqual(one.rivals);
    expect(d.seats[0].game).toEqual(one.game);
  });

  it('clamps rivals to six and cleans the rest like createRace (16.1)', () => {
    expect(createDuel(1, { rivals: 7 }).rivals).toHaveLength(6);
    expect(createDuel(1, { rivals: 2 }).rivals).toHaveLength(2);
    expect(createDuel(1, { rivals: Number.NaN }).rivals).toHaveLength(6);
    expect(createDuel(1, { laps: 99 }).laps).toBe(9);
  });

  it('gives the second human a roster racer no rival uses (16.7)', () => {
    for (let seed = 0; seed < 200; seed += 1) {
      for (let n = 0; n <= DUEL_RIVALS; n += 1) {
        const rivals = createRivals(seed, n);
        const spare = spareRacer(seed, n);
        expect(spare).toBeGreaterThanOrEqual(0);
        expect(spare).toBeLessThan(ROSTER.length);
        expect(rivals.map((r) => r.id)).not.toContain(spare);
      }
    }
    const d = createDuel(5);
    expect(d.guest.kind).toBe(ROSTER[d.guest.id]?.kind);
  });
});

describe('stepDuel', () => {
  it('drives each seat with its own input (16.3, 16.4)', () => {
    const d = run(createDuel(3, { countdown: 0 }), [GAS, IDLE], 60);
    expect(d.seats[0].game.distance).toBeGreaterThan(10);
    expect(d.seats[1].game.distance).toBe(0);
    const e = run(createDuel(3, { countdown: 0 }), [IDLE, GAS], 60);
    expect(e.seats[1].game.distance).toBeGreaterThan(10);
    expect(e.seats[0].game.distance).toBe(0);
  });

  it('gives each seat its own events (16.3)', () => {
    let d = createDuel(3, { countdown: 0 });
    d = stepDuel(d, [{ ...GAS, shake: true }, GAS], DT);
    expect(d.seats[0].events.some((e) => e.type === 'boost')).toBe(true);
    expect(d.seats[1].events.some((e) => e.type === 'boost')).toBe(false);
    expect(d.seats[0].boost.active).toBe(true);
    expect(d.seats[1].boost.active).toBe(false);
  });

  it('runs the countdown for both seats (16.3)', () => {
    let d = createDuel(3, { countdown: 1 });
    d = stepDuel(d, [GAS, GAS], 0.1);
    expect(d.phase).toBe('countdown');
    expect(d.seats[0].game.distance).toBe(0);
    d = run(d, [GAS, GAS], 30);
    expect(d.phase).toBe('racing');
    expect(d.seats.map((s) => s.phase)).toEqual(['racing', 'racing']);
  });

  it('cleans a missing or broken input to no input (16.4)', () => {
    const d = createDuel(3, { countdown: 0 });
    const broken = [null, { steer: Number.NaN, gas: 'yes' }] as unknown as DuelInputs;
    const a = stepDuel(d, broken, DT);
    const b = stepDuel(d, [IDLE, IDLE], DT);
    expect(a).toEqual(b);
    expect(stepDuel(d, undefined as unknown as DuelInputs, DT)).toEqual(b);
  });

  it('stops a seat at the line while the other races on, then ends (16.8)', () => {
    let d = createDuel(11, { laps: 1, lapLength: 200, countdown: 0 });
    for (let i = 0; i < 3000 && !d.seats[0].finished; i += 1) d = stepDuel(d, [autopilot(seatView(d, 0)), IDLE], DT);
    expect(d.seats[0].finished).toBe(true);
    expect(d.seats[0].events.some((e) => e.type === 'finish')).toBe(true);
    expect(d.phase).toBe('racing');
    const frozen = d.seats[0];
    const rivalsBefore = d.rivals.map((r) => r.z);
    d = run(d, [GAS, GAS], 30);
    expect(d.seats[0].game).toBe(frozen.game);
    expect(d.seats[0].finishTime).toBe(frozen.finishTime);
    expect(d.seats[0].finishPlace).toBe(frozen.finishPlace);
    expect(d.seats[0].events).toEqual([]);
    expect(d.seats[1].game.distance).toBeGreaterThan(0);
    expect(d.rivals.some((r, i) => r.z > (rivalsBefore[i] as number))).toBe(true);
    for (let i = 0; i < 3000 && d.phase !== 'over'; i += 1) d = stepDuel(d, [IDLE, autopilot(seatView(d, 1))], DT);
    expect(d.phase).toBe('over');
    expect(d.seats[1].finished).toBe(true);
    const end = stepDuel(d, [GAS, GAS], DT);
    expect(end.seats[1].game).toBe(d.seats[1].game);
    expect(end.time).toBe(d.time);
  });

  it('lets the humans drive through each other (16.5)', () => {
    let d = createDuel(9, { countdown: 0, rivals: 0 });
    // Seat 1 steers left across seat 0's lane, both on the gas.
    let closest = Infinity;
    for (let i = 0; i < 45; i += 1) {
      d = stepDuel(d, [GAS, { steer: -1, gas: true, brake: false }], DT);
      closest = Math.min(closest, Math.abs(d.seats[0].game.x - d.seats[1].game.x));
      expect(d.seats[0].game.distance).toBe(d.seats[1].game.distance);
    }
    expect(closest).toBeLessThan(0.5); // they overlapped
    expect(d.seats[0].events.some((e) => e.type === 'bump')).toBe(false);
    expect(d.seats[0].bump.slow).toBe(0);
    expect(d.seats[1].bump.slow).toBe(0);
  });
});

describe('seatView and duelStandings', () => {
  it('shows the other human as one more rival with its seat, the guest racer and its own name (16.9)', () => {
    const d = run(createDuel(21, { countdown: 0 }), [GAS, IDLE], 20);
    const v0 = seatView(d, 0);
    const v1 = seatView(d, 1);
    expect(v0.game).toBe(d.seats[0].game);
    expect(v1.game).toBe(d.seats[1].game);
    expect(v0.rivals).toHaveLength(7);
    expect(v0.racers).toBe(8);
    const g0 = v0.rivals.find((r) => r.seat !== undefined);
    const g1 = v1.rivals.find((r) => r.seat !== undefined);
    expect(g0).toMatchObject({ id: d.guest.id, kind: d.guest.kind, name: 'Player 2', seat: 1, z: 0, x: LANE_WIDTH });
    expect(g1).toMatchObject({ id: d.guest.id, kind: d.guest.kind, name: 'Player 1', seat: 0, z: d.seats[0].game.distance });
    expect(v0.rivals.map((r) => r.id)).toEqual([...v0.rivals.map((r) => r.id)].sort((a, b) => a - b));
    expect(v0.position).toBe(d.seats[0].position);
    expect(standings(v0).find((r) => r.racer === 'player')?.place).toBe(v0.position);
  });

  it('puts the lower seat ahead when the humans are level (16.11)', () => {
    const d = createDuel(4, { countdown: 0, rivals: 0 });
    expect([d.seats[0].position, d.seats[1].position]).toEqual([1, 2]);
    const e = run(d, [GAS, GAS], 10);
    expect(e.seats[0].game.distance).toBe(e.seats[1].game.distance);
    expect([e.seats[0].position, e.seats[1].position]).toEqual([1, 2]);
  });

  it('reports a pass between the humans to both seats (16.3)', () => {
    let d = run(createDuel(4, { countdown: 0, rivals: 0 }), [IDLE, IDLE], 1);
    d = stepDuel(d, [IDLE, GAS], DT);
    expect(d.seats[1].events).toContainEqual({ type: 'overtake', rival: d.guest.id, position: 1 });
    expect(d.seats[0].events).toContainEqual({ type: 'overtaken', rival: d.guest.id, position: 2 });
  });

  it('lists every kart once in one table, humans marked (16.10)', () => {
    const d = run(createDuel(8, { countdown: 0 }), [GAS, GAS], 90);
    const table = duelStandings(d);
    expect(table.map((r) => r.place)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    const humans = table.filter((r) => r.seat !== null);
    expect(humans.map((r) => [r.seat, r.racer, r.name]).sort()).toEqual([
      [0, 'player', 'Player 1'],
      [1, 'player', 'Player 2'],
    ]);
  });
});
