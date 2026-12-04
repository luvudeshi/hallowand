import { describe, expect, it } from 'vitest';
import { createGame, maxSpeedAt } from '../../apps/last-ride/src/logic';
import {
  BAND_FAST,
  BAND_SLOW,
  BUMP_PACE,
  PACE_MAX,
  PACE_MIN,
  PACE_WAVE_MAX,
  PACE_WAVE_MIN,
  RIVAL_ACCEL,
  RIVAL_LATERAL,
  RIVAL_X_LIMIT,
  ROSTER,
  autopilot,
  createRace,
  stepRace,
} from '../../apps/last-ride/src/race';
import type { DriverStyle, RaceInput, RaceState, Rival } from '../../apps/last-ride/src/race';
import { chooseLane, rubberBand, stepRival, targetSpeed, wishedLane } from '../../apps/last-ride/src/race/rivals';
import type { RivalContext } from '../../apps/last-ride/src/race/rivals';
import { createRivals, laneX } from '../../apps/last-ride/src/race/roster';

const DT = 1 / 60;

function rival(over: Partial<Rival> = {}): Rival {
  return {
    id: 0,
    kind: 'witch',
    name: 'Granny Hex',
    z: 100,
    x: 0,
    vx: 0,
    speed: 20,
    lane: 1,
    place: 1,
    pace: 1,
    wavePhase: 0,
    waveLength: 200,
    bump: 0,
    finished: false,
    finishTime: null,
    ...over,
  };
}

describe('roster', () => {
  // Req 4.1, 14.4
  it('has seven rivals with their own kinds and names', () => {
    expect(ROSTER.map((r) => r.kind)).toEqual([
      'witch',
      'skeleton',
      'pumpkin',
      'vampire',
      'mummy',
      'scarecrow',
      'reaper',
    ]);
    expect(new Set(ROSTER.map((r) => r.name)).size).toBe(7);
    for (const r of ROSTER) expect(r.name.length).toBeLessThanOrEqual(12);
  });

  // Req 4.3
  it('deals every pace in the range out once, with a wave for each rival', () => {
    const rivals = createRivals(123, 7);
    const paces = rivals.map((r) => r.pace).sort((a, b) => a - b);
    expect(paces[0]).toBeCloseTo(PACE_MIN, 12);
    expect(paces[6]).toBeCloseTo(PACE_MAX, 12);
    expect(new Set(paces.map((p) => p.toFixed(6))).size).toBe(7);
    for (const r of rivals) {
      expect(r.waveLength).toBeGreaterThanOrEqual(PACE_WAVE_MIN);
      expect(r.waveLength).toBeLessThanOrEqual(PACE_WAVE_MAX);
      expect(r.wavePhase).toBeGreaterThanOrEqual(0);
      expect(r.wavePhase).toBeLessThan(2 * Math.PI);
    }
  });

  // Req 4.1
  it('takes fewer rivals when asked, still in id order', () => {
    const three = createRivals(123, 3);
    expect(three).toHaveLength(3);
    expect(three.map((r) => r.id)).toEqual([...three.map((r) => r.id)].sort((a, b) => a - b));
    expect(createRivals(123, 0)).toEqual([]);
  });
});

describe('rubber band', () => {
  // Req 5.3
  it('is 1 near the player, slows a rival far ahead and speeds one far behind', () => {
    expect(rubberBand(0)).toBe(1);
    expect(rubberBand(20)).toBe(1);
    expect(rubberBand(-20)).toBe(1);
    expect(rubberBand(90)).toBeCloseTo(1 - BAND_SLOW / 2, 12);
    expect(rubberBand(160)).toBeCloseTo(1 - BAND_SLOW, 12);
    expect(rubberBand(5000)).toBeCloseTo(1 - BAND_SLOW, 12);
    expect(rubberBand(-90)).toBeCloseTo(1 + BAND_FAST / 2, 12);
    expect(rubberBand(-160)).toBeCloseTo(1 + BAND_FAST, 12);
    expect(rubberBand(-5000)).toBeCloseTo(1 + BAND_FAST, 12);
  });

  // Req 5.2
  it('builds the target speed from top speed, pace, rivalPace, band and bump', () => {
    const r = rival({ z: 100, pace: 0.95, wavePhase: 0, waveLength: 400 }); // sin(2π·100/400) = 1
    const base = maxSpeedAt(100) * 0.95 * 1.02;
    expect(targetSpeed(r, 100, 1)).toBeCloseTo(base, 9);
    expect(targetSpeed(r, 100, 1.5)).toBeCloseTo(base * 1.5, 9);
    expect(targetSpeed(r, -60, 1)).toBeCloseTo(base * (1 - BAND_SLOW), 9);
    expect(targetSpeed(r, 260, 1)).toBeCloseTo(base * (1 + BAND_FAST), 9);
    expect(targetSpeed({ ...r, bump: 0.3 }, 100, 1)).toBeCloseTo(base * BUMP_PACE, 9);
  });
});

describe('lanes', () => {
  const seed = 77;
  const game = createGame(seed);

  // Req 6.1
  it('wishes for a lane that depends on the seed, the rival and the stretch of road', () => {
    const lanes = new Set<number>();
    for (let z = 0; z < 3000; z += 90) lanes.add(wishedLane(seed, 2, z));
    expect([...lanes].sort()).toEqual([0, 1, 2]);
    expect(wishedLane(seed, 2, 10)).toBe(wishedLane(seed, 2, 80));
  });

  // Req 6.3
  it('leaves the lane of the player when closing from behind', () => {
    // The player sits in the centre lane at 0. The rival comes up behind it, faster.
    const r = rival({ z: -10, x: 0, lane: 1, speed: 20 });
    const lane = chooseLane(r, [r], game, 0, seed);
    expect(lane).not.toBe(1);
  });

  // Req 6.3
  it('does not move into the player when alongside', () => {
    const r = rival({ z: 2, x: -3, lane: 0, speed: 0 });
    // Whatever the seed wishes for at this spot, the centre lane (where the player is) is out.
    expect(chooseLane(r, [r], game, 0, seed)).not.toBe(1);
  });

  // Req 6.2
  it('steers round a hazard ahead', () => {
    const hazard = game.obstacles.find((o) => o.kind === 'pumpkin' || o.kind === 'headstone');
    expect(hazard).toBeDefined();
    if (hazard === undefined) return;
    const lane = (Math.round(hazard.x / 3) + 1) as 0 | 1 | 2;
    const r = rival({ z: hazard.z - 15, x: laneX(lane), lane });
    expect(chooseLane(r, [r], game, 0, seed)).not.toBe(lane);
  });

  // Req 6.4
  it('pulls out from behind a slower rival', () => {
    const z = 1000; // beyond the obstacles of a fresh game, far from the player
    const wished = wishedLane(seed, 0, z);
    const slow = rival({ id: 1, z: z + 5, x: laneX(wished), lane: wished, speed: 10 });
    const r = rival({ id: 0, z, x: laneX(wished), lane: wished, speed: 20 });
    expect(chooseLane(r, [r, slow], game, 0, seed)).not.toBe(wished);
    // With nobody in the way it keeps the lane it wished for.
    expect(chooseLane(r, [r], game, 0, seed)).toBe(wished);
  });

  // Req 5.1, 6.5, 6.6
  it('moves sideways no faster than RIVAL_LATERAL, speeds up no faster than RIVAL_ACCEL, and stays on the road', () => {
    const ctx: RivalContext = {
      seed,
      curveScale: 1,
      rivalPace: 1,
      game,
      playerSpeed: 0,
      time: 0,
      raceDistance: 1500,
    };
    let r = rival({ z: 500, x: RIVAL_X_LIMIT, lane: 2, speed: 0 });
    for (let i = 0; i < 600; i += 1) {
      const next = stepRival(r, [r], ctx, 0.1);
      expect(Math.abs(next.x)).toBeLessThanOrEqual(RIVAL_X_LIMIT);
      expect(Math.abs(next.vx)).toBeLessThanOrEqual(RIVAL_LATERAL);
      expect(Math.abs(next.x - r.x)).toBeLessThanOrEqual(RIVAL_LATERAL * 0.1 + 1e-9);
      expect(next.speed - r.speed).toBeLessThanOrEqual(RIVAL_ACCEL * 0.1 + 1e-9);
      expect(next.z).toBeGreaterThanOrEqual(r.z);
      r = next;
    }
    expect(r.finished).toBe(true);
    expect(r.finishTime).not.toBeNull();
  });
});

describe('whole races', () => {
  function race(seed: number, input: (s: RaceState) => RaceInput): RaceState {
    let s = createRace(seed);
    for (let i = 0; i < 60 * 300 && s.phase !== 'finished' && s.phase !== 'dnf'; i += 1) {
      s = stepRace(s, input(s), DT);
    }
    return s;
  }
  const driver = (style: DriverStyle) => (s: RaceState) => autopilot(s, style);
  const seeds = [1, 2, 3, 4, 5, 6];

  // Req 5 (user story): a drive with boosts can win
  it('lets a driver who drifts and boosts win', () => {
    for (const seed of seeds) {
      const s = race(seed, driver('bold'));
      expect(s.phase).toBe('finished');
      expect(s.finishPlace).toBe(1);
    }
  });

  // Req 5 (user story): the race stays close
  it('keeps a driver who does not boost near the front, behind the bold one', () => {
    for (const seed of seeds) {
      const steady = race(seed, driver('steady'));
      const bold = race(seed, driver('bold'));
      expect(steady.phase).toBe('finished');
      expect(steady.finishPlace as number).toBeLessThanOrEqual(4);
      expect(bold.finishTime as number).toBeLessThan(steady.finishTime as number);
      // Close: the winner is not out of sight at the line.
      const gaps = steady.rivals.map((r) => r.z - steady.game.distance);
      expect(Math.max(...gaps)).toBeLessThan(80);
    }
  });

  // Req 5.3, 7.2
  it('leaves a parked kart last while the rivals finish', () => {
    let s = createRace(3, { lapLength: 200 });
    for (let i = 0; i < 60 * 120 && !s.rivals.every((r) => r.finished); i += 1) {
      s = stepRace(s, { steer: 0, gas: false, brake: false }, DT);
    }
    expect(s.rivals.every((r) => r.finished)).toBe(true);
    expect(s.phase).toBe('racing');
    expect(s.position).toBe(8);
    expect(s.game.distance).toBe(0);
  });

  // Req 7.4
  it('reports every change of place', () => {
    let s = createRace(2);
    let overtakes = 0;
    let overtaken = 0;
    while (s.phase !== 'finished' && s.phase !== 'dnf') {
      const before = s.position;
      s = stepRace(s, autopilot(s, 'bold'), DT);
      const up = s.events.filter((e) => e.type === 'overtake').length;
      const down = s.events.filter((e) => e.type === 'overtaken').length;
      expect(s.position).toBe(before - up + down);
      overtakes += up;
      overtaken += down;
    }
    expect(overtakes - overtaken).toBe(8 - s.position);
    expect(overtakes).toBeGreaterThanOrEqual(7);
  });
});
