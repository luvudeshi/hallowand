// Which sounds to play for one step of a two-player race. Pure.
// Both seats hear the same countdown and "go", so each plays once. Any other event type also
// plays at most once per step, whichever seat it came from: two hits in the same sixtieth of a
// second sound like one, only louder and harsher.

import type { RideEvent } from '../ride';

export function duelSounds(seat0: readonly RideEvent[], seat1: readonly RideEvent[]): RideEvent[] {
  const seen = new Set<RideEvent['type']>();
  const out: RideEvent[] = [];
  for (const event of [...seat0, ...seat1]) {
    if (seen.has(event.type)) continue;
    seen.add(event.type);
    out.push(event);
  }
  return out;
}
