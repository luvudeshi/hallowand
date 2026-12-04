// The two-player adapter. Pure. The only file in view/duel that reads the race's own types.
// It turns `seatView(duel, seat)` into the view's RideSnapshot and events, the same way
// view/logic.ts does for one player. That file keeps its helpers private and belongs to
// another issue, so the few lines are repeated here; Property T1 holds the copy to the original.

import { duelStandings, seatView } from '../../race';
import type { DuelState, RaceEvent, RaceState, RivalKind, Seat } from '../../race';
import { finite } from '../ride';
import type { RacerCharacter, RideEvent, RideSnapshot } from '../ride';
import { ordinal } from '../hud';

const CHARACTERS: Readonly<Record<RivalKind, RacerCharacter>> = {
  witch: 'witch',
  skeleton: 'skeleton',
  pumpkin: 'pumpkin-head',
  vampire: 'vampire',
  mummy: 'mummy',
  scarecrow: 'scarecrow',
  reaper: 'reaper',
};

/** A one-player race state as the view's snapshot. Same as `snapshotOf` in view/logic.ts. */
export function snapshotOfRace(state: RaceState, steer: number): RideSnapshot {
  const g = state.game;
  return {
    seed: g.seed,
    time: finite(state.time),
    distance: finite(g.distance),
    x: finite(g.x),
    speed: finite(state.displaySpeed),
    maxSpeed: finite(g.maxSpeed, 1),
    steer: finite(steer),
    lives: finite(g.lives),
    lanterns: finite(g.lanterns),
    score: finite(g.score),
    invulnerable: finite(g.invulnerable),
    offroad: g.offroad,
    gameOver: state.dnf || g.gameOver,
    obstacles: g.obstacles,
    rivals: state.rivals.map((r) => ({
      id: r.id,
      character: CHARACTERS[r.kind],
      name: r.name,
      z: finite(r.z),
      x: finite(r.x),
    })),
    position: state.position,
    racers: state.racers,
    lap: state.lap,
    laps: state.laps,
    lapLength: state.lapLength,
    countdown: finite(state.countdown),
    drifting: state.drift.active,
    driftDir: state.drift.direction,
    boostCharge: finite(state.boost.charge),
    boostTier: state.boost.tier,
    boosting: state.boost.active,
    finished: state.finished,
    finishTime: finite(state.finishTime ?? 0),
    finishPlace: state.finishPlace ?? state.position,
  };
}

function eventOf(e: RaceEvent): RideEvent | null {
  switch (e.type) {
    case 'hit':
      return { type: 'hit' };
    case 'lantern':
      return { type: 'lantern', lanterns: e.lanterns };
    case 'offroad':
      return { type: 'offroad' };
    case 'gameover':
      return { type: 'gameover' };
    case 'countdown':
      return { type: 'countdown', count: e.count };
    case 'go':
      return { type: 'go' };
    case 'drift-start':
      return { type: 'drift-start' };
    case 'charge':
      return { type: 'charge', tier: e.tier };
    case 'boost':
      return { type: 'boost', tier: e.tier };
    case 'bump':
      return { type: 'bump' };
    case 'overtake':
      return { type: 'overtake' };
    case 'overtaken':
      return { type: 'overtaken' };
    case 'lap':
      return { type: 'lap', lap: e.lap };
    case 'finish':
      return { type: 'finish', place: e.place, time: e.time };
    case 'candle':
      return { type: 'candle', lives: e.lives, atLap: e.source === 'lap' };
    default:
      return null; // drift-end, boost-end, dnf ('gameover' already says so)
  }
}

/** A race state's events in the view's words. Same as `rideOf` in view/logic.ts. */
export function eventsOfRace(state: RaceState): RideEvent[] {
  const events: RideEvent[] = [];
  for (const e of state.events) {
    const mapped = eventOf(e);
    if (mapped) events.push(mapped);
  }
  const lost = state.events.some((e) => e.type === 'dnf');
  if (lost && !events.some((e) => e.type === 'gameover')) events.push({ type: 'gameover' });
  return events;
}

/** What one seat's half draws. */
export function seatSnapshot(duel: DuelState, seat: Seat, steer: number): RideSnapshot {
  return snapshotOfRace(seatView(duel, seat), steer);
}

/** What happened to one seat in the last step. */
export function seatEvents(duel: DuelState, seat: Seat): RideEvent[] {
  return eventsOfRace(seatView(duel, seat));
}

/** One line of the shared results table. */
export interface DuelRow {
  readonly place: number;
  readonly name: string;
  readonly seat: Seat | null; // null for a rival
  readonly time: number | null; // null while still out on the road, or out of candles
}

export function duelTable(duel: DuelState): DuelRow[] {
  return duelStandings(duel).map((row) => ({ place: row.place, name: row.name, seat: row.seat, time: row.finishTime }));
}

/** One line for the results: which of the two came first, in our voice. */
export function leaderLine(duel: DuelState): string {
  const [a, b] = duel.seats;
  if (a.dnf && b.dnf) return 'Both candles went out. The road keeps the score.';
  const first = a.dnf ? b : b.dnf ? a : a.position <= b.position ? a : b;
  const other = first === a ? b : a;
  if (other.dnf) return `${first.name} made it home in ${ordinal(first.position)}. ${other.name} ran out of candles.`;
  return `${first.name} beat ${other.name}, ${ordinal(first.position)} to ${ordinal(other.position)}.`;
}
