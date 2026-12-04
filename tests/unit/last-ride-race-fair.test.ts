import { describe, expect, it } from 'vitest';
import {
  BOOST_FACTOR,
  CLEAR_START,
  HAZARD_GAP,
  HAZARD_LANE_GAP,
  LANTERN_CHARGE,
  RELIGHT_METRES,
  SAFE_SECONDS,
  START_CHARGE,
  createRace,
  stepRace,
  tierOf,
} from '../../apps/last-ride/src/race';
import type { RaceEvent, RaceInput, RaceState } from '../../apps/last-ride/src/race';
import { EMPTY_FIELD, KERB_X, kerbSteer, thinField } from '../../apps/last-ride/src/race/fair';
import type { Obstacle } from '../../apps/last-ride/src/logic';

const DT = 1 / 60;
const GAS: RaceInput = { steer: 0, gas: true, brake: false };
const LAP = 550; // the lap the page uses
type Driver = (s: RaceState) => RaceInput;

const ended = (s: RaceState): boolean => s.phase === 'finished' || s.phase === 'dnf';

/** Holds the gas and steers back to the middle of the road. Never dodges, never boosts. */
const laneKeeper: Driver = (s) => ({ steer: Math.max(-1, Math.min(1, -s.game.x * 0.8)), gas: true, brake: false });

/** Keyboard taps picked without looking at the road: full left, straight or full right, changed every 0.7 s. */
const tapper: Driver = (s) => {
  const pick = ((Math.floor(s.time / 0.7) * 2654435761 + s.seed) >>> 0) % 3;
  return { steer: pick - 1, gas: true, brake: false };
};

interface Result {
  readonly phase: string;
  readonly place: number;
  readonly placeAfterLap1: number;
  readonly fewestCandles: number;
}

function race(seed: number, driver: Driver): Result {
  let s = createRace(seed, { lapLength: LAP });
  let placeAfterLap1 = s.racers;
  let fewestCandles = s.game.lives;
  for (let i = 0; i < 60 * 400 && !ended(s); i += 1) {
    s = stepRace(s, driver(s), DT);
    if (s.events.some((e) => e.type === 'lap' && e.lap === 2)) placeAfterLap1 = s.position;
    fewestCandles = Math.min(fewestCandles, s.game.lives);
  }
  return { phase: s.phase, place: s.position, placeAfterLap1, fewestCandles };
}

const mean = (values: readonly number[]): number => values.reduce((a, b) => a + b, 0) / values.length;
const seeds = Array.from({ length: 200 }, (_, i) => i + 1);

function hazard(id: number, z: number, x: number, kind: Obstacle['kind'] = 'headstone'): Obstacle {
  return { id, kind, z, x, vx: kind === 'ghost' ? 2 : 0, spent: false };
}

/** A race with no rivals on a straight road, with only the given obstacles on it. */
function roadWith(obstacles: Obstacle[], config: Parameters<typeof createRace>[1] = {}): RaceState {
  const s = createRace(4, { countdown: 0, rivals: 0, curveScale: 0, ...config });
  return { ...s, game: { ...s.game, obstacles } };
}

function driveUntil(start: RaceState, input: RaceInput, done: (s: RaceState) => boolean): { state: RaceState; events: RaceEvent[] } {
  let state = start;
  const events: RaceEvent[] = [];
  for (let i = 0; i < 60 * 120 && !done(state); i += 1) {
    state = stepRace(state, input, DT);
    events.push(...state.events);
  }
  return { state, events };
}

describe('a first race is fair', () => {
  // Req 15.6: 200 seeds, three laps of 550 m, a driver that only holds the gas and keeps its lane
  it('lets a driver who holds the gas and keeps its lane finish all three laps, mid-pack', () => {
    const results = seeds.map((seed) => race(seed, laneKeeper));
    for (const r of results) {
      expect(r.phase).toBe('finished');
      expect(r.fewestCandles).toBeGreaterThanOrEqual(1);
      expect(r.place).toBeGreaterThanOrEqual(2);
      expect(r.place).toBeLessThanOrEqual(7);
    }
    const place = mean(results.map((r) => r.place));
    expect(place).toBeGreaterThanOrEqual(3);
    expect(place).toBeLessThanOrEqual(6);
    // It starts 8th of 8 and has passed two rivals or more, on average, by the end of lap 1.
    expect(mean(results.map((r) => r.placeAfterLap1))).toBeLessThanOrEqual(6);
  }, 120000);

  // Req 15.2 to 15.4: losing every candle takes more than careless steering
  it('rarely ends early for a driver who steers without looking', () => {
    const results = seeds.map((seed) => race(seed, tapper));
    const out = results.filter((r) => r.phase === 'dnf').length;
    expect(out).toBeLessThanOrEqual(10); // 5 % of 200
    expect(results.filter((r) => r.phase === 'finished').length).toBe(results.length - out);
  }, 120000);
});

describe('the boost is felt', () => {
  // Req 10.4, 11.7
  it('has a boost ready at the start, and one lantern is enough for the next', () => {
    expect(tierOf(START_CHARGE)).toBe(1);
    expect(tierOf(LANTERN_CHARGE)).toBe(1);
    expect(createRace(1).boost.tier).toBe(1);
    for (const tier of [1, 2, 3] as const) expect(BOOST_FACTOR[tier]).toBeGreaterThanOrEqual(1.25);
  });

  // Req 11.4, 11.7: the first shake of a race raises the speed shown by a quarter or more
  it('shows a clear jump in speed on the first shake', () => {
    let s = roadWith([]);
    for (let i = 0; i < 60 * 3; i += 1) s = stepRace(s, GAS, DT);
    const before = s.displaySpeed;
    expect(before).toBeGreaterThan(20);
    s = stepRace(s, { ...GAS, shake: true }, DT);
    expect(s.events).toContainEqual({ type: 'boost', tier: 1, source: 'shake' });
    expect(s.displaySpeed).toBeGreaterThanOrEqual(before * 1.25);
    // It lasts: a second later the read-out is still a quarter above the kart's top speed.
    for (let i = 0; i < 60; i += 1) s = stepRace(s, GAS, DT);
    expect(s.boost.active).toBe(true);
    expect(s.displaySpeed).toBeGreaterThanOrEqual(s.game.maxSpeed * 1.25);
  });
});

describe('the road is thinned', () => {
  // Req 15.1
  it('keeps lanterns and drops hazards that are too early or too close', () => {
    const placed = [
      hazard(0, 100, 0), // before the clear start: dropped
      hazard(1, 160, -3), // kept
      hazard(2, 170, 0, 'lantern'), // a lantern: always kept
      hazard(3, 200, 0), // 40 m after the last hazard: dropped
      hazard(4, 230, 0), // kept
      hazard(5, 300, -3), // 140 m after the last one in its lane: dropped
      hazard(6, 350, 1.2, 'ghost'), // a ghost counts for every lane, 120 m after one of them: dropped
      hazard(7, 360, 3), // kept
      hazard(8, 560, -2, 'ghost'), // 200 m after every lane's last: kept
      hazard(9, 640, -3), // 80 m after the ghost: dropped
      hazard(10, 760, 0), // kept
    ];
    const thinned = thinField(placed, 0, EMPTY_FIELD);
    expect(thinned.obstacles.map((o) => o.id)).toEqual([1, 2, 4, 7, 8, 10]);
    expect(thinned.field).toEqual({ lastZ: 760, laneZ: [560, 760, 560] });
    // Only obstacles from `fromId` up are judged, and the field carries on from where it was.
    const later = thinField([...placed.slice(0, 4), hazard(11, 800, 0), hazard(12, 830, 3)], 11, thinned.field);
    expect(later.obstacles.map((o) => o.id)).toEqual([0, 1, 2, 3, 12]);
  });

  // Req 15.1: the same rule, read back from whole races
  it('never shows two hazards closer than the gaps, for 40 seeds', () => {
    for (const seed of seeds.slice(0, 40)) {
      const seen = new Map<number, Obstacle>();
      let s = createRace(seed, { lapLength: LAP, countdown: 0 });
      while (!ended(s)) {
        for (const o of s.game.obstacles) if (o.kind !== 'lantern' && !seen.has(o.id)) seen.set(o.id, o);
        s = stepRace(s, laneKeeper(s), DT);
      }
      const hazards = [...seen.values()].sort((a, b) => a.z - b.z);
      expect(hazards.length).toBeGreaterThan(3);
      const lastInLane = [-Infinity, -Infinity, -Infinity];
      let last = -Infinity;
      for (const o of hazards) {
        expect(o.z).toBeGreaterThanOrEqual(CLEAR_START);
        expect(o.z - last).toBeGreaterThanOrEqual(HAZARD_GAP);
        const lanes = o.kind === 'ghost' ? [0, 1, 2] : [Math.round(o.x / 3) + 1];
        for (const lane of lanes) {
          expect(o.z - (lastInLane[lane] as number)).toBeGreaterThanOrEqual(HAZARD_LANE_GAP);
          lastInLane[lane] = o.z;
        }
        last = o.z;
      }
    }
  }, 60000);
});

describe('candles', () => {
  const wasHit = (s: RaceState): boolean => s.events.some((e) => e.type === 'hit');

  // Req 15.2, 15.3
  it('loses one candle and half the speed to a hit, then is safe from the next hazard', () => {
    // Two headstones 20 m apart in the kart's lane: one cluster.
    let s = roadWith([hazard(-2, 60, 0), hazard(-1, 80, 0)]);
    let speedBefore = 0;
    while (!wasHit(s)) {
      speedBefore = s.game.speed;
      s = stepRace(s, GAS, DT);
    }
    expect(s.events).toContainEqual({ type: 'hit', obstacle: 'headstone', lives: 2 });
    expect(s.game.lives).toBe(2);
    expect(s.game.invulnerable).toBe(SAFE_SECONDS);
    expect(s.game.speed).toBeLessThan(speedBefore * 0.6);
    expect(s.boost.charge).toBe(0); // the hit emptied the charge
    const after = driveUntil(s, GAS, (n) => n.game.distance > 90);
    expect(after.events.filter((e) => e.type === 'hit')).toEqual([]);
    expect(after.state.game.lives).toBe(2);
  });

  // Req 15.4
  it('relights a candle after a clean stretch, and never more than three', () => {
    const hit = driveUntil(roadWith([hazard(-1, 60, 0)]), GAS, wasHit).state;
    const hitAt = hit.game.distance;
    const { state, events } = driveUntil(hit, GAS, (n) => n.events.some((e) => e.type === 'candle'));
    expect(state.events).toContainEqual({ type: 'candle', lives: 3, source: 'clean' });
    expect(state.game.lives).toBe(3);
    expect(state.game.distance - hitAt).toBeGreaterThanOrEqual(RELIGHT_METRES);
    expect(state.game.distance - hitAt).toBeLessThan(RELIGHT_METRES + 1);
    expect(events.filter((e) => e.type === 'candle')).toHaveLength(1);
    // With all three lit, more clean road adds nothing.
    const on = driveUntil(state, GAS, (n) => n.game.distance > hitAt + 3 * RELIGHT_METRES);
    expect(on.events.filter((e) => e.type === 'candle')).toEqual([]);
    expect(on.state.game.lives).toBe(3);
  });

  // Req 15.4
  it('relights a candle at the lap line', () => {
    const start = roadWith([], { lapLength: 50 });
    const low: RaceState = { ...start, game: { ...start.game, lives: 1 } };
    const { state } = driveUntil(low, GAS, (n) => n.lap === 2);
    expect(state.events.map((e) => e.type)).toEqual(['lap', 'candle']);
    expect(state.events).toContainEqual({ type: 'candle', lives: 2, source: 'lap' });
    expect(state.game.lives).toBe(2);
  });
});

describe('the kerb', () => {
  // Req 15.5
  it('trims only a steer that would leave the road', () => {
    expect(kerbSteer(1, 0, 0, DT)).toBe(1);
    expect(kerbSteer(-1, 0, 0, DT)).toBe(-1);
    expect(kerbSteer(1, KERB_X, 0, DT)).toBe(0);
    expect(kerbSteer(-1, -KERB_X, 0, DT)).toBe(0);
    // Steering back in is left alone.
    expect(kerbSteer(-1, KERB_X, 0, DT)).toBe(-1);
    expect(kerbSteer(0.4, -KERB_X, 0, DT)).toBe(0.4);
    // A bend that pushes outwards is steered against.
    expect(kerbSteer(0, KERB_X, -1.4, DT)).toBeCloseTo(-0.2, 12);
    expect(kerbSteer(1, 0, 0, 0)).toBe(1);
  });

  // Req 15.5: 81 km/h must not fall to a crawl because a key was held half a second too long
  it('keeps a kart that holds full lock on the road and at speed', () => {
    let s = createRace(9, { countdown: 0, rivals: 0 });
    s = { ...s, game: { ...s.game, obstacles: s.game.obstacles.filter((o) => o.kind === 'lantern') } };
    const events: RaceEvent[] = [];
    for (let i = 0; i < 60 * 12; i += 1) {
      const steer = i < 60 * 6 ? 1 : -1;
      s = stepRace(s, { steer, gas: true, brake: false, shake: i % 90 === 0 }, DT);
      events.push(...s.events);
      expect(s.game.offroad).toBe(false);
      expect(Math.abs(s.game.x)).toBeLessThanOrEqual(KERB_X + 1e-9);
      // Held against the kerb, the steer is no drift: it cannot charge the boost for free.
      if (Math.abs(Math.abs(s.game.x) - KERB_X) < 1e-9 && i % 360 > 120) expect(s.drift.active).toBe(false);
    }
    expect(events.filter((e) => e.type === 'offroad')).toEqual([]);
    expect(Math.abs(s.game.x)).toBeCloseTo(KERB_X, 6);
    expect(s.game.speed).toBeGreaterThan(20);
  });
});
