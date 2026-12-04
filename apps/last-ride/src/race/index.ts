// Public API of Last Ride's kart race layer. The view imports from here only.
//
//   createRace(seed: number, config?: Partial<RaceConfig>): RaceState
//   stepRace(state: RaceState, input: RaceInput, dt: number): RaceState
//
// Read `state.events` for sounds and haptics (it also carries the wrapped game's events).
export { createRace, stepRace } from './race';
// Two players (#53):
//   createDuel(seed: number, config?: Partial<RaceConfig>): DuelState
//   stepDuel(state: DuelState, inputs: DuelInputs, dt: number): DuelState
//   seatView(state: DuelState, seat: Seat): RaceState   (draw each half with this)
//   duelStandings(state: DuelState): readonly DuelStanding[]
export { createDuel, duelStandings, seatView, stepDuel } from './duel';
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
  DuelInputs,
  DuelPhase,
  DuelSeat,
  DuelStanding,
  DuelState,
  FieldState,
  RaceConfig,
  RaceEvent,
  RaceInput,
  RaceOwnEvent,
  RacePhase,
  RaceState,
  Rival,
  RivalKind,
  Seat,
  Side,
  Standing,
  Tier,
} from './types';
