// The racer strip: where each of the eight racers sits along the current lap.
// Pure, no canvas.

import type { Box } from './hud';
import { clamp, finite } from './ride';
import type { RacerCharacter, RideSnapshot } from './ride';

export interface StripMark {
  readonly x: number; // centre of the mark on screen
  readonly along: number; // 0..1 along the lap
  readonly player: boolean;
  readonly character: RacerCharacter | null; // null for the player
  readonly ahead: boolean; // further down the road than the player
}

/** The track inside the strip: it stops short of both ends so a mark never hangs over. */
export function stripTrack(strip: Box): { from: number; to: number } {
  const inset = Math.min(strip.w / 2, strip.h * 0.6);
  return { from: strip.x + inset, to: strip.x + strip.w - inset };
}

/**
 * One mark per racer. Rivals come first, from the start of the lap to its end,
 * and the player comes last so it is drawn on top.
 */
export function stripMarks(snapshot: RideSnapshot, strip: Box): StripMark[] {
  const lap = Number.isFinite(snapshot.lapLength) && snapshot.lapLength > 0 ? snapshot.lapLength : 1;
  const track = stripTrack(strip);
  const along = (z: number): number => {
    const zz = Math.max(0, finite(z));
    return clamp((zz % lap) / lap, 0, 1);
  };
  const place = (frac: number): number => track.from + frac * (track.to - track.from);
  const own = Math.max(0, finite(snapshot.distance));
  const marks: StripMark[] = snapshot.rivals.map((rival) => {
    const frac = along(rival.z);
    return { x: place(frac), along: frac, player: false, character: rival.character, ahead: finite(rival.z) > own };
  });
  marks.sort((a, b) => a.along - b.along);
  const frac = along(snapshot.distance);
  marks.push({ x: place(frac), along: frac, player: true, character: null, ahead: false });
  return marks;
}
