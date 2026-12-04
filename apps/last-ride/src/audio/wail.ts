// The shape of the ghost wail played when the player's kart touches a rival. Pure: the random source is
// passed in, so every range can be tested in Node. ghost.ts plays the shape.

export interface WailShape {
  /** Length in seconds. */
  readonly seconds: number;
  /** Starting pitch in Hz. */
  readonly baseHz: number;
  /** The pitch rises to baseHz x peakRatio... */
  readonly peakRatio: number;
  /** ...then falls to baseHz x endRatio. */
  readonly endRatio: number;
  /** Share of the length spent rising. */
  readonly riseShare: number;
  /** Detune of each voice in cents. Two or three voices. */
  readonly detune: readonly number[];
  readonly vibratoHz: number;
  readonly vibratoCents: number;
  /** Two band-pass centres in Hz: an "oo" vowel. */
  readonly formants: readonly [number, number];
  /** Share of breathy noise, 0..1. */
  readonly breath: number;
  /** The wail's gain, 0..1. */
  readonly peak: number;
}

type Range = readonly [number, number];

export const WAIL_RANGES = {
  seconds: [0.6, 0.9],
  baseHz: [330, 440],
  peakRatio: [1.3, 1.6],
  endRatio: [0.55, 0.75],
  riseShare: [0.3, 0.45],
  detune: [-14, 14],
  vibratoHz: [4.5, 6.5],
  vibratoCents: [18, 40],
  formant1: [320, 420],
  formant2: [700, 900],
  breath: [0.15, 0.3],
  peak: [0.5, 0.65],
} as const satisfies Record<string, Range>;

/** The shortest time between two wails. A bump inside it gets no new wail. */
export const WAIL_GAP = 0.7;

function unit(random: () => number): number {
  const r = random();
  return Number.isFinite(r) ? Math.max(0, Math.min(1, r)) : 0.5;
}

function pick(random: () => number, [lo, hi]: Range): number {
  return lo + (hi - lo) * unit(random);
}

/** A fresh wail, a little different each time. */
export function wailShape(random: () => number): WailShape {
  const voices = unit(random) < 0.5 ? 2 : 3;
  const detune = Array.from({ length: voices }, () => pick(random, WAIL_RANGES.detune));
  return {
    seconds: pick(random, WAIL_RANGES.seconds),
    baseHz: pick(random, WAIL_RANGES.baseHz),
    peakRatio: pick(random, WAIL_RANGES.peakRatio),
    endRatio: pick(random, WAIL_RANGES.endRatio),
    riseShare: pick(random, WAIL_RANGES.riseShare),
    detune,
    vibratoHz: pick(random, WAIL_RANGES.vibratoHz),
    vibratoCents: pick(random, WAIL_RANGES.vibratoCents),
    formants: [pick(random, WAIL_RANGES.formant1), pick(random, WAIL_RANGES.formant2)],
    breath: pick(random, WAIL_RANGES.breath),
    peak: pick(random, WAIL_RANGES.peak),
  };
}

/** May a wail start at `now`, if the last one started at `lastAt`? */
export function wailAllowed(lastAt: number | null, now: number): boolean {
  if (lastAt === null || !Number.isFinite(lastAt) || !Number.isFinite(now)) return true;
  if (now < lastAt) return true; // a new clock
  return now - lastAt >= WAIL_GAP;
}
