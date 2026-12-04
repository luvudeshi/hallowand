import { describe, expect, it } from 'vitest';
import { createGame } from '../../apps/last-ride/src/logic';
import {
  BUMP_NUDGE,
  BUMP_PACE,
  BUMP_PUSH_SECONDS,
  BUMP_SECONDS,
  GRID_FIRST,
  GRID_GAP,
  SPIN_SECONDS,
  START_CHARGE,
  autopilot,
  createRace,
  standings,
  stepRace,
} from '../../apps/last-ride/src/race';
import type { RaceEvent, RaceInput, RaceState } from '../../apps/last-ride/src/race';

const IDLE: RaceInput = { steer: 0, gas: false, brake: false };
const GAS: RaceInput = { steer: 0, gas: true, brake: false };
const DT = 1 / 60;

const ended = (s: RaceState): boolean => s.phase === 'finished' || s.phase === 'dnf';

/** Step until `done` says so (or `max` steps). Returns the last state and every event seen. */
function drive(
  start: RaceState,
  input: (s: RaceState) => RaceInput,
  done: (s: RaceState) => boolean,
  max = 60 * 600,
): { state: RaceState; events: RaceEvent[] } {
  let state = start;
  const events: RaceEvent[] = [...start.events];
  for (let i = 0; i < max && !done(state); i += 1) {
    state = stepRace(state, input(state), DT);
    events.push(...state.events);
  }
  return { state, events };
}

describe('createRace', () => {
  // Req 1.1
  it('wraps a fresh game and waits on the grid', () => {
    const s = createRace(7);
    // The game is the fresh one, with some of its hazards taken off the road (Req 15.1).
    const fresh = createGame(7, { curveScale: 1 });
    expect({ ...s.game, obstacles: [] }).toEqual({ ...fresh, obstacles: [] });
    for (const o of s.game.obstacles) expect(fresh.obstacles).toContainEqual(o);
    const lanterns = fresh.obstacles.filter((o) => o.kind === 'lantern');
    expect(s.game.obstacles.filter((o) => o.kind === 'lantern')).toEqual(lanterns);
    expect(s.seed).toBe(s.game.seed);
    expect(s.phase).toBe('countdown');
    expect(s.countdown).toBe(3);
    expect(s.count).toBe(3);
    expect(s.events).toEqual([{ type: 'countdown', count: 3 }]);
    expect(s.time).toBe(0);
    expect(s.lap).toBe(1);
    expect(s.laps).toBe(3);
    expect(s.lapLength).toBe(800);
    expect(s.raceDistance).toBe(2400);
    expect(s.progress).toBe(0);
    expect(s.racers).toBe(8);
    expect(s.position).toBe(8);
    expect(s.finished).toBe(false);
    expect(s.dnf).toBe(false);
    expect(s.finishTime).toBeNull();
    expect(s.finishPlace).toBeNull();
    // One small boost is ready from the start (Req 11.7).
    expect(s.boost).toEqual({ charge: START_CHARGE, tier: 1, active: false, activeTier: 0, remaining: 0, factor: 1 });
    expect(s.drift).toEqual({ active: false, direction: 0, time: 0 });
    expect(s.pace).toBe(1);
    expect(s.displaySpeed).toBe(0);
  });

  // Req 4.1, 4.2
  it('puts seven different rivals on a grid ahead of the player', () => {
    const s = createRace(7);
    expect(s.rivals.map((r) => r.id)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(new Set(s.rivals.map((r) => r.kind)).size).toBe(7);
    expect(new Set(s.rivals.map((r) => r.name)).size).toBe(7);
    const zs = s.rivals.map((r) => r.z).sort((a, b) => a - b);
    expect(zs).toEqual([0, 1, 2, 3, 4, 5, 6].map((slot) => GRID_FIRST + GRID_GAP * slot));
    for (const r of s.rivals) {
      expect([-3, 0, 3]).toContain(r.x);
      expect(r.speed).toBe(0);
      expect(r.finished).toBe(false);
    }
    // Places follow the grid: the rival furthest up the road is first.
    const byPlace = [...s.rivals].sort((a, b) => a.place - b.place);
    expect(byPlace.map((r) => r.place)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(byPlace.map((r) => r.z)).toEqual([...zs].reverse());
  });

  // Req 1.4, 4.2
  it('gives the same grid for the same seed and different grids across seeds', () => {
    expect(createRace(11)).toEqual(createRace(11));
    const orders = new Set<string>();
    for (let seed = 1; seed <= 10; seed += 1) {
      const s = createRace(seed);
      orders.add([...s.rivals].sort((a, b) => a.z - b.z).map((r) => r.id).join(''));
    }
    expect(orders.size).toBeGreaterThan(5);
  });

  // Req 1.2
  it('repairs a hostile config', () => {
    const s = createRace(NaN, {
      laps: NaN,
      lapLength: -5,
      rivals: 99,
      countdown: Infinity,
      curveScale: 7,
      rivalPace: 0,
    });
    expect(s.config).toEqual({
      laps: 3,
      lapLength: 50,
      rivals: 7,
      countdown: 3,
      curveScale: 1,
      autoDrift: true,
      rivalPace: 0.5,
    });
    const small = createRace(1, { laps: 2.9, rivals: 3.7, autoDrift: false });
    expect(small.laps).toBe(2);
    expect(small.rivals).toHaveLength(3);
    expect(small.racers).toBe(4);
    expect(small.position).toBe(4);
    expect(small.config.autoDrift).toBe(false);
  });

  // Req 1.6
  it('is plain data', () => {
    const s = stepRace(createRace(3, { countdown: 0 }), GAS, DT);
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
    expect(structuredClone(s)).toEqual(s);
  });
});

describe('countdown', () => {
  // Req 2.1 to 2.4
  it('counts 3, 2, 1, go without moving anything', () => {
    let s = createRace(5);
    const start = s;
    const seen: RaceEvent[] = [...s.events];
    let steps = 0;
    while (s.phase === 'countdown') {
      s = stepRace(s, GAS, 0.05);
      seen.push(...s.events);
      expect(s.game).toBe(start.game);
      expect(s.rivals).toBe(start.rivals);
      steps += 1;
    }
    expect(seen).toEqual([
      { type: 'countdown', count: 3 },
      { type: 'countdown', count: 2 },
      { type: 'countdown', count: 1 },
      { type: 'go' },
    ]);
    expect(steps).toBeGreaterThanOrEqual(60);
    expect(steps).toBeLessThanOrEqual(61);
    expect(s.phase).toBe('racing');
    expect(s.countdown).toBe(0);
    expect(s.count).toBe(0);
    expect(s.time).toBe(0);
  });

  // Req 2.2
  it('shows the whole number of seconds left', () => {
    let s = createRace(5);
    s = stepRace(s, IDLE, 0.1);
    expect(s.countdown).toBeCloseTo(2.9, 10);
    expect(s.count).toBe(3);
    expect(s.events).toEqual([]);
  });

  // Req 2.5
  it('starts at once when the countdown is 0', () => {
    const s = createRace(5, { countdown: 0 });
    expect(s.phase).toBe('racing');
    expect(s.count).toBe(0);
    expect(s.events).toEqual([{ type: 'go' }]);
  });
});

describe('stepRace edge values', () => {
  // Req 1.5
  it('changes nothing for a dt of 0, a negative dt, NaN or an infinite dt', () => {
    const s = stepRace(createRace(9, { countdown: 0 }), GAS, DT);
    for (const dt of [0, -1, NaN, Infinity, -Infinity]) {
      expect(stepRace(s, GAS, dt)).toEqual({ ...s, events: [] });
    }
  });

  // Req 1.5
  it('clamps a large dt to 0.1', () => {
    const s = createRace(9, { countdown: 0 });
    expect(stepRace(s, GAS, 5)).toEqual(stepRace(s, GAS, 0.1));
  });

  // Req 1.5
  it('treats a NaN steer as 0 and clamps a wild one', () => {
    const s = createRace(9, { countdown: 0 });
    expect(stepRace(s, { ...GAS, steer: NaN }, DT)).toEqual(stepRace(s, GAS, DT));
    expect(stepRace(s, { ...GAS, steer: 40 }, DT)).toEqual(stepRace(s, { ...GAS, steer: 1 }, DT));
  });
});

describe('laps and the finish', () => {
  const short = { lapLength: 100, laps: 3, countdown: 0, rivals: 0, curveScale: 0 };

  // Req 8.1 to 8.4
  it('counts laps and finishes at the race distance', () => {
    const { state, events } = drive(createRace(5, short), (s) => autopilot(s, 'steady'), ended);
    expect(state.phase).toBe('finished');
    expect(state.finished).toBe(true);
    expect(state.dnf).toBe(false);
    expect(state.game.distance).toBeGreaterThanOrEqual(300);
    expect(state.lap).toBe(3);
    expect(state.progress).toBe(1);
    expect(state.position).toBe(1);
    expect(state.finishPlace).toBe(1);
    expect(state.finishTime).toBeGreaterThan(0);
    expect(state.finishTime as number).toBeLessThanOrEqual(state.time);
    expect(state.time - (state.finishTime as number)).toBeLessThan(DT + 1e-9);

    const laps = events.filter((e) => e.type === 'lap');
    expect(laps.map((e) => (e.type === 'lap' ? e.lap : 0))).toEqual([2, 3]);
    const finish = events.filter((e) => e.type === 'finish');
    expect(finish).toEqual([{ type: 'finish', place: 1, time: state.finishTime }]);
    expect(events[events.length - 1]).toEqual(finish[0]);
  });

  // Req 8.5
  it('freezes once the race has ended', () => {
    const { state } = drive(createRace(5, short), (s) => autopilot(s, 'steady'), ended);
    let s = state;
    for (const input of [GAS, IDLE, { steer: 1, gas: true, brake: false, shake: true }]) {
      s = stepRace(s, input, 0.1);
      expect(s).toEqual({ ...state, events: [] });
    }
  });

  // Req 8.2
  it('reports the lap from the distance driven', () => {
    let s = createRace(5, short);
    const seenLaps = new Set<number>();
    while (!ended(s)) {
      s = stepRace(s, autopilot(s, 'steady'), DT);
      expect(s.lap).toBe(Math.min(3, Math.floor(s.game.distance / 100) + 1));
      seenLaps.add(s.lap);
    }
    expect([...seenLaps]).toEqual([1, 2, 3]);
  });
});

describe('did not finish', () => {
  // Req 9.1
  it('ends as dnf when the last candle goes out', () => {
    // Three headstones in the kart's lane, each after the safe time of the one before and
    // too soon for a candle to relight. Straight down the middle with the gas held.
    const start = createRace(4, { countdown: 0, rivals: 0, curveScale: 0 });
    const wall = [30, 110, 190].map((z, i) => ({ id: -3 + i, kind: 'headstone' as const, z, x: 0, vx: 0, spent: false }));
    const lanterns = start.game.obstacles.filter((o) => o.kind === 'lantern' && o.x !== 0);
    const blocked = { ...start, game: { ...start.game, obstacles: [...wall, ...lanterns] } };
    const { state, events } = drive(blocked, () => GAS, ended);
    expect(state.phase).toBe('dnf');
    expect(state.dnf).toBe(true);
    expect(state.finished).toBe(false);
    expect(state.finishTime).toBeNull();
    expect(state.finishPlace).toBeNull();
    expect(state.game.lives).toBe(0);
    expect(state.game.gameOver).toBe(true);
    const types = events.map((e) => e.type);
    expect(types.filter((t) => t === 'hit')).toHaveLength(3);
    expect(types.filter((t) => t === 'dnf')).toHaveLength(1);
    expect(types.indexOf('gameover')).toBeGreaterThan(-1);
    expect(types.indexOf('dnf')).toBeGreaterThan(types.indexOf('gameover'));
    expect(stepRace(state, GAS, DT)).toEqual({ ...state, events: [] });
  });
});

describe('bumps', () => {
  /** A racing state with rival 0 placed right beside the player. */
  function touching(offsetX: number): RaceState {
    const s = createRace(6, { countdown: 0, curveScale: 0 });
    return {
      ...s,
      rivals: s.rivals.map((r) => (r.id === 0 ? { ...r, z: s.game.distance + 1, x: s.game.x + offsetX, lane: 1 } : r)),
    };
  }

  // Req 12.1, 12.2
  it('nudges the rival away, starts the push and the slow, and reports the side', () => {
    const before = touching(0.5);
    const s = stepRace(before, IDLE, DT);
    expect(s.events.filter((e) => e.type === 'bump')).toEqual([{ type: 'bump', rival: 0, side: 1 }]);
    const rival = s.rivals[0];
    expect(rival?.x).toBeGreaterThan(0.5 + BUMP_NUDGE - 0.1);
    // #61: the rival spins, and cannot be bumped again, for SPIN_SECONDS (was BUMP_SECONDS).
    expect(rival?.bump).toBe(SPIN_SECONDS);
    expect(rival?.spin).toBe(SPIN_SECONDS);
    expect(s.bump).toEqual({ slow: BUMP_SECONDS, push: -1, pushTime: BUMP_PUSH_SECONDS });
  });

  // Req 12.1
  it('reports a rival on the left as side -1 and pushes the player right', () => {
    const s = stepRace(touching(-0.5), IDLE, DT);
    expect(s.events).toContainEqual({ type: 'bump', rival: 0, side: -1 });
    expect(s.bump.push).toBe(1);
  });

  // Req 12.2, 12.3
  it('pushes the player with a steering bias and trims the pace, at no cost in lives', () => {
    let s = stepRace(touching(0.5), IDLE, DT);
    expect(s.game.lives).toBe(3);
    s = stepRace(s, GAS, DT);
    expect(s.pace).toBeCloseTo(BUMP_PACE, 12);
    expect(s.game.x).toBeLessThan(0); // steer was 0: only the push moved the kart
    expect(s.game.time).toBeCloseTo(DT + DT * BUMP_PACE, 12); // one normal step, one trimmed
    expect(s.game.lives).toBe(3);
    // The same rival cannot bump again while its slow lasts.
    expect(s.events.filter((e) => e.type === 'bump')).toEqual([]);
  });

  // Req 12.2
  it('lets the push and the slow run out', () => {
    let s = stepRace(touching(0.5), IDLE, DT);
    for (let i = 0; i < 60; i += 1) s = stepRace(s, IDLE, DT);
    expect(s.bump).toEqual({ slow: 0, push: 0, pushTime: 0 });
    expect(s.pace).toBe(1);
  });
});

describe('rivals finishing', () => {
  // Req 5.4, 7.2, 7.3
  it('records each finish time and keeps a parked player last', () => {
    const start = createRace(2, { lapLength: 60, laps: 1, countdown: 0 });
    const { state } = drive(start, () => IDLE, (s) => s.rivals.every((r) => r.finished), 60 * 60);
    expect(state.phase).toBe('racing');
    expect(state.position).toBe(8);
    for (const r of state.rivals) {
      expect(r.finished).toBe(true);
      expect(r.finishTime).toBeGreaterThan(0);
      expect(r.finishTime as number).toBeLessThanOrEqual(state.time);
      expect(r.z).toBeGreaterThanOrEqual(60);
    }
    const table = standings(state);
    expect(table.map((row) => row.place)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(table[7]).toEqual({ place: 8, racer: 'player', name: 'Kiro', finishTime: null });
    const times = table.slice(0, 7).map((row) => row.finishTime as number);
    expect([...times].sort((a, b) => a - b)).toEqual(times);
  });
});
