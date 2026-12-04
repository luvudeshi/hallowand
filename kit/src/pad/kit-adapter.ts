// The ONE place the phone page touches kit code owned by other issues:
//   kit/src/transport/        (broadcastTransport, peerTransport, TransportError)
//   kit/src/sensors/          (needsPermission, requestPermission, readMotion)
//   kit/src/gestures/zones.ts (emptyZoneState, zoneStep)
//   kit/src/gestures/         (tiltAngles, rightAxis, shakeStep: read by feel.ts)
// Everything else in kit/src/pad/ imports these names from here, so a change in one of
// those modules shows up in one file.
// Spec: .kiro/specs/kit-pad/design.md → "kit-adapter.ts".

import type { PadEvents, Transport, ZoneSpec } from '../types';
import { emptyZoneState, zoneStep, type ZoneState, type ZoneTouch } from '../gestures/zones';
import { broadcastTransport, peerTransport, TransportError } from '../transport';

export { loopbackPair } from '../transport';
export { needsPermission, readMotion, requestPermission } from '../sensors';
export { freshShakeState, rightAxis, shakeStep, tiltAngles, type ShakeState } from '../gestures';
export type { ZoneTouch };

// --- Zone helper (pure) ------------------------------------------------------

/** The helper's own state. The pad passes it back and never looks inside. */
export type ZoneStateLike = ZoneState;

/** The two zone functions the reducer needs. Passed in, so the reducer stays easy to test. */
export interface ZoneKit {
  emptyZoneState(): ZoneStateLike;
  zoneStep(state: ZoneStateLike, touch: ZoneTouch, zones: readonly ZoneSpec[]): [ZoneStateLike, PadEvents['zone'][]];
}

export const zoneKit: ZoneKit = { emptyZoneState, zoneStep };

// --- Transport ---------------------------------------------------------------

/** Makes one transport. Use a new one for every join: a closed transport stays closed. */
export type TransportFactory = (options?: { joinTimeoutMs?: number }) => Transport;

/**
 * `tabs`: the broadcast transport (two tabs of one browser, both opened with ?dev=tabs).
 * Otherwise PeerJS, which the transport loads on first use.
 */
export function transportFactory(dev: 'tabs' | null): TransportFactory {
  return dev === 'tabs' ? (options) => broadcastTransport(options) : (options) => peerTransport(options);
}

/** The `code` of a TransportError, or `failed` for anything else. */
export function errorCode(error: unknown): string {
  if (error instanceof TransportError) return error.code;
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code: unknown }).code;
    if (typeof code === 'string') return code;
  }
  return 'failed';
}
