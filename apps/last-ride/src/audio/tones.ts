// Tone maths for the synth. Pure, so the ranges can be property-tested.

export const ENGINE_MIN_HZ = 46;
export const ENGINE_MAX_HZ = 148;

function ratio(speed: number, topSpeed: number): number {
  const top = Number.isFinite(topSpeed) && topSpeed > 0 ? topSpeed : 1;
  const v = Number.isFinite(speed) ? speed : 0;
  return Math.max(0, Math.min(1, v / top));
}

/** Engine pitch for a speed. Rises with speed and stays in ENGINE_MIN_HZ..ENGINE_MAX_HZ. */
export function engineHz(speed: number, topSpeed: number): number {
  return ENGINE_MIN_HZ + (ENGINE_MAX_HZ - ENGINE_MIN_HZ) * Math.pow(ratio(speed, topSpeed), 0.8);
}

/** Engine loudness 0..1: a purr when idle, fuller with speed and with the gas held. */
export function engineLevel(speed: number, topSpeed: number, gas: boolean): number {
  return Math.max(0, Math.min(1, 0.22 + 0.48 * ratio(speed, topSpeed) + (gas ? 0.3 : 0)));
}

// A minor pentatonic run, so a string of lanterns climbs a little tune.
const CHIME_NOTES = [880, 1046.5, 1174.66, 1318.51, 1567.98] as const;

/** The chime for the n-th lantern. */
export function chimeHz(lanterns: number): number {
  const n = Number.isFinite(lanterns) ? Math.max(1, Math.floor(lanterns)) : 1;
  return CHIME_NOTES[(n - 1) % CHIME_NOTES.length] ?? 880;
}
