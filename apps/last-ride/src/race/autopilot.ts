// A scripted driver. Pure: the input it gives depends only on the state it is shown.
// The tests use it to drive whole races, and the view can use it for a demo lap.

import { DRIFT_MIN_SPEED, DRIFT_STEER } from './constants';
import { laneX } from './roster';
import type { RaceInput, RaceState } from './types';
import { CURVE_PUSH, GHOST_LIMIT, HEARSE_HALF_WIDTH, LATERAL_SPEED } from './wrapped';
import type { Obstacle } from './wrapped';

/**
 * 'steady' dodges, steers gently and never shakes.
 * 'bold' also takes its lane changes hard enough to drift, hunts lanterns and shakes to boost.
 */
export type DriverStyle = 'steady' | 'bold';

const LOOK_SECONDS = 1.8; // how far ahead the driver reads the road
const LOOK_MIN = 30; // metres
const HAZARD_REACH = HEARSE_HALF_WIDTH + 0.8 + 0.35; // centre to centre metres that count as too close
const PASSING = 3.2; // metres before and after an obstacle's centre in which the kart can touch it
const RIVAL_CLEAR_AHEAD = 14; // metres
const RIVAL_CLEAR_BEHIND = 4; // metres
const GENTLE = 0.5; // steer of an easy lane change
const FULL = 1; // steer of an emergency lane change

/** Where a hazard will be, sideways, in `t` seconds. Ghosts drift and bounce off their limit. */
function hazardX(o: Obstacle, t: number): number {
  if (o.vx === 0) return o.x;
  let x = o.x + o.vx * t;
  if (x > GHOST_LIMIT) x = 2 * GHOST_LIMIT - x;
  else if (x < -GHOST_LIMIT) x = -2 * GHOST_LIMIT - x;
  return x;
}

/** The input a scripted driver would give for this state. */
export function autopilot(state: RaceState, style: DriverStyle = 'bold'): RaceInput {
  const game = state.game;
  const speed = Math.max(game.speed, 6);
  const look = Math.max(LOOK_MIN, game.speed * LOOK_SECONDS);
  const hard = style === 'bold' && game.speed >= DRIFT_MIN_SPEED ? DRIFT_STEER + 0.05 : GENTLE;

  // Try every lane at an easy and at a full steer. For each plan, follow the kart sideways
  // and see whether it would meet a hazard on the way. Lanterns pull a bold driver in.
  let bestLane = 1;
  let bestSteer = hard;
  let bestCost = Infinity;
  for (let lane = 0; lane < 3; lane += 1) {
    const target = laneX(lane);
    const offset = target - game.x;
    for (const effort of [hard, FULL]) {
      const sideways = effort * LATERAL_SPEED * 0.85; // a little slack for the road's push
      let cost = Math.abs(offset) * 0.15 + (effort === FULL ? 0.6 : 0);
      for (const o of game.obstacles) {
        const ahead = o.z - game.distance;
        if (o.spent || ahead < -PASSING || ahead > look) continue;
        // The kart is beside the obstacle from a little before its centre to a little after.
        let gap = Infinity;
        for (const edge of [-PASSING, 0, PASSING]) {
          const t = Math.max(0, ahead + edge) / speed;
          const myX = game.x + Math.sign(offset) * Math.min(Math.abs(offset), sideways * t);
          gap = Math.min(gap, Math.abs(hazardX(o, t) - myX));
        }
        if (o.kind === 'lantern') {
          if (style === 'bold' && gap < 1.2) cost -= 1.5;
        } else if (gap < HAZARD_REACH + (o.vx === 0 ? 0 : 0.5)) {
          cost += 10 + (look - ahead) / look;
        }
      }
      for (const r of state.rivals) {
        // Do not drive into the back of a rival, or into one alongside.
        const ahead = r.z - game.distance;
        if (ahead > -RIVAL_CLEAR_BEHIND && ahead < RIVAL_CLEAR_AHEAD && Math.abs(r.x - target) < 1.8) cost += 4;
      }
      if (cost < bestCost) {
        bestLane = lane;
        bestSteer = effort;
        bestCost = cost;
      }
    }
  }

  // Steer for that lane, leaning into the bend so the road's push does not win.
  const offset = laneX(bestLane) - game.x;
  const hold = (game.curvature * game.speed * game.speed * CURVE_PUSH) / LATERAL_SPEED;
  let steer: number;
  if (Math.abs(offset) > 0.4) steer = Math.sign(offset) * bestSteer + (bestSteer === FULL ? 0 : hold * 0.5);
  else steer = offset * 0.8 + hold;
  steer = Math.max(-1, Math.min(1, steer));

  return {
    steer,
    gas: true,
    brake: false,
    shake: style === 'bold' && state.boost.tier >= 1 && !state.boost.active,
  };
}
