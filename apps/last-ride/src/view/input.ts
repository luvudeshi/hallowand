// Input mapping: what the keys mean, what the pad said, and how the two become
// one RideInput. Pure, so it runs in Node.

import { clamp, finite } from './ride';
import type { RideInput } from './ride';

export interface Keys {
  left: boolean;
  right: boolean;
  gas: boolean;
  brake: boolean;
}

export const NO_KEYS: Keys = { left: false, right: false, gas: false, brake: false };

export type DriveKey = keyof Keys;
export type KeyCommand = DriveKey | 'boost' | 'boost-space' | 'pause' | 'start' | 'restart' | 'mute';

const KEY_MAP: Readonly<Record<string, KeyCommand>> = {
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  ArrowUp: 'gas',
  KeyW: 'gas',
  ArrowDown: 'brake',
  KeyS: 'brake',
  ShiftLeft: 'boost',
  ShiftRight: 'boost',
  Space: 'boost-space', // only used while no pad is connected: the virtual phone owns Space
  KeyP: 'pause',
  Escape: 'pause',
  Enter: 'start',
  NumpadEnter: 'start',
  KeyR: 'restart', // ride again, at any time
  KeyM: 'mute',
};

/** What a `KeyboardEvent.code` means to the game, or null. */
export function commandFor(code: string): KeyCommand | null {
  return Object.prototype.hasOwnProperty.call(KEY_MAP, code) ? (KEY_MAP[code] ?? null) : null;
}

function isDriveKey(command: KeyCommand | null): command is DriveKey {
  return command === 'left' || command === 'right' || command === 'gas' || command === 'brake';
}

/** The keys after a press (`down`) or a release of `code`. Other codes change nothing. */
export function applyKey(keys: Keys, code: string, down: boolean): Keys {
  const command = commandFor(code);
  if (!isDriveKey(command) || keys[command] === down) return keys;
  return { ...keys, [command]: down };
}

const STEER_IN = 5; // per second, towards a held key
const STEER_OUT = 8; // per second, back to the middle

/** Ease the keyboard steering towards what the keys ask for, so a tap is a nudge. */
export function easeSteer(current: number, keys: Keys, dt: number): number {
  const now = clamp(finite(current), -1, 1);
  const target = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  const h = clamp(finite(dt), 0, 0.25);
  const rate = target === 0 ? STEER_OUT : STEER_IN;
  const delta = clamp(target - now, -rate * h, rate * h);
  return clamp(now + delta, -1, 1);
}

export interface PadInput {
  steer: number;
  gas: boolean;
  brake: boolean;
}

export const NO_PAD: PadInput = { steer: 0, gas: false, brake: false };

export type PadSignal =
  | { type: 'tilt'; steer: number }
  | { type: 'zone'; id: string; phase: 'down' | 'up' | 'tap' }
  | { type: 'status'; status: string };

/** The pad input after one signal. A pad that is not connected holds nothing down. */
export function reducePad(pad: PadInput, signal: PadSignal): PadInput {
  switch (signal.type) {
    case 'tilt':
      return { ...pad, steer: clamp(finite(signal.steer), -1, 1) };
    case 'zone': {
      if (signal.phase === 'tap') return pad;
      const held = signal.phase === 'down';
      if (signal.id === 'gas') return { ...pad, gas: held };
      if (signal.id === 'brake') return { ...pad, brake: held };
      return pad;
    }
    case 'status':
      return signal.status === 'connected' ? pad : NO_PAD;
  }
}

/** Keyboard and pad together: steering is added and clamped, the rest is either-or. */
export function mergeInput(keySteer: number, keys: Keys, pad: PadInput | null, boost: boolean): RideInput {
  const padSteer = pad ? finite(pad.steer) : 0;
  return {
    steer: clamp(clamp(finite(keySteer), -1, 1) + clamp(padSteer, -1, 1), -1, 1),
    gas: keys.gas === true || pad?.gas === true,
    brake: keys.brake === true || pad?.brake === true,
    boost: boost === true,
  };
}
