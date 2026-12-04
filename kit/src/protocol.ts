// The message layer between phone and screen. Pure: no DOM, no network, no timers.
// Spec: .kiro/specs/kit-protocol/. Wire format: .kiro/steering/tech.md → Protocol.

import type { DisplayPatch, MotionFrame, PadLayout } from './types';

export const PROTOCOL_VERSION = 1;

/** Start value for `acceptMotion`. A first frame with seq 0 is accepted. */
export const NO_SEQ = -1;

export interface PhoneCaps {
  vibrate: boolean;
  motion: boolean;
}

// Phone → screen

export interface HelloMessage {
  k: 'hello';
  v: typeof PROTOCOL_VERSION;
  caps: PhoneCaps;
}

export interface MotionMessage {
  k: 'motion';
  frame: MotionFrame;
}

export interface ZoneMessage {
  k: 'zone';
  id: string;
  phase: 'down' | 'up' | 'tap';
  t: number;
}

export interface PongMessage {
  k: 'pong';
  t: number;
}

// Screen → phone

export interface WelcomeMessage {
  k: 'welcome';
  v: typeof PROTOCOL_VERSION;
  app: string;
  layout: PadLayout;
}

export interface LayoutMessage {
  k: 'layout';
  layout: PadLayout;
}

export interface DisplayMessage {
  k: 'display';
  patch: DisplayPatch;
}

export interface VibrateMessage {
  k: 'vibrate';
  pattern: number | number[];
}

export interface PingMessage {
  k: 'ping';
  t: number;
}

export interface ByeMessage {
  k: 'bye';
  reason?: string;
}

export type PhoneMessage = HelloMessage | MotionMessage | ZoneMessage | PongMessage;
export type ScreenMessage =
  | WelcomeMessage
  | LayoutMessage
  | DisplayMessage
  | VibrateMessage
  | PingMessage
  | ByeMessage;
export type Message = PhoneMessage | ScreenMessage;
export type MessageKind = Message['k'];

export const MESSAGE_KINDS: readonly MessageKind[] = [
  'hello',
  'motion',
  'zone',
  'pong',
  'welcome',
  'layout',
  'display',
  'vibrate',
  'ping',
  'bye',
];

export type DecodeReason =
  | 'not-json'
  | 'not-object'
  | 'unknown-kind'
  | 'wrong-version'
  | 'malformed';

export type DecodeResult =
  | { ok: true; msg: Message }
  | { ok: false; reason: DecodeReason; detail?: string };

/** Turn a message into the text sent over a `Channel`. */
export function encode(msg: Message): string {
  return JSON.stringify(msg);
}
