// The message layer between phone and screen. Pure: no DOM, no network, no timers.
// Spec: .kiro/specs/kit-protocol/. Wire format: .kiro/steering/tech.md → Protocol.

import type { DisplayPatch, DisplaySpec, MotionFrame, PadLayout, ZoneSpec } from './types';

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

// ---------------------------------------------------------------------------
// decode
// ---------------------------------------------------------------------------

/** Internal. Thrown by the field readers, caught in `decode`, never escapes. */
class Malformed extends Error {
  constructor(readonly path: string, why: string) {
    super(`${path} ${why}`);
  }
}

type Obj = Record<string, unknown>;

function isObj(v: unknown): v is Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function obj(v: unknown, path: string): Obj {
  if (!isObj(v)) throw new Malformed(path, 'must be an object');
  return v;
}

function str(v: unknown, path: string): string {
  if (typeof v !== 'string') throw new Malformed(path, 'must be a string');
  return v;
}

function num(v: unknown, path: string): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new Malformed(path, 'must be a finite number');
  return v;
}

function bool(v: unknown, path: string): boolean {
  if (typeof v !== 'boolean') throw new Malformed(path, 'must be a boolean');
  return v;
}

function oneOf<T extends string>(v: unknown, path: string, allowed: readonly T[]): T {
  const hit = allowed.find((a) => a === v);
  if (hit === undefined) throw new Malformed(path, `must be one of ${allowed.join(', ')}`);
  return hit;
}

function arr(v: unknown, path: string): unknown[] {
  if (!Array.isArray(v)) throw new Malformed(path, 'must be an array');
  return v;
}

/** Reads `o[key]` if the key is present; an absent key gives `undefined`. */
function optional<T>(o: Obj, key: string, path: string, read: (v: unknown, p: string) => T): T | undefined {
  return Object.hasOwn(o, key) ? read(o[key], `${path}${key}`) : undefined;
}

function readFrame(v: unknown, path: string): MotionFrame {
  const o = obj(v, path);
  const seq = num(o.seq, `${path}.seq`);
  if (!Number.isSafeInteger(seq) || seq < 0) throw new Malformed(`${path}.seq`, 'must be a non-negative integer');
  const up = arr(o.up, `${path}.up`);
  if (up.length !== 3) throw new Malformed(`${path}.up`, 'must have three numbers');
  return {
    seq,
    t: num(o.t, `${path}.t`),
    alpha: num(o.alpha, `${path}.alpha`),
    beta: num(o.beta, `${path}.beta`),
    gamma: num(o.gamma, `${path}.gamma`),
    ax: num(o.ax, `${path}.ax`),
    ay: num(o.ay, `${path}.ay`),
    az: num(o.az, `${path}.az`),
    up: [num(up[0], `${path}.up[0]`), num(up[1], `${path}.up[1]`), num(up[2], `${path}.up[2]`)],
  };
}

const ORIENTATIONS = ['portrait', 'landscape'] as const;
const GESTURES = ['tilt', 'point', 'shake'] as const;
const THEMES = ['ember', 'spectral'] as const;
const AREAS = ['left', 'right', 'top', 'bottom', 'center', 'full'] as const;
const ZONE_MODES = ['tap', 'hold'] as const;
const DISPLAY_KINDS = ['text', 'number', 'meter', 'image', 'notes'] as const;
const PHASES = ['down', 'up', 'tap'] as const;

function readZoneSpec(v: unknown, path: string): ZoneSpec {
  const o = obj(v, path);
  return {
    id: str(o.id, `${path}.id`),
    label: str(o.label, `${path}.label`),
    area: oneOf(o.area, `${path}.area`, AREAS),
    mode: oneOf(o.mode, `${path}.mode`, ZONE_MODES),
  };
}

function readDisplaySpec(v: unknown, path: string): DisplaySpec {
  const o = obj(v, path);
  const label = optional(o, 'label', `${path}.`, str);
  const spec: DisplaySpec = { id: str(o.id, `${path}.id`), kind: oneOf(o.kind, `${path}.kind`, DISPLAY_KINDS) };
  if (label !== undefined) spec.label = label;
  return spec;
}

function readLayout(v: unknown, path: string): PadLayout {
  const o = obj(v, path);
  const layout: PadLayout = {
    orientation: oneOf(o.orientation, `${path}.orientation`, ORIENTATIONS),
    gestures: arr(o.gestures, `${path}.gestures`).map((g, i) => oneOf(g, `${path}.gestures[${i}]`, GESTURES)),
    zones: arr(o.zones, `${path}.zones`).map((z, i) => readZoneSpec(z, `${path}.zones[${i}]`)),
  };
  const title = optional(o, 'title', `${path}.`, str);
  const theme = optional(o, 'theme', `${path}.`, (x, p) => oneOf(x, p, THEMES));
  const display = optional(o, 'display', `${path}.`, (x, p) =>
    arr(x, p).map((d, i) => readDisplaySpec(d, `${p}[${i}]`)),
  );
  if (title !== undefined) layout.title = title;
  if (theme !== undefined) layout.theme = theme;
  if (display !== undefined) layout.display = display;
  return layout;
}

function readPatch(v: unknown, path: string): DisplayPatch {
  const o = obj(v, path);
  // fromEntries defines own properties, so a "__proto__" key cannot reach the prototype.
  return Object.fromEntries(
    Object.entries(o).map(([key, value]): [string, string | number] => {
      if (typeof value === 'string') return [key, value];
      return [key, num(value, `${path}.${key}`)];
    }),
  );
}

function readPattern(v: unknown, path: string): number | number[] {
  if (Array.isArray(v)) return v.map((n, i) => num(n, `${path}[${i}]`));
  return num(v, path);
}

function readVersion(v: unknown): typeof PROTOCOL_VERSION {
  if (v !== PROTOCOL_VERSION) throw new Malformed('v', 'must be a number');
  return PROTOCOL_VERSION;
}

function readMessage(kind: MessageKind, o: Obj): Message {
  switch (kind) {
    case 'hello': {
      const caps = obj(o.caps, 'caps');
      return {
        k: 'hello',
        v: readVersion(o.v),
        caps: { vibrate: bool(caps.vibrate, 'caps.vibrate'), motion: bool(caps.motion, 'caps.motion') },
      };
    }
    case 'motion':
      return { k: 'motion', frame: readFrame(o.frame, 'frame') };
    case 'zone':
      return { k: 'zone', id: str(o.id, 'id'), phase: oneOf(o.phase, 'phase', PHASES), t: num(o.t, 't') };
    case 'pong':
      return { k: 'pong', t: num(o.t, 't') };
    case 'welcome':
      return { k: 'welcome', v: readVersion(o.v), app: str(o.app, 'app'), layout: readLayout(o.layout, 'layout') };
    case 'layout':
      return { k: 'layout', layout: readLayout(o.layout, 'layout') };
    case 'display':
      return { k: 'display', patch: readPatch(o.patch, 'patch') };
    case 'vibrate':
      return { k: 'vibrate', pattern: readPattern(o.pattern, 'pattern') };
    case 'ping':
      return { k: 'ping', t: num(o.t, 't') };
    case 'bye': {
      const reason = optional(o, 'reason', '', str);
      return reason === undefined ? { k: 'bye' } : { k: 'bye', reason };
    }
  }
}

function isKind(v: unknown): v is MessageKind {
  return MESSAGE_KINDS.some((k) => k === v);
}

/**
 * Read a message from received text. Never throws: anything unusable becomes
 * `{ ok: false, reason }`. Unknown extra fields are dropped.
 */
export function decode(text: string): DecodeResult {
  if (typeof text !== 'string') return { ok: false, reason: 'not-json', detail: 'not a string' };
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'not-json' };
  }
  if (!isObj(value)) return { ok: false, reason: 'not-object' };
  const kind = value.k;
  if (!isKind(kind)) return { ok: false, reason: 'unknown-kind' };
  if ((kind === 'hello' || kind === 'welcome') && typeof value.v === 'number' && value.v !== PROTOCOL_VERSION) {
    return { ok: false, reason: 'wrong-version', detail: `v ${String(value.v)}` };
  }
  try {
    return { ok: true, msg: readMessage(kind, value) };
  } catch (e) {
    // Malformed is the expected case; anything else is a backstop for "never throws".
    return { ok: false, reason: 'malformed', detail: e instanceof Error ? e.message : 'unreadable' };
  }
}

/**
 * Motion is sent unreliably and may be dropped or reordered. Keep only frames
 * whose `seq` is greater than the last one accepted. Start from `NO_SEQ`, and
 * reset to `NO_SEQ` when a new `hello` arrives (a reconnected phone restarts at 0).
 * `NaN` compares false and so is always dropped.
 */
export function acceptMotion(lastSeq: number, frame: MotionFrame): { accept: boolean; lastSeq: number } {
  return frame.seq > lastSeq ? { accept: true, lastSeq: frame.seq } : { accept: false, lastSeq };
}
