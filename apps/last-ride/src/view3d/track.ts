// The road in three dimensions. Pure: no three, no DOM.
// The centre line comes from integrating the logic's curvature over distance.
// Hills and banking are looks only; the race never reads them.
//
// Axes: metres, +Y up, +Z forward at distance 0, so the driver's right is -X.

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface TrackFrame {
  position: Vec3;
  forward: Vec3;
  right: Vec3;
  up: Vec3;
}

export interface Track {
  readonly seed: number;
  /** The frame at `distance`: where the centre line is and which way the road faces. */
  frameAt(distance: number, out?: TrackFrame): TrackFrame;
  /** A point `lateral` metres to the right of the centre line, on the banked road plane. */
  toWorld(distance: number, lateral: number, out?: Vec3): Vec3;
  /** A point on the ground: the banked road near the centre, falling away into the verge far out. */
  surface(distance: number, lateral: number, out?: Vec3): Vec3;
  /** Heading in radians, + = turned right. */
  heading(distance: number): number;
  /** The logic's curvature at `distance`, clamped to -1..1. */
  bend(distance: number): number;
}

/**
 * Radians of turn per metre, per unit of the logic's curvature. Was 0.02, as the flat world drew it;
 * 0.03 since #61 so a bend reads as a bend from the chase camera.
 */
export const TURN = 0.03;
/**
 * The heading never passes this many radians from where the road began, so the moon stays ahead.
 * A bend that turns further away is drawn gentler the nearer the heading is to the limit, and a
 * bend that turns back is drawn a little sharper. A bend never changes side, and a straight stays straight.
 */
export const HEADING_LIMIT = 1.2;
/** Radians of roll per unit of curvature. */
export const BANK = 0.2;
/** The banked road plane runs this far from the centre line; the verge starts here. */
export const SHOULDER = 6;
/** The verge has fallen to its lowest by this far out. */
export const VERGE_END = 46;
export const VERGE_DROP = 1.6;
/** Beyond the verge the land falls to the plain that reaches the horizon. */
export const SKIRT_END = 90;
export const PLAIN_Y = -9;
/** No track beyond this. Far more than any race drives. */
export const MAX_DISTANCE = 100000;

const SUBSTEPS = 4;
const HILL_RAMP = 80;

function finite(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function smooth(t: number): number {
  const k = clamp(t, 0, 1);
  return k * k * (3 - 2 * k);
}

function wave(s: number): number {
  return 2.6 * Math.sin(s / 41 + 0.6) + 1.5 * Math.sin(s / 17.5 + 2.1) + 0.4 * Math.sin(s / 7.3);
}

function waveSlope(s: number): number {
  return (2.6 / 41) * Math.cos(s / 41 + 0.6) + (1.5 / 17.5) * Math.cos(s / 17.5 + 2.1) + (0.4 / 7.3) * Math.cos(s / 7.3);
}

/** Height of the centre line at `distance`. Flat at the start, then rolling. */
export function hillAt(distance: number): number {
  const s = finite(distance);
  if (s <= 0) return 0;
  return smooth(s / HILL_RAMP) * wave(s);
}

/** Slope of the centre line (rise per metre). */
export function slopeAt(distance: number): number {
  const s = finite(distance);
  if (s <= 0) return 0;
  if (s >= HILL_RAMP) return waveSlope(s);
  const t = s / HILL_RAMP;
  return smooth(t) * waveSlope(s) + ((6 * t * (1 - t)) / HILL_RAMP) * wave(s);
}

/** Radians of turn per metre for curvature `c` when the heading is `heading`. Same sign as `c`, or zero. */
export function turnRate(c: number, heading: number): number {
  const share = Math.min(1, Math.abs(heading) / HEADING_LIMIT);
  const away = c * heading > 0;
  return TURN * c * (away ? 1 - share * share : 1 + 0.5 * share);
}

export function makeVec3(): Vec3 {
  return { x: 0, y: 0, z: 0 };
}

export function makeFrame(): TrackFrame {
  return { position: makeVec3(), forward: makeVec3(), right: makeVec3(), up: makeVec3() };
}

/**
 * The track for one race seed. `curvature` is the logic's `curvatureAt`.
 * The heading and position are cached at every metre. The cache only grows
 * from the start and each sample depends only on the ones before it, so the
 * answer for a distance never depends on what was asked earlier.
 */
export function makeTrack(seed: number, curvature: (seed: number, distance: number) => number): Track {
  const s0 = finite(seed);
  let size = 1024;
  let count = 1; // sample 0 is the start: heading 0, at the origin
  let theta = new Float64Array(size);
  let px = new Float64Array(size);
  let pz = new Float64Array(size);
  const scratch = makeFrame();

  function bend(distance: number): number {
    const d = finite(distance);
    if (d <= 0) return 0;
    return clamp(finite(curvature(s0, d)), -1, 1);
  }

  function grow(wanted: number): void {
    if (wanted < size) return;
    while (size <= wanted) size *= 2;
    const t = new Float64Array(size);
    const x = new Float64Array(size);
    const z = new Float64Array(size);
    t.set(theta.subarray(0, count));
    x.set(px.subarray(0, count));
    z.set(pz.subarray(0, count));
    theta = t;
    px = x;
    pz = z;
  }

  /** Make sure samples 0..index exist. */
  function ensure(index: number): void {
    if (index < count) return;
    grow(index);
    const h = 1 / SUBSTEPS;
    for (let i = count; i <= index; i += 1) {
      let a = theta[i - 1] as number;
      let x = px[i - 1] as number;
      let z = pz[i - 1] as number;
      for (let k = 0; k < SUBSTEPS; k += 1) {
        const s = i - 1 + (k + 0.5) * h;
        // Midpoint step: the turn rate at the middle of the step, with the heading half a step on.
        const c = bend(s);
        const mid = a + turnRate(c, a) * h * 0.5;
        const next = a + turnRate(c, mid) * h;
        x -= Math.sin(mid) * h;
        z += Math.cos(mid) * h;
        a = next;
      }
      theta[i] = a;
      px[i] = x;
      pz[i] = z;
    }
    count = index + 1;
  }

  function clean(distance: number): number {
    return clamp(finite(distance), -MAX_DISTANCE, MAX_DISTANCE);
  }

  function heading(distance: number): number {
    const d = clean(distance);
    if (d <= 0) return 0;
    const i = Math.floor(d);
    ensure(i + 1);
    const f = d - i;
    const a = theta[i] as number;
    return a + ((theta[i + 1] as number) - a) * f;
  }

  function frameAt(distance: number, out: TrackFrame = makeFrame()): TrackFrame {
    const d = clean(distance);
    let a = 0;
    let x = 0;
    let z = d;
    if (d > 0) {
      const i = Math.floor(d);
      ensure(i + 1);
      const f = d - i;
      a = (theta[i] as number) + ((theta[i + 1] as number) - (theta[i] as number)) * f;
      x = (px[i] as number) + ((px[i + 1] as number) - (px[i] as number)) * f;
      z = (pz[i] as number) + ((pz[i + 1] as number) - (pz[i] as number)) * f;
    }
    const sin = Math.sin(a);
    const cos = Math.cos(a);
    const m = slopeAt(d);
    const inv = 1 / Math.sqrt(1 + m * m);
    // Forward climbs with the hill. The flat right vector is forward x up.
    const fx = -sin * inv;
    const fy = m * inv;
    const fz = cos * inv;
    const rx = -cos;
    const rz = -sin;
    // Up before banking: right x forward.
    const ux = -rz * fy;
    const uy = rz * fx - rx * fz;
    const uz = rx * fy;
    const roll = -BANK * bend(d);
    const cr = Math.cos(roll);
    const sr = Math.sin(roll);
    out.position.x = x;
    out.position.y = hillAt(d);
    out.position.z = z;
    out.forward.x = fx;
    out.forward.y = fy;
    out.forward.z = fz;
    out.right.x = rx * cr + ux * sr;
    out.right.y = uy * sr;
    out.right.z = rz * cr + uz * sr;
    out.up.x = ux * cr - rx * sr;
    out.up.y = uy * cr;
    out.up.z = uz * cr - rz * sr;
    return out;
  }

  function toWorld(distance: number, lateral: number, out: Vec3 = makeVec3()): Vec3 {
    const f = frameAt(distance, scratch);
    const side = clamp(finite(lateral), -1000, 1000);
    out.x = f.position.x + f.right.x * side;
    out.y = f.position.y + f.right.y * side;
    out.z = f.position.z + f.right.z * side;
    return out;
  }

  function surface(distance: number, lateral: number, out: Vec3 = makeVec3()): Vec3 {
    const d = clean(distance);
    const side = clamp(finite(lateral), -1000, 1000);
    const reach = Math.abs(side);
    if (reach <= SHOULDER) return toWorld(d, side, out);
    const sign = side < 0 ? -1 : 1;
    const f = frameAt(d, scratch);
    const beyond = reach - SHOULDER;
    // The flat right vector: the banked one with its roll taken out again.
    const a = Math.atan2(-f.forward.x, f.forward.z);
    const rx = -Math.cos(a);
    const rz = -Math.sin(a);
    const edgeX = f.position.x + f.right.x * SHOULDER * sign;
    const edgeY = f.position.y + f.right.y * SHOULDER * sign;
    const edgeZ = f.position.z + f.right.z * SHOULDER * sign;
    // The bank carries on a little way, then the verge levels out and falls away.
    const carry = f.right.y * sign * beyond * (1 - smooth(beyond / 10));
    const drop = VERGE_DROP * smooth(beyond / (VERGE_END - SHOULDER));
    const bumps = 0.22 * Math.sin(d * 0.21 + side * 0.4) * Math.sin(side * 0.33 + d * 0.05) * smooth(beyond / 6);
    let y = edgeY + carry - drop + bumps;
    if (reach > VERGE_END) y += (PLAIN_Y - y) * smooth((reach - VERGE_END) / (SKIRT_END - VERGE_END));
    out.x = edgeX + rx * beyond * sign;
    out.y = y;
    out.z = edgeZ + rz * beyond * sign;
    return out;
  }

  return { seed: s0, frameAt, toWorld, surface, heading, bend };
}
