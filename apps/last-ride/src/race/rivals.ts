// How a rival drives: its speed (pace profile and rubber band), the lane it picks,
// and its sideways movement. Rivals never leave the road.

import {
  ALONGSIDE,
  AVOID_AHEAD,
  BAND_FAR,
  BAND_FAST,
  BAND_NEAR,
  BAND_SLOW,
  BUMP_PACE,
  CLOSING_RANGE,
  CURVE_LEAN,
  LANE_HOLD,
  PACE_WAVE,
  RIVAL_ACCEL,
  RIVAL_DECEL,
  RIVAL_GAP,
  RIVAL_HALF_WIDTH,
  RIVAL_LATERAL,
  RIVAL_STEER_GAIN,
  RIVAL_X_LIMIT,
  SPIN_DECEL,
  SPIN_PACE,
} from './constants';
import { hash3 } from './rng';
import { laneX } from './roster';
import type { Rival } from './types';
import { LANE_WIDTH, curvatureAt, maxSpeedAt } from './wrapped';
import type { GameState } from './wrapped';

type Lane = 0 | 1 | 2;
const LANES: readonly Lane[] = [0, 1, 2];

// Lane costs: see "Rival lane choice" in the spec's design.md.
const COST_NOT_WISHED = 1;
const COST_PER_LANE_MOVED = 0.4;
const COST_HAZARD = 6;
const COST_RIVAL = 3;
const COST_PLAYER = 12;
const HAZARD_HALF_WIDTH = 0.9; // a little wider than the widest hazard (0.8)

/** What a rival needs to know about the rest of the race for one step. */
export interface RivalContext {
  readonly seed: number;
  readonly curveScale: number;
  readonly rivalPace: number;
  readonly game: GameState; // the player's game after this step
  readonly playerSpeed: number; // m/s, with the boost counted in
  readonly time: number; // race clock before this step
  readonly raceDistance: number;
  readonly others?: readonly HumanAt[]; // two players: the other human still racing, if any
}

/** Where a human kart is, for a rival making room. */
export interface HumanAt {
  readonly distance: number;
  readonly x: number;
  readonly speed: number; // m/s, with the boost counted in
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * The rubber band. `gap` is the rival's z minus the player's distance.
 * 1 within BAND_NEAR. Further ahead the rival eases off (down to 1 - BAND_SLOW at BAND_FAR);
 * further behind it pushes (up to 1 + BAND_FAST at BAND_FAR).
 */
export function rubberBand(gap: number): number {
  if (!Number.isFinite(gap)) return gap > 0 ? 1 - BAND_SLOW : gap < 0 ? 1 + BAND_FAST : 1;
  const t = clamp((Math.abs(gap) - BAND_NEAR) / (BAND_FAR - BAND_NEAR), 0, 1);
  return gap > 0 ? 1 - BAND_SLOW * t : 1 + BAND_FAST * t;
}

/** The rival's own pace at road position `z`: its base pace with a slow wave on top. */
export function paceAt(rival: Rival, z: number): number {
  return rival.pace * (1 + PACE_WAVE * Math.sin(rival.wavePhase + (2 * Math.PI * z) / rival.waveLength));
}

/** The speed the rival is aiming for, in m/s. Never negative. */
export function targetSpeed(rival: Rival, playerDistance: number, rivalPace: number): number {
  const band = rubberBand(rival.z - playerDistance);
  const bumped = rival.bump > 0 ? BUMP_PACE : 1;
  return Math.max(0, maxSpeedAt(rival.z) * paceAt(rival, rival.z) * rivalPace * band * bumped);
}

/** The lane the seed would like this rival in at road position `z`. Changes every LANE_HOLD metres. */
export function wishedLane(seed: number, id: number, z: number): Lane {
  const pick = Math.floor(hash3(seed, id + 1, Math.floor(z / LANE_HOLD)) * 3);
  return pick <= 0 ? 0 : pick >= 2 ? 2 : 1;
}

function hazardAhead(rival: Rival, x: number, game: GameState): boolean {
  for (const o of game.obstacles) {
    if (o.kind === 'lantern' || o.spent) continue;
    if (o.z < rival.z - 1 || o.z > rival.z + AVOID_AHEAD) continue;
    if (Math.abs(o.x - x) < HAZARD_HALF_WIDTH + RIVAL_HALF_WIDTH) return true;
  }
  return false;
}

function slowerRivalAhead(rival: Rival, lane: Lane, all: readonly Rival[]): boolean {
  for (const other of all) {
    if (other.id === rival.id || other.lane !== lane) continue;
    const ahead = other.z - rival.z;
    if (ahead > 0 && ahead < RIVAL_GAP && other.speed <= rival.speed) return true;
  }
  return false;
}

function playerInTheWay(rival: Rival, x: number, game: HumanAt, playerSpeed: number): boolean {
  if (Math.abs(x - game.x) >= LANE_WIDTH * 0.75) return false;
  const playerAhead = game.distance - rival.z;
  const closing = playerAhead > 0 && playerAhead < CLOSING_RANGE && rival.speed > playerSpeed;
  return closing || Math.abs(playerAhead) < ALONGSIDE;
}

/**
 * Pick the cheapest lane. Ties go to the current lane, then to the lower index.
 * `others` are more human karts to make room for (two players); a lane costs the same
 * whichever human is in it.
 */
export function chooseLane(
  rival: Rival,
  all: readonly Rival[],
  game: GameState,
  playerSpeed: number,
  seed: number,
  others: readonly HumanAt[] = [],
): Lane {
  const wished = wishedLane(seed, rival.id, rival.z);
  let best: Lane = rival.lane;
  let bestCost = Infinity;
  for (const lane of LANES) {
    const x = laneX(lane);
    let cost = lane === wished ? 0 : COST_NOT_WISHED;
    cost += Math.abs(lane - rival.lane) * COST_PER_LANE_MOVED;
    if (hazardAhead(rival, x, game)) cost += COST_HAZARD;
    if (slowerRivalAhead(rival, lane, all)) cost += COST_RIVAL;
    if (playerInTheWay(rival, x, game, playerSpeed) || others.some((h) => playerInTheWay(rival, x, h, h.speed))) {
      cost += COST_PLAYER;
    }
    if (cost < bestCost - 1e-9 || (Math.abs(cost - bestCost) <= 1e-9 && lane === rival.lane)) {
      best = lane;
      bestCost = cost;
    }
  }
  return best;
}

/** Move one rival by `dt` seconds. `all` is every rival as it was before this step. */
export function stepRival(rival: Rival, all: readonly Rival[], ctx: RivalContext, dt: number): Rival {
  // A spinning rival (#61) keeps its lane and its line, aims for a much lower speed and brakes hard.
  const spinning = (rival.spin ?? 0) > 0;

  // Sideways: steer for the lane's line, which leans to the outside of a bend.
  const lane = spinning ? rival.lane : chooseLane(rival, all, ctx.game, ctx.playerSpeed, ctx.seed, ctx.others);
  const lean = curvatureAt(ctx.seed, rival.z, ctx.curveScale) * CURVE_LEAN;
  const line = clamp(laneX(lane) - lean, -RIVAL_X_LIMIT, RIVAL_X_LIMIT);
  const vx = spinning ? 0 : clamp((line - rival.x) * RIVAL_STEER_GAIN, -RIVAL_LATERAL, RIVAL_LATERAL);
  const x = clamp(rival.x + vx * dt, -RIVAL_X_LIMIT, RIVAL_X_LIMIT);

  // Forwards: move towards the target speed.
  const target = targetSpeed(rival, ctx.game.distance, ctx.rivalPace) * (spinning ? SPIN_PACE : 1);
  const speed =
    target >= rival.speed
      ? Math.min(target, rival.speed + RIVAL_ACCEL * dt)
      : Math.max(target, rival.speed - (spinning ? SPIN_DECEL : RIVAL_DECEL) * dt);
  const z = rival.z + ((rival.speed + speed) / 2) * dt;

  // The line: note when it was crossed, inside this step.
  let finishTime = rival.finishTime;
  if (finishTime === null && z >= ctx.raceDistance) {
    const moved = z - rival.z;
    const part = moved > 0 ? clamp((ctx.raceDistance - rival.z) / moved, 0, 1) : 0;
    finishTime = ctx.time + part * dt;
  }

  return {
    ...rival,
    z,
    x,
    vx,
    speed,
    lane,
    bump: Math.max(0, rival.bump - dt),
    ...(rival.spin === undefined ? {} : { spin: Math.max(0, rival.spin - dt) }),
    finished: finishTime !== null,
    finishTime,
  };
}
