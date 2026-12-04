// Turn a token's hex value into canvas colour strings. Pure.
// The values themselves live only in kit/styles/tokens.css.

export interface Rgb {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

const SHORT = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i;
const LONG = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i;

/** Parse "#rgb" or "#rrggbb" (spaces around it are fine). Anything else is null. */
export function parseHex(text: string): Rgb | null {
  const trimmed = text.trim();
  const long = LONG.exec(trimmed);
  if (long !== null) {
    return { r: parseInt(long[1] ?? '0', 16), g: parseInt(long[2] ?? '0', 16), b: parseInt(long[3] ?? '0', 16) };
  }
  const short = SHORT.exec(trimmed);
  if (short !== null) {
    const double = (digit: string | undefined): number => parseInt(`${digit ?? '0'}${digit ?? '0'}`, 16);
    return { r: double(short[1]), g: double(short[2]), b: double(short[3]) };
  }
  return null;
}

function channel(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.min(255, Math.max(0, Math.round(v)));
}

/** "rgba(125, 255, 200, 0.5)". Alpha is clamped to 0..1 and rounded to three places. */
export function toRgba(colour: Rgb, alpha: number): string {
  const a = Number.isNaN(alpha) ? 0 : Math.min(1, Math.max(0, alpha));
  const rounded = Math.round(a * 1000) / 1000;
  return `rgba(${channel(colour.r)}, ${channel(colour.g)}, ${channel(colour.b)}, ${rounded})`;
}
