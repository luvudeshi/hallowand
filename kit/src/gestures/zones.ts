import type { PadEvents, ZoneSpec } from '../types';

/**
 * Turn touch phases into `zone` events. Pure: the pad page (phone side) or the screen can
 * run it. The caller hit-tests: it says which zone a pointer went down on, and on each move
 * whether the pointer is still inside that zone.
 *
 * - `hold` zones emit `down` when the first finger lands and `up` when the last one leaves
 *   (two fingers on one zone give one down and one up, so a pedal cannot stick on).
 * - `tap` zones emit only `tap`: released within 250 ms of going down, never outside the zone.
 * - Leaving a zone cancels a tap but does not end a hold; a hold ends on `up` or `cancel`.
 */

export type ZoneTouch =
  | { phase: 'down'; pointer: number; zone: string; t: number }
  | { phase: 'move'; pointer: number; inside: boolean; t: number }
  | { phase: 'up' | 'cancel'; pointer: number; t: number };

interface TouchRecord {
  readonly zone: string;
  readonly downT: number;
  readonly left: boolean;
}

export interface ZoneState {
  /** Pointers currently down, keyed by pointer id. */
  readonly touches: Readonly<Record<string, TouchRecord>>;
}

export type ZoneEvent = PadEvents['zone'];

/** A tap is a release no later than this after the touch began. */
export const TAP_MAX_MS = 250;

export function emptyZoneState(): ZoneState {
  return { touches: {} };
}

function modeOf(zones: readonly ZoneSpec[], id: string): ZoneSpec['mode'] | undefined {
  return zones.find((z) => z.id === id)?.mode;
}

function holders(state: ZoneState, zone: string): number {
  let n = 0;
  for (const rec of Object.values(state.touches)) if (rec.zone === zone) n++;
  return n;
}

export function zoneStep(
  state: ZoneState,
  touch: ZoneTouch,
  zones: readonly ZoneSpec[],
): [ZoneState, ZoneEvent[]] {
  if (!Number.isFinite(touch.t)) return [state, []];
  const key = String(touch.pointer);
  const rec = state.touches[key];

  if (touch.phase === 'down') {
    if (rec !== undefined) return [state, []];
    const mode = modeOf(zones, touch.zone);
    if (mode === undefined) return [state, []];
    const first = holders(state, touch.zone) === 0;
    const next: ZoneState = { touches: { ...state.touches, [key]: { zone: touch.zone, downT: touch.t, left: false } } };
    return [next, mode === 'hold' && first ? [{ id: touch.zone, phase: 'down', t: touch.t }] : []];
  }

  if (rec === undefined) return [state, []];

  if (touch.phase === 'move') {
    if (touch.inside || rec.left) return [state, []];
    return [{ touches: { ...state.touches, [key]: { ...rec, left: true } } }, []];
  }

  // up or cancel: the pointer is finished either way.
  const { [key]: _gone, ...rest } = state.touches;
  const next: ZoneState = { touches: rest };
  const mode = modeOf(zones, rec.zone);
  if (mode === 'hold') {
    return [next, holders(next, rec.zone) === 0 ? [{ id: rec.zone, phase: 'up', t: touch.t }] : []];
  }
  if (mode === 'tap' && touch.phase === 'up' && !rec.left) {
    const held = touch.t - rec.downT;
    if (held >= 0 && held <= TAP_MAX_MS) return [next, [{ id: rec.zone, phase: 'tap', t: touch.t }]];
  }
  return [next, []];
}

/**
 * Let go of everything: one `up` for each hold zone that is currently held, and an empty
 * state. Call it when the phone disconnects or the layout changes, so nothing stays pressed.
 */
export function releaseAll(state: ZoneState, zones: readonly ZoneSpec[], t: number): [ZoneState, ZoneEvent[]] {
  const events: ZoneEvent[] = [];
  const seen = new Set<string>();
  for (const rec of Object.values(state.touches)) {
    if (seen.has(rec.zone)) continue;
    seen.add(rec.zone);
    if (modeOf(zones, rec.zone) === 'hold') events.push({ id: rec.zone, phase: 'up', t });
  }
  return [emptyZoneState(), events];
}
