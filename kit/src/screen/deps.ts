// The one place where the screen side touches the gesture, sensor and transport modules.
// Everything else in kit/src/screen imports them from here, so a change in those
// modules is a change in this file only.

export { calibrate, freshPointState, freshShakeState, neutralTilt, pointStep, shakeStep, tiltStep } from '../gestures';
export type { PointState, ShakeState, TiltState } from '../gestures';
export { upVector } from '../sensors/up-vector';
export { broadcastTransport, loopbackTransport, peerTransport } from '../transport';

/** The kit's transports offer close() on the transport object. An app's own transport may not. */
export function closeTransport(transport: unknown): void {
  if (typeof transport !== 'object' || transport === null) return;
  const close: unknown = Reflect.get(transport, 'close');
  if (typeof close !== 'function') return;
  try {
    close.call(transport);
  } catch {
    // A transport that fails to close has nothing more we can do for it.
  }
}

/** The `code` of a TransportError, or null. Read by shape, so any transport's errors work. */
export function transportErrorCode(error: unknown): string | null {
  if (typeof error !== 'object' || error === null) return null;
  const code: unknown = Reflect.get(error, 'code');
  return typeof code === 'string' ? code : null;
}
