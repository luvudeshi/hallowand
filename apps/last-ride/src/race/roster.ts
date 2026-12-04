// The seven rivals: who they are, where they start and how quick each one is.
// All names are invented for this game.

import {
  GRID_FIRST,
  GRID_GAP,
  MAX_RIVALS,
  PACE_MAX,
  PACE_MIN,
  PACE_WAVE_MAX,
  PACE_WAVE_MIN,
} from './constants';
import { nextRandom, shuffle } from './rng';
import type { Rival, RivalKind } from './types';
import { LANE_WIDTH } from './wrapped';

export const ROSTER: ReadonlyArray<{ readonly kind: RivalKind; readonly name: string }> = [
  { kind: 'witch', name: 'Granny Hex' },
  { kind: 'skeleton', name: 'Rattle' },
  { kind: 'pumpkin', name: 'Gourdon' },
  { kind: 'vampire', name: 'Baron Dusk' },
  { kind: 'mummy', name: 'Tatters' },
  { kind: 'scarecrow', name: 'Old Thatch' },
  { kind: 'reaper', name: 'Mr Toll' },
];

// Grid slots fill left, right, centre, so the player (centre, at 0) has a clear first few metres.
const GRID_LANES: readonly (0 | 1 | 2)[] = [0, 2, 1];

/** Lateral position of a lane centre: lane 0 is left, 1 centre, 2 right. */
export function laneX(lane: number): number {
  return (lane - 1) * LANE_WIDTH;
}

/**
 * Two players: the roster id of the racer the second human wears. `createRivals(seed, count)`
 * takes the first `count` racers of the seed's grid order; this is the next one, so no rival
 * of that race has it. `count` is clamped to 0..MAX_RIVALS - 1.
 */
export function spareRacer(seed: number, count: number): number {
  const n = Math.max(0, Math.min(MAX_RIVALS - 1, Math.floor(count)));
  const grid = shuffle(
    ROSTER.map((_, i) => i),
    (seed ^ 0x52414345) >>> 0,
  );
  return grid.items[n] as number;
}

/**
 * The rivals of a new race, in id order. Which rivals take part, their grid slots and their
 * pace profiles all come from the seed. Places are filled in by the caller.
 */
export function createRivals(seed: number, count: number): Rival[] {
  const n = Math.max(0, Math.min(MAX_RIVALS, Math.floor(count)));
  const ids = ROSTER.map((_, i) => i);
  const grid = shuffle(ids, (seed ^ 0x52414345) >>> 0);
  const fast = shuffle(ids, grid.state);
  let rng = fast.state;
  const rivals: Rival[] = [];
  for (let slot = 0; slot < n; slot += 1) {
    const id = grid.items[slot] as number;
    const who = ROSTER[id] as (typeof ROSTER)[number];
    // Paces are spread evenly over the range, then dealt out in a seeded order.
    const rank = fast.items.indexOf(id);
    const share = rank / (MAX_RIVALS - 1);
    const phase = nextRandom(rng);
    const length = nextRandom(phase.state);
    rng = length.state;
    const lane = GRID_LANES[slot % GRID_LANES.length] as 0 | 1 | 2;
    rivals.push({
      id,
      kind: who.kind,
      name: who.name,
      z: GRID_FIRST + GRID_GAP * slot,
      x: laneX(lane),
      vx: 0,
      speed: 0,
      lane,
      place: 0,
      pace: PACE_MIN + (PACE_MAX - PACE_MIN) * share,
      wavePhase: phase.value * Math.PI * 2,
      waveLength: PACE_WAVE_MIN + length.value * (PACE_WAVE_MAX - PACE_WAVE_MIN),
      bump: 0,
      finished: false,
      finishTime: null,
    });
  }
  return rivals.sort((a, b) => a.id - b.id);
}
