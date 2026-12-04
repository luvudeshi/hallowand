// Every tunable number of Last Ride's game logic. Units: metres and seconds.
// Values and reasons are listed in .kiro/specs/last-ride-logic/design.md.

// Road and hearse
export const LANE_COUNT = 3;
export const LANE_WIDTH = 3;
export const ROAD_HALF_WIDTH = (LANE_COUNT * LANE_WIDTH) / 2;
export const SHOULDER_MARGIN = 1.5;
export const X_LIMIT = ROAD_HALF_WIDTH + SHOULDER_MARGIN;
export const HEARSE_HALF_WIDTH = 0.9;
export const HEARSE_HALF_LENGTH = 2;

// Stepping
export const MAX_DT = 0.1;

// Steering and curves
export const LATERAL_SPEED = 7;
export const CURVE_MAX = 0.6;
export const CURVE_WAVELENGTH = 120;
export const CURVE_RAMP = 100;
export const CURVE_PUSH = 0.003;
export const CURVE_MAX_SLOPE = 0.025;

// Speed
export const ACCEL = 12;
export const DRAG = 3;
export const BRAKE = 26;
export const TOP_SPEED_BASE = 22;
export const TOP_SPEED_GAIN = 0.005;
export const TOP_SPEED_CAP = 45;
export const OFFROAD_MAX_SPEED = 8;
export const OFFROAD_DECEL = 30;

// Lives and score
export const LIVES = 3;
export const INVULN_SECONDS = 1.5;
export const HIT_SPEED_FACTOR = 0.5;
export const LANTERN_SCORE = 50;

// World generation
export const FIRST_SPAWN_Z = 60;
export const SPAWN_AHEAD = 160;
export const CULL_BEHIND = 10;
export const BASE_SPACING = 48;
export const SPACING_SHRINK = 0.004;
export const MIN_SPACING = 24;
export const SPACING_JITTER = 0.25;

// Ghosts
export const GHOST_LIMIT = 4;
export const GHOST_MIN_SPEED = 1.5;
export const GHOST_MAX_SPEED = 3;
export const GHOST_ACTIVE_RANGE = 70;
