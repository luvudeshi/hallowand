// The screen side of the protocol as a reducer: (state, input) → [state, effects].
// Pure: it never touches a channel, a timer or the DOM. The driver in connect.ts feeds it
// what happened and carries out the effects it returns.
// Spec: .kiro/specs/kit-screen/ (requirements 4 to 8; properties 1 to 9).

import {
  NO_SEQ,
  PROTOCOL_VERSION,
  acceptMotion,
  decode,
  encode,
  type PhoneCaps,
  type ScreenMessage,
  type ZoneMessage,
} from '../protocol';
import type { DisplayPatch, MotionFrame, PadEvents, PadLayout, PadStatus, Tuning } from '../types';
import { calibratePipeline, freshPipeline, pipelineStep, uncalibrate, type PipelineState } from './pipeline';

/** `pairing`: no phone has said hello yet. `ended`: Pad.close() was called. */
export type SessionStatus = 'pairing' | 'connected' | 'reconnecting' | 'closed' | 'ended';

export type SessionInput =
  /** A channel is open. No hello yet. */
  | { type: 'opened' }
  /** Text arrived on the channel. */
  | { type: 'text'; data: string }
  /** The channel closed. */
  | { type: 'dropped' }
  /** The reconnect schedule ran out. */
  | { type: 'gave-up' }
  /** Sent by the driver every PING_EVERY_MS. */
  | { type: 'tick' }
  | { type: 'layout'; layout: PadLayout }
  | { type: 'display'; patch: DisplayPatch }
  | { type: 'vibrate'; pattern: number | number[] }
  /** `frame` is the pose to treat as neutral. Without it the latest accepted frame is used. */
  | { type: 'recenter'; frame?: MotionFrame }
  | { type: 'close' };

export type SessionEffect =
  | { type: 'send'; msg: ScreenMessage }
  | { type: 'emit'; event: 'tilt'; payload: PadEvents['tilt'] }
  | { type: 'emit'; event: 'point'; payload: PadEvents['point'] }
  | { type: 'emit'; event: 'shake'; payload: PadEvents['shake'] }
  | { type: 'emit'; event: 'zone'; payload: PadEvents['zone'] }
  | { type: 'emit'; event: 'status'; payload: PadStatus }
  | { type: 'emit'; event: 'raw'; payload: MotionFrame }
  /** A hello was accepted. The driver resolves connect() and lifts the overlay. */
  | { type: 'greeted' }
  /** The driver closes the channel. */
  | { type: 'hangup' };

export interface SessionState {
  readonly app: string;
  readonly layout: PadLayout;
  readonly tuning: Tuning;
  readonly status: SessionStatus;
  /** A channel is open. */
  readonly linked: boolean;
  /** A hello was accepted on it. */
  readonly greeted: boolean;
  readonly caps: PhoneCaps;
  readonly lastSeq: number;
  readonly lastFrame: MotionFrame | null;
  /** Latest phone time seen. Used as `t` for zone ups the screen makes up itself. */
  readonly lastT: number;
  readonly pipeline: PipelineState;
  /** Hold zones that are down, oldest first. */
  readonly held: readonly string[];
  /** Display values the app has set, so a phone that reconnects gets them again. */
  readonly shown: DisplayPatch;
  /** Pings sent since anything was heard from the phone. */
  readonly unanswered: number;
  /** A pong was heard on this channel, so silence means something. */
  readonly ponged: boolean;
}

export const PING_EVERY_MS = 2000;
export const MAX_UNANSWERED = 3;

const NO_CAPS: PhoneCaps = { vibrate: false, motion: false };

/**
 * A clean copy of a layout, or null if it is not one. Going through the protocol's own
 * decoder means a layout the screen accepts is always one the phone can read, and a later
 * change to the app's object cannot reach the session.
 */
export function checkLayout(layout: unknown): PadLayout | null {
  let text: string;
  try {
    text = JSON.stringify({ k: 'layout', layout });
  } catch {
    return null;
  }
  const result = decode(text);
  return result.ok && result.msg.k === 'layout' ? result.msg.layout : null;
}

export function createSession(init: { app: string; layout: PadLayout; tuning: Tuning }): SessionState {
  return {
    app: init.app,
    layout: init.layout,
    tuning: init.tuning,
    status: 'pairing',
    linked: false,
    greeted: false,
    caps: NO_CAPS,
    lastSeq: NO_SEQ,
    lastFrame: null,
    lastT: 0,
    pipeline: freshPipeline(init.layout),
    held: [],
    shown: {},
    unanswered: 0,
    ponged: false,
  };
}

/** What `Pad.status` reads. Before the first hello there is no Pad, so `pairing` never shows. */
export function padStatus(state: SessionState): PadStatus {
  if (state.status === 'connected') return 'connected';
  return state.status === 'closed' || state.status === 'ended' ? 'closed' : 'reconnecting';
}

function releaseHeld(state: SessionState, effects: SessionEffect[]): SessionState {
  if (state.held.length === 0) return state;
  for (const id of state.held) effects.push({ type: 'emit', event: 'zone', payload: { id, phase: 'up', t: state.lastT } });
  return { ...state, held: [] };
}

function setStatus(state: SessionState, status: SessionStatus, effects: SessionEffect[]): SessionState {
  if (state.status === status) return state;
  const next = { ...state, status };
  // `pairing` and `reconnecting` both read as 'reconnecting' from outside, and so do
  // `closed` and `ended` as 'closed'. Emit only when the outside value changes.
  if (state.status === 'pairing' ? status !== 'reconnecting' : padStatus(state) !== padStatus(next)) {
    effects.push({ type: 'emit', event: 'status', payload: padStatus(next) });
  }
  return next;
}

function unlink(state: SessionState, effects: SessionEffect[]): SessionState {
  let next = releaseHeld(state, effects);
  if (next.status === 'connected') next = setStatus(next, 'reconnecting', effects);
  return { ...next, linked: false, greeted: false, ponged: false, unanswered: 0 };
}

function isPatchValue(value: unknown): value is string | number {
  return typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value));
}

function isPattern(pattern: unknown): pattern is number | number[] {
  const ok = (n: unknown): boolean => typeof n === 'number' && Number.isFinite(n) && n >= 0;
  return Array.isArray(pattern) ? pattern.every(ok) : ok(pattern);
}

function onHello(state: SessionState, caps: PhoneCaps, effects: SessionEffect[]): SessionState {
  let next = releaseHeld(state, effects);
  next = {
    ...next,
    greeted: true,
    caps: { vibrate: caps.vibrate, motion: caps.motion },
    lastSeq: NO_SEQ,
    lastFrame: null,
    pipeline: freshPipeline(next.layout),
    unanswered: 0,
  };
  effects.push({ type: 'send', msg: { k: 'welcome', v: PROTOCOL_VERSION, app: next.app, layout: next.layout } });
  if (Object.keys(next.shown).length > 0) effects.push({ type: 'send', msg: { k: 'display', patch: { ...next.shown } } });
  effects.push({ type: 'greeted' });
  return setStatus(next, 'connected', effects);
}

function onMotion(state: SessionState, frame: MotionFrame, effects: SessionEffect[]): SessionState {
  const { accept, lastSeq } = acceptMotion(state.lastSeq, frame);
  if (!accept) return state;
  const [pipeline, events] = pipelineStep(state.pipeline, frame, state.layout, state.tuning);
  effects.push({ type: 'emit', event: 'raw', payload: frame });
  for (const gesture of events) effects.push({ type: 'emit', ...gesture });
  return { ...state, lastSeq, lastFrame: frame, lastT: frame.t, pipeline };
}

function onZone(state: SessionState, msg: ZoneMessage, effects: SessionEffect[]): SessionState {
  const spec = state.layout.zones.find((zone) => zone.id === msg.id);
  if (!spec) return state;
  const emit = (): void => {
    effects.push({ type: 'emit', event: 'zone', payload: { id: msg.id, phase: msg.phase, t: msg.t } });
  };
  const next = { ...state, lastT: msg.t };
  if (spec.mode === 'tap') {
    if (msg.phase === 'tap') emit();
    return next;
  }
  const isHeld = state.held.includes(msg.id);
  if (msg.phase === 'down' && !isHeld) {
    emit();
    return { ...next, held: [...state.held, msg.id] };
  }
  if (msg.phase === 'up' && isHeld) {
    emit();
    return { ...next, held: state.held.filter((id) => id !== msg.id) };
  }
  return next;
}

function onText(state: SessionState, data: string, effects: SessionEffect[]): SessionState {
  if (!state.linked) return state;
  const result = decode(data);
  if (!result.ok) {
    if (result.reason === 'wrong-version') effects.push({ type: 'send', msg: { k: 'bye', reason: 'wrong-version' } });
    return state;
  }
  const msg = result.msg;
  if (msg.k === 'hello') return onHello(state, msg.caps, effects);
  if (!state.greeted) return state;
  switch (msg.k) {
    case 'motion':
      return onMotion({ ...state, unanswered: 0 }, msg.frame, effects);
    case 'zone':
      return onZone({ ...state, unanswered: 0 }, msg, effects);
    case 'pong':
      return { ...state, unanswered: 0, ponged: true };
    default:
      // A screen kind sent by a phone. Not ours to act on.
      return state;
  }
}

function onLayout(state: SessionState, wanted: PadLayout, effects: SessionEffect[]): SessionState {
  const layout = checkLayout(wanted);
  if (!layout) return state;
  let next = releaseHeld(state, effects);
  const ids = new Set((layout.display ?? []).map((spec) => spec.id));
  const shown: DisplayPatch = Object.fromEntries(Object.entries(next.shown).filter(([id]) => ids.has(id)));
  const pipeline = layout.orientation === next.layout.orientation ? next.pipeline : uncalibrate(next.pipeline);
  next = { ...next, layout, shown, pipeline };
  if (next.greeted) {
    effects.push({ type: 'send', msg: { k: 'layout', layout } });
    // The phone draws the new layout from scratch, so give it the values again.
    if (Object.keys(shown).length > 0) effects.push({ type: 'send', msg: { k: 'display', patch: { ...shown } } });
  }
  return next;
}

function onDisplay(state: SessionState, patch: DisplayPatch, effects: SessionEffect[]): SessionState {
  if (typeof patch !== 'object' || patch === null) return state;
  const changed = Object.entries(patch).filter(
    ([id, value]) => isPatchValue(value) && !(Object.hasOwn(state.shown, id) && state.shown[id] === value),
  );
  if (changed.length === 0) return state;
  const shown: DisplayPatch = Object.fromEntries([...Object.entries(state.shown), ...changed]);
  if (state.greeted) effects.push({ type: 'send', msg: { k: 'display', patch: Object.fromEntries(changed) } });
  return { ...state, shown };
}

/**
 * One step of the session. Never throws. `now` is the screen clock in ms, used for ping.
 * After a `close` input every later step returns the same state and no effects.
 */
export function sessionStep(state: SessionState, input: SessionInput, now: number): [SessionState, SessionEffect[]] {
  if (state.status === 'ended') return [state, []];
  const effects: SessionEffect[] = [];
  switch (input.type) {
    case 'opened': {
      // A new channel while the old one was still live: the old phone is gone.
      const base = state.linked ? unlink(state, effects) : state;
      return [{ ...base, linked: true, greeted: false, ponged: false, unanswered: 0 }, effects];
    }
    case 'text':
      return [onText(state, input.data, effects), effects];
    case 'dropped':
      return [unlink(state, effects), effects];
    case 'gave-up':
      return [state.status === 'reconnecting' ? setStatus(state, 'closed', effects) : state, effects];
    case 'tick': {
      if (!state.greeted) return [state, effects];
      if (state.ponged && state.unanswered >= MAX_UNANSWERED) return [state, [{ type: 'hangup' }]];
      effects.push({ type: 'send', msg: { k: 'ping', t: Number.isFinite(now) ? now : 0 } });
      return [{ ...state, unanswered: state.unanswered + 1 }, effects];
    }
    case 'layout':
      return [onLayout(state, input.layout, effects), effects];
    case 'display':
      return [onDisplay(state, input.patch, effects), effects];
    case 'vibrate': {
      if (state.greeted && state.caps.vibrate && isPattern(input.pattern)) {
        const pattern = Array.isArray(input.pattern) ? [...input.pattern] : input.pattern;
        effects.push({ type: 'send', msg: { k: 'vibrate', pattern } });
      }
      return [state, effects];
    }
    case 'recenter': {
      const frame = input.frame ?? state.lastFrame;
      const pipeline = frame ? calibratePipeline(state.pipeline, frame, state.layout) : uncalibrate(state.pipeline);
      return [{ ...state, pipeline }, effects];
    }
    case 'close': {
      let next = releaseHeld(state, effects);
      if (next.linked) effects.push({ type: 'send', msg: { k: 'bye' } }, { type: 'hangup' });
      next = setStatus(next, 'ended', effects);
      return [{ ...next, linked: false, greeted: false }, effects];
    }
  }
}

/** The text the driver puts on the channel for a `send` effect. */
export function wire(msg: ScreenMessage): string {
  return encode(msg);
}
