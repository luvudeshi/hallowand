// Every tunable number of Last Ride's race layer. Units: metres and seconds.
// Values and reasons are listed in .kiro/specs/last-ride-race/design.md.

import { ROAD_HALF_WIDTH } from './wrapped';

// Race shape
export const MAX_RIVALS = 7;
export const DEFAULT_LAPS = 3;
export const DEFAULT_LAP_LENGTH = 800;
export const DEFAULT_COUNTDOWN = 3;

// Drift and charge
export const DRIFT_STEER = 0.35;
export const DRIFT_STEER_BUTTON = 0.15;
export const DRIFT_MIN_SPEED = 12;
export const CHARGE_SECONDS = 1.8;
export const LANTERN_CHARGE = 0.15;

// Soul boost, by tier 0..3
export const BOOST_FACTOR: readonly [number, number, number, number] = [1, 1.2, 1.32, 1.45];
export const BOOST_SECONDS: readonly [number, number, number, number] = [0, 0.8, 1.3, 2];

// Rival karts
export const RIVAL_HALF_WIDTH = 0.7;
export const RIVAL_HALF_LENGTH = 1.2;
export const RIVAL_X_LIMIT = ROAD_HALF_WIDTH - RIVAL_HALF_WIDTH;
export const RIVAL_ACCEL = 11;
export const RIVAL_DECEL = 8;
export const RIVAL_LATERAL = 4;
export const RIVAL_STEER_GAIN = 3;

// Rival pace, as a share of the game's top speed
export const PACE_MIN = 0.955;
export const PACE_MAX = 1.025;
export const PACE_WAVE = 0.02;
export const PACE_WAVE_MIN = 160;
export const PACE_WAVE_MAX = 320;

// Rubber band
export const BAND_NEAR = 20;
export const BAND_FAR = 160;
export const BAND_SLOW = 0.14;
export const BAND_FAST = 0.12;

// Starting grid
export const GRID_FIRST = 6;
export const GRID_GAP = 5;

// Rival lanes
export const LANE_HOLD = 90;
export const AVOID_AHEAD = 30;
export const CLOSING_RANGE = 25;
export const ALONGSIDE = 6;
export const RIVAL_GAP = 10;
export const CURVE_LEAN = 1;

// Bumps
export const BUMP_NUDGE = 0.9;
export const BUMP_STEER = 0.6;
export const BUMP_PUSH_SECONDS = 0.25;
export const BUMP_PACE = 0.85;
export const BUMP_SECONDS = 0.6;
