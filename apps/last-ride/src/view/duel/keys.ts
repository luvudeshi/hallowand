// Keys for two players on one keyboard. Pure.
// Player 1 (seat 0): W A S D, Space to boost. Player 2 (seat 1): the arrow keys, Enter to boost.
// No code belongs to both seats.

import type { Seat } from '../../race';
import { NO_KEYS } from '../input';
import type { Keys } from '../input';

export type SeatCommand = 'left' | 'right' | 'gas' | 'brake' | 'boost';

export interface SeatKey {
  readonly seat: Seat;
  readonly command: SeatCommand;
}

const SEAT_KEY_MAP: Readonly<Record<string, SeatKey>> = {
  KeyA: { seat: 0, command: 'left' },
  KeyD: { seat: 0, command: 'right' },
  KeyW: { seat: 0, command: 'gas' },
  KeyS: { seat: 0, command: 'brake' },
  Space: { seat: 0, command: 'boost' },
  ArrowLeft: { seat: 1, command: 'left' },
  ArrowRight: { seat: 1, command: 'right' },
  ArrowUp: { seat: 1, command: 'gas' },
  ArrowDown: { seat: 1, command: 'brake' },
  Enter: { seat: 1, command: 'boost' },
  NumpadEnter: { seat: 1, command: 'boost' },
};

/** Every code that drives a seat, for tests and for the keys written on the pairing screen. */
export const SEAT_CODES: readonly string[] = Object.keys(SEAT_KEY_MAP);

/** Which seat and command a `KeyboardEvent.code` belongs to, or null. */
export function seatKeyFor(code: string): SeatKey | null {
  return Object.prototype.hasOwnProperty.call(SEAT_KEY_MAP, code) ? (SEAT_KEY_MAP[code] ?? null) : null;
}

export type SeatKeys = readonly [Keys, Keys];

export const NO_SEAT_KEYS: SeatKeys = [NO_KEYS, NO_KEYS];

/** Both seats' held keys after a press (`down`) or release of `code`. Boost is not held; see seatKeyFor. */
export function applySeatKey(keys: SeatKeys, code: string, down: boolean): SeatKeys {
  const key = seatKeyFor(code);
  if (!key || key.command === 'boost') return keys;
  const mine = keys[key.seat];
  if (mine[key.command] === down) return keys;
  const next: Keys = { ...mine, [key.command]: down };
  return key.seat === 0 ? [next, keys[1]] : [keys[0], next];
}
