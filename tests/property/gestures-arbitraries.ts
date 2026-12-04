import fc from 'fast-check';

/**
 * A finite number in [min, max]. fast-check's plain `fc.double` is uniform in the exponent,
 * so for a range like 0..600 almost every sample is near 1e-80 and the property barely
 * moves. This mixes evenly spread values with fast-check doubles and the range's edges.
 */
export function num(min: number, max: number): fc.Arbitrary<number> {
  const span = max - min;
  const mid = Math.min(Math.max(0, min), max);
  return fc.oneof(
    { weight: 6, arbitrary: fc.integer({ min: 0, max: 1_000_000 }).map((i) => min + (span * i) / 1_000_000) },
    { weight: 1, arbitrary: fc.double({ min, max, noNaN: true, noDefaultInfinity: true }) },
    { weight: 1, arbitrary: fc.constantFrom(min, max, mid) },
  );
}
