const DEG_PER_RAD = 180 / Math.PI;

export function toRadians(deg: number): number {
  return deg / DEG_PER_RAD;
}

export function toDegrees(rad: number): number {
  return rad * DEG_PER_RAD;
}

/** Map any angle to the equivalent one in (-180, 180]. */
export function wrap180(deg: number): number {
  const mod = ((deg % 360) + 360) % 360; // [0, 360)
  return mod > 180 ? mod - 360 : mod;
}
