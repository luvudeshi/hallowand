// Two players on one road (#53, part 1). Pure functions over plain data, like race.ts.
// See "Two players" in .kiro/specs/last-ride-race/design.md.
//
//   createDuel(seed, config?)        a new two-player race
//   stepDuel(state, [in0, in1], dt)  one step; input 0 drives seat 0, input 1 seat 1
//   seatView(state, seat)            a one-player RaceState seen from that seat, for the view
//   duelStandings(state)             one results table of every kart

import { NO_BOOST, NO_DRIFT, addCharge } from './boost';
import type { CleanInput } from './boost';
import { DUEL_RIVALS, PACE_WAVE_MIN, SEAT_NAMES, SEAT_X, START_CHARGE } from './constants';
import { EMPTY_FIELD, thinField } from './fair';
import { bumpKart, cleanConfig, cleanDt, cleanInput, driveKart, endOf, handOn, lapsOf } from './race';
import type { Driven } from './race';
import { stepRival } from './rivals';
import type { HumanAt, RivalContext } from './rivals';
import { ROSTER, createRivals, spareRacer } from './roster';
import { placeAll } from './standings';
import type {
  BumpState,
  DuelInputs,
  DuelSeat,
  DuelStanding,
  DuelState,
  RaceConfig,
  RaceEvent,
  RaceInput,
  RaceState,
  Rival,
  Seat,
} from './types';
import { LANE_WIDTH, createGame } from './wrapped';

const EPS = 1e-9;
const SEATS: readonly Seat[] = [0, 1];

function otherSeat(seat: Seat): Seat {
  return seat === 0 ? 1 : 0;
}

/** A seat number from anything: 1 is seat 1, everything else is seat 0. */
function cleanSeat(seat: unknown): Seat {
  return seat === 1 ? 1 : 0;
}

/** One seat's input from anything: a missing or broken input is no input. */
function seatInput(inputs: unknown, seat: Seat): CleanInput {
  const raw: unknown = Array.isArray(inputs) ? (inputs as unknown[])[seat] : undefined;
  if (typeof raw !== 'object' || raw === null) return cleanInput({ steer: 0, gas: false, brake: false });
  return cleanInput(raw as RaceInput);
}

function laneOf(x: number): 0 | 1 | 2 {
  const lane = Math.round(x / LANE_WIDTH) + 1;
  return lane <= 0 ? 0 : lane >= 2 ? 2 : 1;
}

function stopped(seat: DuelSeat): boolean {
  return seat.phase === 'finished' || seat.phase === 'dnf';
}

/**
 * A new two-player race: the one-player road and grid, with up to DUEL_RIVALS rivals,
 * seat 0 where the one-player kart starts and seat 1 beside it in the right lane.
 */
export function createDuel(seed: number, config: Partial<RaceConfig> = {}): DuelState {
  const base = cleanConfig(config);
  const clean = { ...base, rivals: Math.min(base.rivals, DUEL_RIVALS) };
  const made = createGame(seed, { curveScale: clean.curveScale });
  const road = thinField(made.obstacles, 0, EMPTY_FIELD);
  const game = { ...made, obstacles: road.obstacles };
  const guestId = spareRacer(game.seed, clean.rivals);
  const guest = { id: guestId, kind: (ROSTER[guestId] as (typeof ROSTER)[number]).kind };
  const waiting = clean.countdown > 0;
  const count = Math.ceil(clean.countdown);
  const placed = placeAll(createRivals(game.seed, clean.rivals), [
    { distance: 0, finishTime: null },
    { distance: 0, finishTime: null },
  ]);
  const seat = (n: Seat): DuelSeat => ({
    seat: n,
    name: SEAT_NAMES[n],
    game: { ...game, x: SEAT_X[n] },
    phase: waiting ? 'countdown' : 'racing',
    time: 0,
    vx: 0,
    position: placed.positions[n] as number,
    lap: 1,
    progress: 0,
    finished: false,
    dnf: false,
    finishTime: null,
    finishPlace: null,
    drift: NO_DRIFT,
    boost: addCharge(NO_BOOST, START_CHARGE, []),
    bump: { slow: 0, push: 0, pushTime: 0 },
    field: road.field,
    clean: 0,
    pace: 1,
    displaySpeed: 0,
    events: [waiting ? { type: 'countdown', count } : { type: 'go' }],
  });
  return {
    seed: game.seed,
    config: clean,
    phase: waiting ? 'countdown' : 'racing',
    countdown: clean.countdown,
    count,
    time: 0,
    rivals: placed.rivals,
    racers: placed.rivals.length + 2,
    laps: clean.laps,
    lapLength: clean.lapLength,
    raceDistance: clean.laps * clean.lapLength,
    guest,
    seats: [seat(0), seat(1)],
  };
}

function quiet(state: DuelState): DuelState {
  const [a, b] = state.seats;
  return { ...state, seats: [{ ...a, events: [] }, { ...b, events: [] }] };
}

/** Three, two, one, go, for both seats at once. Nothing moves. */
function duelCountdown(state: DuelState, dt: number): DuelState {
  const [a, b] = state.seats;
  const left = state.countdown - dt;
  if (left <= EPS) {
    const go = (s: DuelSeat): DuelSeat => ({ ...s, phase: 'racing', events: [{ type: 'go' }] });
    return { ...state, phase: 'racing', countdown: 0, count: 0, seats: [go(a), go(b)] };
  }
  const count = Math.ceil(left);
  const tick = (s: DuelSeat): DuelSeat => ({
    ...s,
    events: count < state.count ? [{ type: 'countdown', count }] : [],
  });
  return { ...state, countdown: left, count, seats: [tick(a), tick(b)] };
}

/** One racing step for both seats. Same parts as the one-player step; see the design's data flow. */
function duelRacing(state: DuelState, inputs: readonly [CleanInput, CleanInput], dt: number): DuelState {
  const seats = state.seats;
  const events: [RaceEvent[], RaceEvent[]] = [[], []];

  // 1. Each seat still racing drives its own kart.
  const driven: [Driven | null, Driven | null] = [null, null];
  for (const n of SEATS) {
    const s = seats[n];
    if (s.phase === 'racing') {
      driven[n] = driveKart(s, inputs[n], dt, state.config.autoDrift, state.raceDistance, events[n]);
    }
  }
  const bumps: [BumpState, BumpState] = [driven[0]?.bump ?? seats[0].bump, driven[1]?.bump ?? seats[1].bump];

  // 2. The rivals move once. "The player" for them is the leading seat still racing
  //    (ties to seat 0); the other racing seat is one more human to make room for.
  let lead: Seat | null = null;
  for (const n of SEATS) {
    const d = driven[n];
    if (d === null) continue;
    const best = lead === null ? null : driven[lead];
    if (best === null || best === undefined || d.stepped.distance > best.stepped.distance) lead = n;
  }
  if (lead === null) return quiet({ ...state, phase: 'over' });
  const leader = driven[lead] as Driven;
  const others: HumanAt[] = [];
  for (const n of SEATS) {
    const d = driven[n];
    if (n === lead || d === null) continue;
    others.push({ distance: d.stepped.distance, x: d.stepped.x, speed: d.stepped.speed * d.pace });
  }
  const ctx: RivalContext = {
    seed: state.seed,
    curveScale: state.config.curveScale,
    rivalPace: state.config.rivalPace,
    game: leader.stepped,
    playerSpeed: leader.stepped.speed * leader.pace,
    time: state.time,
    raceDistance: state.raceDistance,
    ...(others.length > 0 ? { others } : {}),
  };

  // 3. A moved rival may bump a racing seat; seat 0 is checked first. One bump per rival per step.
  const moved = state.rivals.map((r) => {
    const next = stepRival(r, state.rivals, ctx, dt);
    for (const n of SEATS) {
      const d = driven[n];
      if (d === null) continue;
      const hit = bumpKart(next, d.stepped, events[n]);
      if (hit === null) continue;
      bumps[n] = hit.bump;
      return hit.rival;
    }
    return next;
  });

  // 4. Each racing seat: the line or the last candle, lap lines, the game handed on.
  const time = state.time + dt;
  const parts = SEATS.map((n) => {
    const s = seats[n];
    const d = driven[n];
    if (d === null) return null;
    const end = endOf(s.game, d.stepped, state.raceDistance, state.time, dt, d.candles);
    const lapped = lapsOf(s.lap, state.laps, state.lapLength, d.stepped.distance, end.phase, d.candles, time);
    const hand = handOn(d.stepped, s.game.nextObstacleId, s.field, lapped.candles, d.safe, end.phase);
    return { d, end, lapped, hand };
  });

  // 5. Places for every kart, then each racing seat's passes, laps and end, in the one-player order.
  const humans = SEATS.map((n) => {
    const p = parts[n];
    const s = seats[n];
    return p ? { distance: p.hand.game.distance, finishTime: p.end.finishTime } : { distance: s.game.distance, finishTime: s.finishTime };
  });
  const placed = placeAll(moved, humans);
  const next = SEATS.map((n): DuelSeat => {
    const s = seats[n];
    const p = parts[n];
    const position = placed.positions[n] as number;
    if (!p) return { ...s, position, events: [] };
    const list = events[n];
    placed.rivals.forEach((r, i) => {
      const old = state.rivals[i];
      if (old === undefined) return;
      const was = old.place < s.position;
      const now = r.place < position;
      if (was && !now) list.push({ type: 'overtake', rival: r.id, position });
      if (!was && now) list.push({ type: 'overtaken', rival: r.id, position });
    });
    const o = otherSeat(n);
    const was = seats[o].position < s.position;
    const now = (placed.positions[o] as number) < position;
    if (was && !now) list.push({ type: 'overtake', rival: state.guest.id, position });
    if (!was && now) list.push({ type: 'overtaken', rival: state.guest.id, position });

    const { d, end, lapped, hand } = p;
    const game = hand.game;
    list.push(...lapped.events);
    if (end.finishTime !== null) list.push({ type: 'finish', place: position, time: end.finishTime });
    if (end.phase === 'dnf') list.push({ type: 'gameover', score: game.score }, { type: 'dnf' });
    return {
      ...s,
      game,
      phase: end.phase,
      time,
      vx: (game.x - s.game.x) / dt,
      position,
      lap: lapped.lap,
      progress: Math.max(0, Math.min(1, game.distance / state.raceDistance)),
      finished: end.phase === 'finished',
      dnf: end.phase === 'dnf',
      finishTime: end.finishTime,
      finishPlace: end.phase === 'finished' ? position : null,
      drift: d.drift,
      boost: d.boost,
      bump: bumps[n],
      field: hand.field,
      clean: d.clean,
      pace: d.pace,
      displaySpeed: game.speed * d.pace,
      events: list,
    };
  });
  const seatsNext: [DuelSeat, DuelSeat] = [next[0] as DuelSeat, next[1] as DuelSeat];

  // 6. Over once both seats have stopped.
  return {
    ...state,
    phase: seatsNext.every(stopped) ? 'over' : 'racing',
    time,
    rivals: placed.rivals,
    seats: seatsNext,
  };
}

/**
 * Advance the two-player race by `dt` seconds. Input 0 drives seat 0, input 1 seat 1.
 * Pure: returns a new state, never touches its arguments. A seat that has finished or lost
 * its last candle stops; the other races on. Once both have stopped only `events` is cleared.
 */
export function stepDuel(state: DuelState, inputs: DuelInputs, dt: number): DuelState {
  const h = cleanDt(dt);
  if (h === 0 || state.phase === 'over') return quiet(state);
  if (state.phase === 'countdown') return duelCountdown(state, h);
  return duelRacing(state, [seatInput(inputs, 0), seatInput(inputs, 1)], h);
}

/** The other human as a rival kart, seen from `seat`. */
function guestRival(state: DuelState, other: DuelSeat): Rival {
  return {
    id: state.guest.id,
    kind: state.guest.kind,
    name: other.name,
    z: other.game.distance,
    x: other.game.x,
    vx: other.vx,
    speed: other.displaySpeed,
    lane: laneOf(other.game.x),
    place: other.position,
    pace: 1,
    wavePhase: 0,
    waveLength: PACE_WAVE_MIN,
    bump: other.bump.slow,
    finished: other.finished,
    finishTime: other.finishTime,
    seat: other.seat,
  };
}

/**
 * The race seen from one seat, in the one-player shape, so the one-player renderer and HUD can
 * draw each half of the screen. That seat's kart is the player; the other human is one more
 * rival with the guest racer's id and kind, its own name, its place and `seat` set.
 * The seat's game (road and hazards) is shared, not copied.
 */
export function seatView(state: DuelState, seat: Seat): RaceState {
  const n = cleanSeat(seat);
  const me = state.seats[n];
  const guest = guestRival(state, state.seats[otherSeat(n)]);
  const rivals = [...state.rivals, guest].sort((a, b) => a.id - b.id);
  return {
    seed: state.seed,
    config: { ...state.config, rivals: rivals.length },
    game: me.game,
    phase: me.phase,
    countdown: state.countdown,
    count: state.count,
    time: me.time,
    rivals,
    racers: state.racers,
    position: me.position,
    lap: me.lap,
    laps: state.laps,
    lapLength: state.lapLength,
    raceDistance: state.raceDistance,
    progress: me.progress,
    finished: me.finished,
    dnf: me.dnf,
    finishTime: me.finishTime,
    finishPlace: me.finishPlace,
    drift: me.drift,
    boost: me.boost,
    bump: me.bump,
    field: me.field,
    clean: me.clean,
    pace: me.pace,
    displaySpeed: me.displaySpeed,
    events: me.events,
  };
}

/** One results table for both halves: every kart in place order, each human marked with its seat. */
export function duelStandings(state: DuelState): readonly DuelStanding[] {
  const rows: DuelStanding[] = state.rivals.map((r) => ({
    place: r.place,
    racer: r.id,
    name: r.name,
    finishTime: r.finishTime,
    seat: null,
  }));
  for (const s of state.seats) {
    rows.push({ place: s.position, racer: 'player', name: s.name, finishTime: s.finishTime, seat: s.seat });
  }
  return rows.sort((a, b) => a.place - b.place);
}
