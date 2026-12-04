import { NO_BOOST, NO_DRIFT, addCharge, tickBoost, updateDrift, wantsDrift } from './boost';
import type { CleanInput } from './boost';
import {
  BUMP_NUDGE,
  BUMP_PACE,
  BUMP_PUSH_SECONDS,
  BUMP_SECONDS,
  BUMP_STEER,
  DEFAULT_COUNTDOWN,
  DEFAULT_LAPS,
  DEFAULT_LAP_LENGTH,
  LANTERN_CHARGE,
  MAX_RIVALS,
  RELIGHT_METRES,
  RIVAL_HALF_LENGTH,
  RIVAL_HALF_WIDTH,
  RIVAL_X_LIMIT,
  SAFE_SECONDS,
  SPARE_LIVES,
  START_CHARGE,
} from './constants';
import { EMPTY_FIELD, kerbSteer, thinField } from './fair';
import { stepRival } from './rivals';
import type { RivalContext } from './rivals';
import { createRivals } from './roster';
import { isAhead, withPlaces } from './standings';
import type { BumpState, RaceConfig, RaceEvent, RaceInput, RacePhase, RaceState, Side } from './types';
import { CURVE_PUSH, HEARSE_HALF_LENGTH, HEARSE_HALF_WIDTH, LIVES, MAX_DT, createGame, stepGame } from './wrapped';

const EPS = 1e-9;

function clampNumber(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

/** Fill in defaults and clamp every value to its range. Never throws. */
export function cleanConfig(config: Partial<RaceConfig> = {}): RaceConfig {
  return {
    laps: Math.floor(clampNumber(config.laps, DEFAULT_LAPS, 1, 9)),
    lapLength: clampNumber(config.lapLength, DEFAULT_LAP_LENGTH, 50, 20000),
    rivals: Math.floor(clampNumber(config.rivals, MAX_RIVALS, 0, MAX_RIVALS)),
    countdown: clampNumber(config.countdown, DEFAULT_COUNTDOWN, 0, 10),
    curveScale: clampNumber(config.curveScale, 1, 0, 1),
    autoDrift: config.autoDrift !== false,
    rivalPace: clampNumber(config.rivalPace, 1, 0.5, 1.5),
  };
}

function cleanDt(dt: unknown): number {
  if (typeof dt !== 'number' || !Number.isFinite(dt) || dt <= 0) return 0;
  return Math.min(dt, MAX_DT);
}

function cleanInput(input: RaceInput): CleanInput {
  const steer = typeof input.steer !== 'number' || Number.isNaN(input.steer) ? 0 : input.steer;
  return {
    steer: Math.max(-1, Math.min(1, steer)),
    gas: input.gas === true,
    brake: input.brake === true,
    drift: input.drift === true,
    shake: input.shake === true,
  };
}

/**
 * A new race: the wrapped game at its start with its hazards thinned, the rivals on the grid,
 * one small boost ready and the countdown running.
 */
export function createRace(seed: number, config: Partial<RaceConfig> = {}): RaceState {
  const clean = cleanConfig(config);
  const made = createGame(seed, { curveScale: clean.curveScale });
  const road = thinField(made.obstacles, 0, EMPTY_FIELD);
  const game = { ...made, obstacles: road.obstacles };
  const placed = withPlaces(createRivals(game.seed, clean.rivals), game.distance, null);
  const waiting = clean.countdown > 0;
  const count = Math.ceil(clean.countdown);
  return {
    seed: game.seed,
    config: clean,
    game,
    phase: waiting ? 'countdown' : 'racing',
    countdown: clean.countdown,
    count,
    time: 0,
    rivals: placed.rivals,
    racers: placed.rivals.length + 1,
    position: placed.position,
    lap: 1,
    laps: clean.laps,
    lapLength: clean.lapLength,
    raceDistance: clean.laps * clean.lapLength,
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
  };
}

/** Three, two, one, go. The wrapped game and the rivals do not move. */
function stepCountdown(state: RaceState, dt: number): RaceState {
  const left = state.countdown - dt;
  if (left <= EPS) {
    return { ...state, phase: 'racing', countdown: 0, count: 0, events: [{ type: 'go' }] };
  }
  const count = Math.ceil(left);
  const events: RaceEvent[] = count < state.count ? [{ type: 'countdown', count }] : [];
  return { ...state, countdown: left, count, events };
}

/** One step of the race itself. The order of the parts is the data flow in the spec's design.md. */
function stepRacing(state: RaceState, input: CleanInput, dt: number): RaceState {
  const events: RaceEvent[] = [];
  const before = state.game;

  // Drift and spending, from where the kart is now. A steer the kerb holds back is no drift.
  const bend = before.curvature * before.speed * before.speed * CURVE_PUSH;
  const held = { ...input, steer: kerbSteer(input.steer, before.x, bend, dt) };
  const want = wantsDrift(before, held, state.config.autoDrift);
  let { drift, boost } = updateDrift(state.drift, state.boost, want, input.shake, dt, events);

  // The wrapped game, stepped with a scaled dt: faster in a boost, slower just after a bump.
  // The kerb trims the steer, so steering alone never takes the kart off the road.
  const pace = boost.factor * (state.bump.slow > 0 ? BUMP_PACE : 1);
  const pushed = state.bump.pushTime > 0 ? state.bump.push * BUMP_STEER : 0;
  const steer = kerbSteer(Math.max(-1, Math.min(1, input.steer + pushed)), before.x, bend, dt * pace);
  // The game is lent spare lives for the step, so it never ends the race by itself.
  const lent = { ...before, lives: before.lives + SPARE_LIVES };
  const stepped = stepGame(lent, { steer, gas: input.gas, brake: input.brake }, dt * pace, state.raceDistance);

  // What the game reported: a lantern feeds the charge, a hit takes a candle, the charge,
  // the drift and the boost away, and starts the safe time.
  let candles = before.lives;
  let clean = state.clean + Math.max(0, stepped.game.distance - before.distance);
  let safe = stepped.game.invulnerable;
  for (const e of stepped.events) {
    if (e.type === 'gameover') continue; // the race says when it is over
    if (e.type !== 'hit') {
      events.push(e);
      if (e.type === 'lantern') boost = addCharge(boost, LANTERN_CHARGE, events);
      continue;
    }
    if (candles <= 0) continue;
    candles -= 1;
    clean = 0;
    safe = SAFE_SECONDS;
    events.push({ type: 'hit', obstacle: e.obstacle, lives: candles });
    if (drift.active) events.push({ type: 'drift-end' });
    if (boost.active) events.push({ type: 'boost-end' });
    drift = NO_DRIFT;
    boost = NO_BOOST;
  }
  // A clean stretch relights one candle.
  if (candles > 0 && candles < LIVES && clean >= RELIGHT_METRES) {
    candles += 1;
    clean = 0;
    events.push({ type: 'candle', lives: candles, source: 'clean' });
  }
  boost = tickBoost(boost, dt, events);
  const pushTime = Math.max(0, state.bump.pushTime - dt);
  let bump: BumpState = {
    slow: Math.max(0, state.bump.slow - dt),
    push: pushTime > 0 ? state.bump.push : 0,
    pushTime,
  };

  // The rivals, moved by the real dt.
  const ctx: RivalContext = {
    seed: state.seed,
    curveScale: state.config.curveScale,
    rivalPace: state.config.rivalPace,
    game: stepped.game,
    playerSpeed: stepped.game.speed * pace,
    time: state.time,
    raceDistance: state.raceDistance,
  };
  const moved = state.rivals.map((r) => {
    const next = stepRival(r, state.rivals, ctx, dt);
    // A bump is a shove, never a crash: both are nudged apart and lose a little pace.
    const touching =
      next.bump <= 0 &&
      Math.abs(next.z - stepped.game.distance) < HEARSE_HALF_LENGTH + RIVAL_HALF_LENGTH &&
      Math.abs(next.x - stepped.game.x) < HEARSE_HALF_WIDTH + RIVAL_HALF_WIDTH;
    if (!touching) return next;
    const px = stepped.game.x;
    const side: Side = next.x > px ? 1 : next.x < px ? -1 : next.id % 2 === 0 ? 1 : -1;
    events.push({ type: 'bump', rival: next.id, side });
    bump = { slow: BUMP_SECONDS, push: side === 1 ? -1 : 1, pushTime: BUMP_PUSH_SECONDS };
    const x = Math.max(-RIVAL_X_LIMIT, Math.min(RIVAL_X_LIMIT, next.x + side * BUMP_NUDGE));
    return { ...next, x, bump: BUMP_SECONDS };
  });

  // The line, or the last candle out.
  let phase: RacePhase = 'racing';
  let finishTime: number | null = null;
  if (stepped.game.distance >= state.raceDistance) {
    const driven = stepped.game.distance - before.distance;
    const part = driven > 0 ? Math.max(0, Math.min(1, (state.raceDistance - before.distance) / driven)) : 0;
    finishTime = state.time + part * dt;
    phase = 'finished';
  } else if (candles <= 0) {
    phase = 'dnf';
  }

  // Each lap line relights one candle.
  const time = state.time + dt;
  const lap = Math.max(state.lap, Math.min(state.laps, Math.floor(stepped.game.distance / state.lapLength) + 1));
  const laps: RaceEvent[] = [];
  for (let n = state.lap + 1; n <= lap; n += 1) {
    laps.push({ type: 'lap', lap: n, time });
    if (phase === 'racing' && candles < LIVES) {
      candles += 1;
      laps.push({ type: 'candle', lives: candles, source: 'lap' });
    }
  }

  // The game as the race hands it on: the real candles, the safe time, the thinned road.
  const road = thinField(stepped.game.obstacles, before.nextObstacleId, state.field);
  const game = {
    ...stepped.game,
    lives: Math.max(0, candles),
    invulnerable: safe,
    gameOver: phase === 'dnf',
    obstacles: road.obstacles,
  };

  // Places, and who passed whom.
  const placed = withPlaces(moved, game.distance, finishTime);
  placed.rivals.forEach((r, i) => {
    const old = state.rivals[i];
    if (old === undefined) return;
    const was = isAhead(old, before.distance, null);
    const now = isAhead(r, game.distance, finishTime);
    if (was && !now) events.push({ type: 'overtake', rival: r.id, position: placed.position });
    if (!was && now) events.push({ type: 'overtaken', rival: r.id, position: placed.position });
  });

  events.push(...laps);
  if (finishTime !== null) events.push({ type: 'finish', place: placed.position, time: finishTime });
  if (phase === 'dnf') events.push({ type: 'gameover', score: game.score }, { type: 'dnf' });

  return {
    ...state,
    game,
    phase,
    time,
    rivals: placed.rivals,
    position: placed.position,
    lap,
    progress: Math.max(0, Math.min(1, game.distance / state.raceDistance)),
    finished: phase === 'finished',
    dnf: phase === 'dnf',
    finishTime,
    finishPlace: phase === 'finished' ? placed.position : null,
    drift,
    boost,
    bump,
    field: road.field,
    clean,
    pace,
    displaySpeed: game.speed * pace,
    events,
  };
}

/**
 * Advance the race by `dt` seconds. Pure: returns a new state, never touches its arguments.
 * Once the race has ended the state no longer changes (only `events` is cleared).
 */
export function stepRace(state: RaceState, input: RaceInput, dt: number): RaceState {
  const h = cleanDt(dt);
  if (h === 0 || state.phase === 'finished' || state.phase === 'dnf') return { ...state, events: [] };
  if (state.phase === 'countdown') return stepCountdown(state, h);
  return stepRacing(state, cleanInput(input), h);
}
