import type { MotionFrame } from '../types';
import { applyMotion, applyOrientation, initialAssembler } from './assemble';

/**
 * Phone-side: listen to `deviceorientation` and `devicemotion` and call `onFrame` with
 * `MotionFrame`s (at most 60 per second, `seq` counting up from 0).
 *
 * This is the only file in `sensors/` that touches the DOM. It stays thin: the sampling,
 * fallback and throttling logic is in `assemble.ts` and is tested in Node.
 * On iOS call `requestPermission()` from a tap first, or no events will arrive.
 */

export interface ReadMotionOptions {
  /** Where to listen. Default: `window`. */
  target?: Pick<Window, 'addEventListener' | 'removeEventListener'>;
  /** Clock in ms. Default: `performance.now`. */
  now?: () => number;
  /** Give up waiting for the first usable orientation event after this long. Default 2000. */
  unavailableAfterMs?: number;
  /** Called once if no usable orientation event arrived in time (no gyroscope, or motion switched off). */
  onUnavailable?: () => void;
}

/** Start reading. Returns a function that stops everything and removes every listener and timer. */
export function readMotion(onFrame: (frame: MotionFrame) => void, options: ReadMotionOptions = {}): () => void {
  const target = options.target ?? window;
  const now = options.now ?? (() => performance.now());
  const waitMs = options.unavailableAfterMs ?? 2000;

  let state = initialAssembler();
  let gotFrame = false;

  const onOrientation = (e: DeviceOrientationEvent): void => {
    const [next, frame] = applyOrientation(state, { t: now(), alpha: e.alpha, beta: e.beta, gamma: e.gamma });
    state = next;
    if (frame === null) return;
    gotFrame = true; // the first usable event is never throttled away, so this means "usable"
    onFrame(frame);
  };

  const onMotion = (e: DeviceMotionEvent): void => {
    state = applyMotion(state, {
      t: now(),
      acceleration: e.acceleration,
      accelerationIncludingGravity: e.accelerationIncludingGravity,
    });
  };

  target.addEventListener('deviceorientation', onOrientation);
  target.addEventListener('devicemotion', onMotion);

  const timer = setTimeout(() => {
    if (!gotFrame) options.onUnavailable?.();
  }, waitMs);

  return () => {
    clearTimeout(timer);
    target.removeEventListener('deviceorientation', onOrientation);
    target.removeEventListener('devicemotion', onMotion);
  };
}
