import {
  BOOST_FACTOR,
  DEFAULT_COUNTDOWN,
  DEFAULT_LAPS,
  DEFAULT_LAP_LENGTH,
  MAX_RIVALS,
} from './constants';
import { createRivals } from './roster';
import { withPlaces } from './standings';
import type { RaceConfig, RaceEvent, RaceInput, RaceState } from './types';
import { MAX_DT, createGame } from './wrapped';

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

/** A new race: the wrapped game at its start, the rivals on the grid, the countdown running. */
export function createRace(seed: number, config: Partial<RaceConfig> = {}): RaceState {
  const clean = cleanConfig(config);
  const game = createGame(seed, { curveScale: clean.curveScale });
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
    drift: { active: false, direction: 0, time: 0 },
    boost: { charge: 0, tier: 0, active: false, activeTier: 0, remaining: 0, factor: BOOST_FACTOR[0] },
    bump: { slow: 0, push: 0, pushTime: 0 },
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

/**
 * Advance the race by `dt` seconds. Pure: returns a new state, never touches its arguments.
 * Once the race has ended the state no longer changes (only `events` is cleared).
 */
export function stepRace(state: RaceState, _input: RaceInput, dt: number): RaceState {
  const h = cleanDt(dt);
  if (h === 0 || state.phase === 'finished' || state.phase === 'dnf') return { ...state, events: [] };
  if (state.phase === 'countdown') return stepCountdown(state, h);
  // The racing step (drift, boost, rivals, places, laps) is task 5 of the spec.
  return { ...state, time: state.time + h, events: [] };
}
