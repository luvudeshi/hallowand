// STAND-IN for kit/src/gestures/zones.ts (issue #3), written to the signatures in
// .kiro/specs/kit-gestures/design.md. kit-adapter.ts uses the real file as soon as it
// exists. Delete this file once #3 is on main (kit-pad tasks.md, task 13). Pure.

import type { PadEvents, ZoneSpec } from '../../types';
import type { ZoneTouch } from '../kit-adapter';

type ZoneEvent = PadEvents['zone'];

export interface ZoneState {
  /** Key: pointer id. */
  readonly touches: Readonly<Record<string, { zone: string; downT: number; left: boolean }>>;
}

/** A tap is a press released within this many milliseconds, without leaving the zone. */
export const TAP_MAX_MS = 250;

export function emptyZoneState(): ZoneState {
  return { touches: {} };
}

function without(state: ZoneState, key: string): ZoneState {
  return { touches: Object.fromEntries(Object.entries(state.touches).filter(([k]) => k !== key)) };
}

function stillHeld(state: ZoneState, zone: string): boolean {
  return Object.values(state.touches).some((touch) => touch.zone === zone);
}

/**
 * `hold` zones give `down` when the first finger lands and `up` when the last one leaves.
 * `tap` zones give `tap` only for a short press that stayed inside. Unknown pointers and
 * unknown zone ids are ignored.
 */
export function zoneStep(state: ZoneState, touch: ZoneTouch, zones: readonly ZoneSpec[]): [ZoneState, ZoneEvent[]] {
  if (!Number.isFinite(touch.t)) return [state, []];
  const key = String(touch.pointer);
  const tracked = Object.hasOwn(state.touches, key) ? state.touches[key] : undefined;

  if (touch.phase === 'down') {
    if (tracked !== undefined) return [state, []];
    const spec = zones.find((z) => z.id === touch.zone);
    if (spec === undefined) return [state, []];
    const first = !stillHeld(state, spec.id);
    const next: ZoneState = {
      touches: Object.fromEntries([
        ...Object.entries(state.touches),
        [key, { zone: spec.id, downT: touch.t, left: false }],
      ]),
    };
    return [next, spec.mode === 'hold' && first ? [{ id: spec.id, phase: 'down', t: touch.t }] : []];
  }

  if (tracked === undefined) return [state, []];

  if (touch.phase === 'move') {
    if (touch.inside || tracked.left) return [state, []];
    const moved: ZoneState = {
      touches: Object.fromEntries(
        Object.entries(state.touches).map(([k, v]) => (k === key ? [k, { ...v, left: true }] : [k, v])),
      ),
    };
    return [moved, []];
  }

  const next = without(state, key);
  const spec = zones.find((z) => z.id === tracked.zone);
  if (spec === undefined) return [next, []];
  if (spec.mode === 'hold') {
    return [next, stillHeld(next, spec.id) ? [] : [{ id: spec.id, phase: 'up', t: touch.t }]];
  }
  const held = touch.t - tracked.downT;
  const quick = held >= 0 && held <= TAP_MAX_MS;
  return [next, touch.phase === 'up' && quick && !tracked.left ? [{ id: spec.id, phase: 'tap', t: touch.t }] : []];
}
