/**
 * Turn an angle offset into a -1..1 control value.
 *
 * - |angle| <= deadDeg      -> 0
 * - between dead and max    -> rises linearly from 0 to 1 in magnitude
 * - |angle| >= maxDeg       -> +-1
 *
 * Odd, bounded and non-decreasing. If maxDeg <= deadDeg the middle band is empty.
 */
export function shape(angle: number, deadDeg: number, maxDeg: number): number {
  const a = Math.abs(angle);
  if (a <= deadDeg) return 0;
  const sign = angle < 0 ? -1 : 1;
  if (a >= maxDeg) return sign;
  return (sign * (a - deadDeg)) / (maxDeg - deadDeg);
}
