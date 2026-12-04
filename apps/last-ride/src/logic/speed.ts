import {
  ACCEL,
  BRAKE,
  DRAG,
  OFFROAD_DECEL,
  OFFROAD_MAX_SPEED,
  TOP_SPEED_BASE,
  TOP_SPEED_CAP,
  TOP_SPEED_GAIN,
} from './constants';

/** Top speed in m/s at `distance` metres. Rises slowly, never falls. */
export function maxSpeedAt(distance: number): number {
  const d = distance > 0 ? distance : 0;
  return Math.min(TOP_SPEED_CAP, TOP_SPEED_BASE + TOP_SPEED_GAIN * d);
}

/**
 * Speed after `dt` seconds. Brake beats gas; with neither the hearse coasts.
 * Off the road the speed falls sharply towards OFFROAD_MAX_SPEED and never rises above
 * the larger of that and where it started. The result is clamped to 0..maxSpeedAt(distance).
 */
export function nextSpeed(
  speed: number,
  gas: boolean,
  brake: boolean,
  offroad: boolean,
  distance: number,
  dt: number,
): number {
  let v = speed;
  if (brake) v -= BRAKE * dt;
  else if (gas) v += ACCEL * dt;
  else v -= DRAG * dt;
  if (offroad) v = Math.min(v, Math.max(OFFROAD_MAX_SPEED, speed - OFFROAD_DECEL * dt));
  return Math.max(0, Math.min(v, maxSpeedAt(distance)));
}
