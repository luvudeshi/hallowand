// STAND-IN for kit/src/sensors (issue #3): permission and readMotion, written to the
// signatures in .kiro/specs/kit-gestures/design.md. kit-adapter.ts uses the real module as
// soon as it exists. Delete this file once #3 is on main (kit-pad tasks.md, task 13).
// Smaller than the real one: it reads orientation only, so `ax`, `ay`, `az` are always 0.

import type { MotionFrame } from '../../types';

type Ask = { requestPermission?: () => Promise<string> };

function askers(): Array<() => Promise<string>> {
  const scope = globalThis as { DeviceOrientationEvent?: Ask; DeviceMotionEvent?: Ask };
  const found: Array<() => Promise<string>> = [];
  for (const source of [scope.DeviceOrientationEvent, scope.DeviceMotionEvent]) {
    const ask = source?.requestPermission;
    if (typeof ask === 'function') found.push(() => ask.call(source));
  }
  return found;
}

/** True only on browsers that want a tap first (iOS). A feature test, never the user agent. */
export function needsPermission(): boolean {
  return askers().length > 0;
}

/** Call inside the tap handler. Starts every request before waiting for any. Never rejects. */
export async function requestPermission(): Promise<'granted' | 'denied'> {
  try {
    const answers = await Promise.all(askers().map((ask) => ask()));
    return answers.every((answer) => answer === 'granted') ? 'granted' : 'denied';
  } catch {
    return 'denied';
  }
}

const FRAME_MS = 1000 / 60;
const UNAVAILABLE_AFTER_MS = 2000;
const RAD = Math.PI / 180;

/** Emits at most 60 frames a second from `deviceorientation`. Returns the stop function. */
export function readMotion(
  onFrame: (frame: MotionFrame) => void,
  options: { onUnavailable?: () => void } = {},
): () => void {
  let seq = 0;
  let due = 0;
  let seen = false;

  const onOrientation = (event: DeviceOrientationEvent): void => {
    const { beta, gamma } = event;
    if (beta === null || gamma === null || !Number.isFinite(beta) || !Number.isFinite(gamma)) return;
    seen = true;
    const t = performance.now();
    if (t < due) return;
    due = t + FRAME_MS;
    const b = beta * RAD;
    const g = gamma * RAD;
    const alpha = event.alpha !== null && Number.isFinite(event.alpha) ? event.alpha : 0;
    onFrame({
      seq: seq++,
      t,
      alpha,
      beta,
      gamma,
      ax: 0,
      ay: 0,
      az: 0,
      // sensors.md: up = (-cos β · sin γ, sin β, cos β · cos γ)
      up: [-Math.cos(b) * Math.sin(g), Math.sin(b), Math.cos(b) * Math.cos(g)],
    });
  };

  window.addEventListener('deviceorientation', onOrientation);
  const timer = window.setTimeout(() => {
    if (!seen) options.onUnavailable?.();
  }, UNAVAILABLE_AFTER_MS);

  return () => {
    window.removeEventListener('deviceorientation', onOrientation);
    window.clearTimeout(timer);
  };
}
