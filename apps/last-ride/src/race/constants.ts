// Every tunable number of Last Ride's race layer. Units: metres and seconds.
// Values and reasons are listed in .kiro/specs/last-ride-race/design.md.

import { LANE_WIDTH, ROAD_HALF_WIDTH } from './wrapped';

// Race shape
export const MAX_RIVALS = 7;
export const DEFAULT_LAPS = 3;
export const DEFAULT_LAP_LENGTH = 800;
export const DEFAULT_COUNTDOWN = 3;

// Fair play: the road, the safe time after a hit and candles coming back (see fair.ts)
export const CLEAR_START = 150; // metres with no hazard at the start
export const HAZARD_GAP = 60; // least metres between two hazards
export const HAZARD_LANE_GAP = 180; // least metres between two hazards in one lane
export const SAFE_SECONDS = 3; // safe time after a hit, so one cluster takes one candle
export const RELIGHT_METRES = 100; // clean metres that relight one candle
export const SPARE_LIVES = 8; // lent to the wrapped game for one step, so only the race ends it
export const KERB_MARGIN = 0.05; // metres the kerb keeps the kart inside the road edge

// Drift and charge
export const DRIFT_STEER = 0.6;
export const DRIFT_STEER_BUTTON = 0.45;
export const DRIFT_MIN_SPEED = 12;
export const CHARGE_SECONDS = 2.4;
export const LANTERN_CHARGE = 0.34; // one lantern is a tier 1 charge
export const START_CHARGE = 0.34; // every race starts with one small boost ready

// Soul boost, by tier 0..3
export const BOOST_FACTOR: readonly [number, number, number, number] = [1, 1.3, 1.4, 1.5];
export const BOOST_SECONDS: readonly [number, number, number, number] = [0, 1.5, 2.2, 3];

// Rival karts
export const RIVAL_HALF_WIDTH = 0.7;
export const RIVAL_HALF_LENGTH = 1.2;
export const RIVAL_X_LIMIT = ROAD_HALF_WIDTH - RIVAL_HALF_WIDTH;
export const RIVAL_ACCEL = 11;
export const RIVAL_DECEL = 8;
export const RIVAL_LATERAL = 4;
export const RIVAL_STEER_GAIN = 3;

// Rival pace, as a share of the game's top speed
export const PACE_MIN = 0.88;
export const PACE_MAX = 1.04;
export const PACE_WAVE = 0.02;
export const PACE_WAVE_MIN = 160;
export const PACE_WAVE_MAX = 320;

// Rubber band
export const BAND_NEAR = 20;
export const BAND_FAR = 160;
export const BAND_SLOW = 0.14;
export const BAND_FAST = 0.2;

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
export const BUMP_PACE = 0.9;
export const BUMP_SECONDS = 0.5;

// Feel (#61)
export const SPIN_SECONDS = 0.9; // a rammed rival spins once, this long
export const SPIN_PACE = 0.45; // share of its target speed while it spins
export const SPIN_DECEL = 16; // m/s² it slows at while it spins
export const STRAIGHT_CHARGE = 1; // a drift on the straight charges at the full rate (1 / CHARGE_SECONDS)
export const BEND_CHARGE = 1; // added share for a drift into a full bend: twice as fast
export const LANTERN_KICK_SECONDS = 0.7; // a lantern's small burst
export const BOOST_EASE_SECONDS = 0.4; // a burst eases out over its last this many seconds

// Two players (#53)
export const DUEL_RIVALS = 6; // rivals in a two-player race: eight karts in all
export const SEAT_NAMES: readonly [string, string] = ['Player 1', 'Player 2'];
export const SEAT_X: readonly [number, number] = [0, LANE_WIDTH]; // grid: seat 0 centre, seat 1 right lane, both at 0 m
