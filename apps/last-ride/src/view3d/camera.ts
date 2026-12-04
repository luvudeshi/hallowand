// Where the camera stands and looks. Pure: no three, no DOM.
// 'chase' rides behind the player's kart. 'orbit' sweeps round it on the title and
// finish screens. With reduced motion the camera never rolls, shakes or zooms.

import { BANK, makeFrame, makeVec3 } from './track';
import type { Track, Vec3 } from './track';

export interface CameraInput {
  mode: 'chase' | 'orbit';
  distance: number; // the player's kart, metres along the road
  lateral: number; // metres right of the centre line
  time: number; // seconds on the wall clock
  lean: number; // -1..1, eased steering
  slide: number; // -1..1, eased drift
  boost: number; // 0..1
  hit: number; // 1 just after a hit, falling to 0
  countdown: number; // seconds until go, 0 once racing
  close: boolean; // the close chase view: lower and nearer the kart
  reduced: boolean;
}

export interface CameraPose {
  position: Vec3;
  target: Vec3;
  up: Vec3;
  fov: number; // vertical, degrees
}

export const BASE_FOV = 58;
export const BOOST_FOV = 10;
export const CHASE_BACK = 7.5;
export const CHASE_HEIGHT = 3;
export const CHASE_FOLLOW = 0.75; // share of the kart's side offset the camera takes
export const LOOK_AHEAD = 16;
export const CLOSE_BACK = 5;
export const CLOSE_HEIGHT = 2.1;
export const CLOSE_LOOK_AHEAD = 12;
export const ORBIT_RADIUS = 8.5;
export const ORBIT_HEIGHT = 2.6;
export const ORBIT_START = -0.45; // radians round from straight behind; below zero is the kart's left
export const ORBIT_RATE = 0.16; // how fast the sweep runs
export const ORBIT_SWEEP = 0.3; // radians either side of the start
export const SHAKE_SIDE = 0.22; // metres
export const SHAKE_UP = 0.14;
export const MAX_LATERAL = 12;

const frame = makeFrame();
const spot = makeVec3();

function finite(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function makePose(): CameraPose {
  return { position: makeVec3(), target: makeVec3(), up: { x: 0, y: 1, z: 0 }, fov: BASE_FOV };
}

/** The camera for one frame. Every number is finite for any input. */
export function cameraPose(track: Track, input: CameraInput, out: CameraPose = makePose()): CameraPose {
  const distance = finite(input.distance);
  const lateral = clamp(finite(input.lateral), -MAX_LATERAL, MAX_LATERAL);
  const still = input.reduced === true;
  const time = finite(input.time);
  out.up.x = 0;
  out.up.y = 1;
  out.up.z = 0;
  out.fov = BASE_FOV;

  if (input.mode === 'orbit') {
    // A slow sweep behind the kart, on its left. It never goes in front, where the rivals
    // stand on the grid. From here the grid runs away towards the moon, which hangs ahead
    // and to the right, so on the start line the moon stays in the picture above the kart.
    const angle = ORBIT_START + (still ? 0 : Math.sin((time * ORBIT_RATE) % (Math.PI * 2)) * ORBIT_SWEEP);
    // Straight behind at angle 0, round to the kart's right as the angle grows.
    const along = -Math.cos(angle) * ORBIT_RADIUS;
    const across = Math.sin(angle) * ORBIT_RADIUS;
    track.surface(distance + along, lateral + across, out.position);
    out.position.y += ORBIT_HEIGHT;
    track.toWorld(distance, lateral, spot);
    // Aim to the left of the kart as the camera sees it, so the kart sits in the right
    // half of the picture, clear of the words on the left.
    const vx = spot.x - out.position.x;
    const vz = spot.z - out.position.z;
    const length = Math.hypot(vx, vz) || 1;
    const shift = 3;
    out.target.x = spot.x + (vz / length) * shift;
    out.target.y = spot.y + 1.1;
    out.target.z = spot.z - (vx / length) * shift;
    return out;
  }

  // Chase. During the countdown the camera starts further back and higher and eases in.
  const wait = still ? 0 : clamp(finite(input.countdown) / 3, 0, 1);
  const ease = wait * wait * (3 - 2 * wait);
  const close = input.close === true;
  const behind = distance - (close ? CLOSE_BACK : CHASE_BACK) - 4.5 * ease;
  track.frameAt(behind, frame);
  const side = lateral * CHASE_FOLLOW;
  out.position.x = frame.position.x + frame.right.x * side;
  out.position.y = frame.position.y + frame.right.y * side + (close ? CLOSE_HEIGHT : CHASE_HEIGHT) + 1.6 * ease;
  out.position.z = frame.position.z + frame.right.z * side;

  track.toWorld(distance + (close ? CLOSE_LOOK_AHEAD : LOOK_AHEAD), lateral * 0.5, out.target);
  out.target.y += 1.1;

  if (!still) {
    const hit = clamp(finite(input.hit), 0, 1);
    if (hit > 0) {
      const t = time % 1000; // wrapped, so a huge clock cannot overflow the sine
      const sx = Math.sin(t * 61) * SHAKE_SIDE * hit;
      const sy = Math.cos(t * 47) * SHAKE_UP * hit;
      out.position.x += frame.right.x * sx;
      out.position.z += frame.right.z * sx;
      out.position.y += sy;
    }
    // Roll into the bend: with the steering, with the drift and with the road's own bank.
    const roll =
      clamp(finite(input.lean), -1, 1) * 0.04 + clamp(finite(input.slide), -1, 1) * 0.05 + track.bend(behind) * BANK * 0.6;
    const flat = Math.hypot(frame.right.x, frame.right.z) || 1;
    out.up.x = (frame.right.x / flat) * Math.sin(roll);
    out.up.y = Math.cos(roll);
    out.up.z = (frame.right.z / flat) * Math.sin(roll);
    out.fov = BASE_FOV + BOOST_FOV * clamp(finite(input.boost), 0, 1);
  }
  return out;
}
