// Turning a track frame into a three matrix. Models face +Z with +Y up, so the
// driver's right is -X: the matrix columns are left, up and forward.

import type { Matrix4 } from 'three';
import type { TrackFrame } from './track';

/** Fill `m` so a model stands on the road at (x, y, z), facing down it, scaled by `scale`. */
export function frameMatrix(m: Matrix4, f: TrackFrame, x: number, y: number, z: number, scale = 1): Matrix4 {
  const s = scale;
  return m.set(
    -f.right.x * s,
    f.up.x * s,
    f.forward.x * s,
    x,
    -f.right.y * s,
    f.up.y * s,
    f.forward.y * s,
    y,
    -f.right.z * s,
    f.up.z * s,
    f.forward.z * s,
    z,
    0,
    0,
    0,
    1,
  );
}

/** Fill `m` so a model stands upright at (x, y, z), turned `yaw` radians about +Y (0 faces +Z). */
export function uprightMatrix(m: Matrix4, x: number, y: number, z: number, yaw: number, scale = 1): Matrix4 {
  const c = Math.cos(yaw) * scale;
  const s = Math.sin(yaw) * scale;
  return m.set(c, 0, s, x, 0, scale, 0, y, -s, 0, c, z, 0, 0, 0, 1);
}
