// Public API of Last Ride's kart race layer. The view imports from here only.
//
//   createRace(seed: number, config?: Partial<RaceConfig>): RaceState
//   stepRace(state: RaceState, input: RaceInput, dt: number): RaceState
//
// Read `state.events` for sounds and haptics (it also carries the wrapped game's events).
export { createRace, stepRace } from './race';
export { autopilot } from './autopilot';
export type { DriverStyle } from './autopilot';
export { tierOf } from './boost';
export { standings } from './standings';
export { ROSTER } from './roster';
export * from './constants';
export type {
  BoostState,
  BumpState,
  DriftState,
  FieldState,
  RaceConfig,
  RaceEvent,
  RaceInput,
  RaceOwnEvent,
  RacePhase,
  RaceState,
  Rival,
  RivalKind,
  Side,
  Standing,
  Tier,
} from './types';
