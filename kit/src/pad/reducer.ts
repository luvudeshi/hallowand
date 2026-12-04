// Everything the phone page does, as one pure function: (model, event) → [model, effects].
// No DOM, no timers, no network. main.ts feeds it events and runs the effects; view.ts
// draws the model. Spec: .kiro/specs/kit-pad/design.md → "reducer.ts".

import type { Message, PhoneMessage } from '../protocol';
import { PROTOCOL_VERSION } from '../protocol';
import { normaliseRoomCode } from '../room';
import type { DisplaySpec, MotionFrame, PadLayout } from '../types';
import type { DisplayValues } from './display';
import { NO_VALUES, applyPatch, keepValues } from './display';
import type { Insets, Side, Size } from './geometry';
import { contains, nextSide, toStage } from './geometry';
import type { ZoneKit, ZoneStateLike, ZoneTouch } from './kit-adapter';
import type { PadPlan } from './plan';
import { cleanInsets, cleanSize, hitTest, planLayout } from './plan';

export type Link = 'idle' | 'joining' | 'open' | 'reconnecting' | 'lost' | 'ended' | 'no-table';
export type MotionState = 'unknown' | 'granted' | 'denied' | 'unavailable';

export interface TrackedPointer {
  /** Id of the zone the pointer went down on. */
  zone: string;
  /** That zone's position in `layout.zones`. */
  index: number;
  /** Where the finger is, 0..1 inside the zone. The glow starts here. */
  x: number;
  y: number;
  /** False once a pointer has left a `tap` zone: the tap is off. */
  lit: boolean;
}

export interface PadModel {
  readonly room: string | null;
  readonly link: Link;
  /** Failed rejoins in a row. */
  readonly attempts: number;
  readonly tapped: boolean;
  readonly motion: MotionState;
  readonly canVibrate: boolean;
  readonly helloSent: boolean;
  readonly welcomed: boolean;
  readonly app: string | null;
  readonly layout: PadLayout | null;
  readonly values: DisplayValues;
  readonly viewport: Size;
  /** Safe-area insets as measured on the viewport. */
  readonly insets: Insets;
  readonly side: Side;
  readonly plan: PadPlan | null;
  /** Owned by the zone helper. */
  readonly zones: ZoneStateLike | null;
  readonly pointers: Readonly<Record<string, TrackedPointer>>;
  /** Sensors are switched on. */
  readonly reading: boolean;
  /** The latest phone-clock time seen, in ms. Stamps the `up` of a forced release. */
  readonly clock: number;
}

export type PadEvent =
  | {
      type: 'start';
      room: string | null;
      canVibrate: boolean;
      viewport: Size;
      insets: Insets;
      /**
       * False where the browser lets a page read motion without asking (Android, desktop):
       * the pad then starts with no tap. Left out or true: the one tap is kept (iOS).
       */
      needsTap?: boolean;
    }
  | { type: 'code'; input: string }
  | { type: 'tap' }
  | { type: 'permission'; result: 'granted' | 'denied' }
  | { type: 'joined' }
  | { type: 'join-failed'; code: string }
  | { type: 'closed' }
  | { type: 'message'; msg: Message }
  | { type: 'frame'; frame: MotionFrame }
  | { type: 'motion-unavailable' }
  | { type: 'pointer'; phase: 'down' | 'move' | 'up' | 'cancel'; pointer: number; x: number; y: number; t: number }
  | { type: 'resize'; viewport: Size; insets: Insets }
  | { type: 'hidden'; t: number }
  | { type: 'visible' }
  | { type: 'retry' };

export type PadEffect =
  | { type: 'join'; room: string; delayMs: number; retry: boolean }
  | { type: 'send'; msg: PhoneMessage; reliable: boolean }
  | { type: 'vibrate'; pattern: number[] }
  | { type: 'sensors'; on: boolean }
  | { type: 'wake-lock' }
  | { type: 'hang-up' };

/**
 * Waits before each rejoin after a drop: 23 s in all, a little longer than the screen
 * side keeps trying (about 20 s), so the phone is never the first to give up.
 */
export const RETRY_DELAYS_MS: readonly number[] = [1000, 2000, 4000, 4000, 4000, 4000, 4000];

/**
 * Waits before trying the first join again. A reloaded phone page can ask in the moment
 * between the screen dropping its old channel and hosting again, so one "nobody there"
 * is not yet a wrong code.
 */
export const FIRST_JOIN_DELAYS_MS: readonly number[] = [1000, 2000];

/**
 * Join timeout for every retry. A returning phone that the screen turns away (it still
 * holds the old channel) only finds out by timeout, so retries must not wait the
 * transport's default 15 s.
 */
export const RETRY_JOIN_TIMEOUT_MS = 4000;

const NO_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
const NO_POINTERS: Readonly<Record<string, TrackedPointer>> = Object.freeze({});

export function initialModel(): PadModel {
  return {
    room: null,
    link: 'idle',
    attempts: 0,
    tapped: false,
    motion: 'unknown',
    canVibrate: false,
    helloSent: false,
    welcomed: false,
    app: null,
    layout: null,
    values: NO_VALUES,
    viewport: { w: 0, h: 0 },
    insets: NO_INSETS,
    side: 1,
    plan: null,
    zones: null,
    pointers: NO_POINTERS,
    reading: false,
    clock: 0,
  };
}

export type Screen = 'code' | 'tap' | 'wait' | 'pad' | 'lost' | 'ended';

/** Which screen the person sees. */
export function screenOf(model: PadModel): Screen {
  if (model.room === null || model.link === 'idle' || model.link === 'no-table') return 'code';
  if (model.link === 'lost') return 'lost';
  if (model.link === 'ended') return 'ended';
  if (!model.tapped) return 'tap';
  // After a drop the last layout stays up, dimmed, under the reconnecting notice.
  return model.layout === null ? 'wait' : 'pad';
}

const MAX_PATTERN = 32;
const MAX_PULSE_MS = 5000;

/** A vibration pattern the browser will accept: whole, bounded, not too long. */
export function safePattern(pattern: number | number[]): number[] {
  const list = Array.isArray(pattern) ? pattern : [pattern];
  return list
    .slice(0, MAX_PATTERN)
    .map((n) => (typeof n === 'number' && Number.isFinite(n) ? Math.min(MAX_PULSE_MS, Math.max(0, Math.round(n))) : 0));
}

function live(model: PadModel): boolean {
  return model.link === 'open' && model.helloSent && model.welcomed && model.layout !== null;
}

/** Motion goes to the screen only when the layout asks for a gesture. */
export function wantsStream(model: PadModel): boolean {
  return live(model) && model.layout !== null && model.layout.gestures.length > 0;
}

/** Sensors are read for gestures, and for landscape layouts to know which way to turn. */
export function wantsSensors(model: PadModel): boolean {
  if (!live(model) || model.layout === null || model.motion !== 'granted') return false;
  return model.layout.gestures.length > 0 || model.layout.orientation === 'landscape';
}

type Step = [PadModel, PadEffect[]];

/** Keep the phone clock: the largest finite time any event has carried. */
function tick(model: PadModel, event: PadEvent): PadModel {
  const t = event.type === 'frame' ? event.frame.t : event.type === 'pointer' || event.type === 'hidden' ? event.t : NaN;
  return Number.isFinite(t) && t > model.clock ? { ...model, clock: t } : model;
}

function zoneSends(events: ReadonlyArray<{ id: string; phase: 'down' | 'up' | 'tap'; t: number }>): PadEffect[] {
  return events.map((e) => ({ type: 'send', msg: { k: 'zone', id: e.id, phase: e.phase, t: e.t }, reliable: true }));
}

/** Lift every finger. `send` is false when the link is gone and nobody is listening. */
function release(model: PadModel, kit: ZoneKit, send: boolean): Step {
  const t = model.clock;
  const keys = Object.keys(model.pointers);
  if (keys.length === 0 && model.zones !== null) return [model, []];
  let zones = model.zones ?? kit.emptyZoneState();
  const effects: PadEffect[] = [];
  const specs = model.layout?.zones ?? [];
  for (const key of keys) {
    const [next, events] = kit.zoneStep(zones, { phase: 'cancel', pointer: Number(key), t }, specs);
    zones = next;
    if (send) effects.push(...zoneSends(events));
  }
  // A closed link starts from a clean helper state: whatever was held is gone with it.
  return [{ ...model, zones: send ? zones : kit.emptyZoneState(), pointers: NO_POINTERS }, effects];
}

/**
 * True when the layout asks for a gesture and the phone gives no motion. The plan then
 * keeps a row for the "keeps its secrets" line.
 */
export function showsMotionNotice(model: PadModel): boolean {
  if (model.layout === null || model.layout.gestures.length === 0) return false;
  return model.motion === 'denied' || model.motion === 'unavailable';
}

function replan(model: PadModel): PadModel {
  if (model.layout === null) return model.plan === null ? model : { ...model, plan: null };
  const plan = planLayout(model.layout, model.viewport, model.insets, model.side, showsMotionNotice(model));
  return { ...model, plan };
}

function samePlace(a: PadPlan | null, b: PadPlan | null): boolean {
  if (a === null || b === null) return a === b;
  return a.rotation === b.rotation && a.stage.w === b.stage.w && a.stage.h === b.stage.h;
}

function showLayout(model: PadModel, layout: PadLayout, app: string | null, kit: ZoneKit): Step {
  const [released, effects] = release(model, kit, live(model));
  const before: readonly DisplaySpec[] = model.layout?.display ?? [];
  const next = replan({
    ...released,
    app: app ?? released.app,
    layout,
    values: keepValues(released.values, before, layout.display ?? []),
    zones: released.zones ?? kit.emptyZoneState(),
  });
  return [next, effects];
}

function onMessage(model: PadModel, msg: Message, kit: ZoneKit): Step {
  switch (msg.k) {
    case 'welcome': {
      if (model.link !== 'open' || !model.helloSent) return [model, []];
      const [next, effects] = showLayout(model, msg.layout, msg.app, kit);
      return [{ ...next, welcomed: true }, effects];
    }
    case 'layout':
      return live(model) ? showLayout(model, msg.layout, null, kit) : [model, []];
    case 'display': {
      if (!live(model) || model.layout === null) return [model, []];
      const values = applyPatch(model.values, model.layout.display ?? [], msg.patch);
      return [values === model.values ? model : { ...model, values }, []];
    }
    case 'vibrate': {
      if (!live(model) || !model.canVibrate) return [model, []];
      return [model, [{ type: 'vibrate', pattern: safePattern(msg.pattern) }]];
    }
    case 'ping':
      if (model.link !== 'open' || !model.helloSent) return [model, []];
      return [model, [{ type: 'send', msg: { k: 'pong', t: msg.t }, reliable: true }]];
    case 'bye': {
      if (model.link === 'idle' || model.link === 'no-table' || model.link === 'ended') return [model, []];
      const [released] = release(model, kit, false);
      return [{ ...released, link: 'ended', welcomed: false, helloSent: false }, [{ type: 'hang-up' }]];
    }
    default:
      // hello, motion, zone, pong: only a phone sends these.
      return [model, []];
  }
}

function clamp01(v: number): number {
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.5;
}

function onPointer(model: PadModel, event: Extract<PadEvent, { type: 'pointer' }>, kit: ZoneKit): Step {
  const plan = model.plan;
  if (!live(model) || plan === null || model.layout === null) return [model, []];
  if (!Number.isFinite(event.x) || !Number.isFinite(event.y) || !Number.isFinite(event.t)) return [model, []];
  if (!Number.isFinite(event.pointer)) return [model, []];

  const key = String(event.pointer);
  const tracked = Object.hasOwn(model.pointers, key) ? model.pointers[key] : undefined;
  const p = toStage({ x: event.x, y: event.y }, model.viewport, plan.rotation);
  const zones = model.zones ?? kit.emptyZoneState();
  let touch: ZoneTouch;
  let pointers: Record<string, TrackedPointer>;

  if (event.phase === 'down') {
    if (tracked !== undefined) return [model, []];
    const hit = hitTest(plan, p);
    if (hit === null) return [model, []];
    touch = { phase: 'down', pointer: event.pointer, zone: hit.spec.id, t: event.t };
    pointers = {
      ...model.pointers,
      [key]: {
        zone: hit.spec.id,
        index: hit.index,
        x: clamp01((p.x - hit.rect.x) / hit.rect.w),
        y: clamp01((p.y - hit.rect.y) / hit.rect.h),
        lit: true,
      },
    };
  } else if (event.phase === 'move') {
    if (tracked === undefined) return [model, []];
    const placed = plan.zones.find((z) => z.index === tracked.index);
    if (placed === undefined) return [model, []];
    const inside = contains(placed.rect, p);
    touch = { phase: 'move', pointer: event.pointer, inside, t: event.t };
    pointers = {
      ...model.pointers,
      [key]: {
        ...tracked,
        x: clamp01((p.x - placed.rect.x) / placed.rect.w),
        y: clamp01((p.y - placed.rect.y) / placed.rect.h),
        // A hold keeps glowing when the thumb slides off; a tap is called off.
        lit: tracked.lit && (inside || placed.spec.mode === 'hold'),
      },
    };
  } else {
    if (tracked === undefined) return [model, []];
    touch = { phase: event.phase, pointer: event.pointer, t: event.t };
    pointers = Object.fromEntries(Object.entries(model.pointers).filter(([k]) => k !== key));
  }

  const [nextZones, events] = kit.zoneStep(zones, touch, model.layout.zones);
  return [{ ...model, zones: nextZones, pointers }, zoneSends(events)];
}

function apply(model: PadModel, event: PadEvent, kit: ZoneKit): Step {
  switch (event.type) {
    case 'start': {
      if (model.link !== 'idle' || model.room !== null) return [model, []];
      // No permission to ask for: motion is on from the start and there is no tap screen.
      const free = event.needsTap === false;
      const base: PadModel = {
        ...model,
        canVibrate: event.canVibrate === true,
        viewport: cleanSize(event.viewport),
        insets: cleanInsets(event.insets),
        tapped: model.tapped || free,
        motion: free && model.motion === 'unknown' ? 'granted' : model.motion,
      };
      const awake: PadEffect[] = free && !model.tapped ? [{ type: 'wake-lock' }] : [];
      const room = event.room === null ? null : normaliseRoomCode(String(event.room));
      if (room === null) return [replan(base), awake];
      return [
        replan({ ...base, room, link: 'joining', attempts: 0 }),
        [...awake, { type: 'join', room, delayMs: 0, retry: false }],
      ];
    }
    case 'code': {
      if (model.link !== 'idle' && model.link !== 'no-table') return [model, []];
      const room = normaliseRoomCode(String(event.input));
      if (room === null) return [{ ...model, room: null, link: 'no-table' }, []];
      return [{ ...model, room, link: 'joining', attempts: 0 }, [{ type: 'join', room, delayMs: 0, retry: false }]];
    }
    case 'tap':
      return model.tapped ? [model, []] : [{ ...model, tapped: true }, [{ type: 'wake-lock' }]];
    case 'permission':
      if (model.motion !== 'unknown') return [model, []];
      return [replan({ ...model, motion: event.result === 'granted' ? 'granted' : 'denied' }), []];
    case 'joined':
      if (model.link !== 'joining' && model.link !== 'reconnecting') return [model, []];
      return [{ ...model, link: 'open', attempts: 0, helloSent: false, welcomed: false }, []];
    case 'join-failed': {
      if (model.room === null) return [model, []];
      const attempts = model.attempts + 1;
      if (model.link === 'joining') {
        const delayMs = FIRST_JOIN_DELAYS_MS[attempts - 1];
        if (delayMs !== undefined && event.code !== 'unsupported') {
          return [{ ...model, attempts }, [{ type: 'join', room: model.room, delayMs, retry: true }]];
        }
        const wrongCode = event.code === 'peer-unavailable' || event.code === 'timeout';
        return [{ ...model, attempts, link: wrongCode ? 'no-table' : 'lost' }, []];
      }
      if (model.link !== 'reconnecting') return [model, []];
      const delayMs = RETRY_DELAYS_MS[attempts];
      if (delayMs === undefined) return [{ ...model, link: 'lost', attempts }, []];
      return [{ ...model, attempts }, [{ type: 'join', room: model.room, delayMs, retry: true }]];
    }
    case 'closed': {
      if (model.link !== 'open' || model.room === null) return [model, []];
      const [released] = release(model, kit, false);
      return [
        { ...released, link: 'reconnecting', attempts: 0, helloSent: false, welcomed: false },
        [{ type: 'join', room: model.room, delayMs: RETRY_DELAYS_MS[0] ?? 1000, retry: true }],
      ];
    }
    case 'message':
      return onMessage(model, event.msg, kit);
    case 'frame': {
      const up0 = event.frame.up[0];
      const side = nextSide(model.side, up0);
      let next = model;
      let effects: PadEffect[] = [];
      if (side !== model.side) {
        const turned = replan({ ...model, side });
        if (samePlace(turned.plan, model.plan)) {
          next = { ...model, side };
        } else {
          [next, effects] = release(model, kit, live(model));
          next = replan({ ...next, side });
        }
      }
      if (wantsStream(next)) {
        effects = [...effects, { type: 'send', msg: { k: 'motion', frame: event.frame }, reliable: false }];
      }
      return [next, effects];
    }
    case 'motion-unavailable':
      // The zones move down a row for the notice; fingers that are down stay down.
      return model.motion === 'granted' ? [replan({ ...model, motion: 'unavailable' }), []] : [model, []];
    case 'pointer':
      return onPointer(model, event, kit);
    case 'resize': {
      const sized = replan({ ...model, viewport: cleanSize(event.viewport), insets: cleanInsets(event.insets) });
      if (samePlace(sized.plan, model.plan)) return [sized, []];
      const [released, effects] = release(model, kit, live(model));
      return [replan({ ...released, viewport: sized.viewport, insets: sized.insets }), effects];
    }
    case 'hidden':
      return release(model, kit, live(model));
    case 'visible':
      return [model, model.tapped ? [{ type: 'wake-lock' }] : []];
    case 'retry':
      if (model.link !== 'lost' || model.room === null) return [model, []];
      return [
        { ...model, link: 'joining', attempts: 0, helloSent: false, welcomed: false },
        [{ type: 'join', room: model.room, delayMs: 0, retry: false }],
      ];
  }
}

/**
 * One step of the page. Never throws for any event, including any message `decode`
 * can return. After the event's own change it sends `hello` when it is due, and
 * switches the sensors to match what the layout needs.
 */
export function reduce(model: PadModel, event: PadEvent, kit: ZoneKit): [PadModel, PadEffect[]] {
  let [next, effects] = apply(tick(model, event), event, kit);

  if (next.link === 'open' && next.tapped && next.motion !== 'unknown' && !next.helloSent) {
    const hello: PhoneMessage = {
      k: 'hello',
      v: PROTOCOL_VERSION,
      caps: { vibrate: next.canVibrate, motion: next.motion === 'granted' },
    };
    next = { ...next, helloSent: true };
    effects = [...effects, { type: 'send', msg: hello, reliable: true }];
  }

  const sensors = wantsSensors(next);
  if (sensors !== next.reading) {
    next = { ...next, reading: sensors };
    effects = [...effects, { type: 'sensors', on: sensors }];
  }
  return [next, effects];
}
