// Who is ahead of whom. One rule for the whole race, so the place on the HUD,
// the overtake events and the results table always agree.

import type { RaceState, Rival, Standing } from './types';

/**
 * Is this rival ahead of the player? A finished rival is ahead of an unfinished player.
 * Two finishers are ordered by finish time. Otherwise the one further along the road
 * is ahead. Ties go to the player.
 */
export function isAhead(rival: Rival, distance: number, playerFinishTime: number | null): boolean {
  if (rival.finishTime !== null) return playerFinishTime === null || rival.finishTime < playerFinishTime;
  return playerFinishTime === null && rival.z > distance;
}

/** Order two rivals: finishers first by time, then by distance along the road, then by id. */
function compareRivals(a: Rival, b: Rival): number {
  if (a.finishTime !== null && b.finishTime !== null) return a.finishTime - b.finishTime || a.id - b.id;
  if (a.finishTime !== null) return -1;
  if (b.finishTime !== null) return 1;
  return b.z - a.z || a.id - b.id;
}

/** Fill in every rival's `place` and work out the player's position (1 + rivals ahead). */
export function withPlaces(
  rivals: readonly Rival[],
  distance: number,
  playerFinishTime: number | null,
): { rivals: Rival[]; position: number } {
  const order = [...rivals].sort(compareRivals);
  const places = new Map<number, number>();
  let ahead = 0;
  let next = 1;
  let playerPlaced = false;
  for (const r of order) {
    if (!playerPlaced && !isAhead(r, distance, playerFinishTime)) {
      playerPlaced = true;
      next += 1; // the player takes this place
    }
    if (!playerPlaced) ahead += 1;
    places.set(r.id, next);
    next += 1;
  }
  return {
    rivals: rivals.map((r) => {
      const place = places.get(r.id) ?? r.place;
      return place === r.place ? r : { ...r, place };
    }),
    position: ahead + 1,
  };
}

/** The results table: every racer in place order. */
export function standings(state: RaceState): readonly Standing[] {
  const rows: Standing[] = state.rivals.map((r) => ({
    place: r.place,
    racer: r.id,
    name: r.name,
    finishTime: r.finishTime,
  }));
  rows.push({ place: state.position, racer: 'player', name: 'You', finishTime: state.finishTime });
  return rows.sort((a, b) => a.place - b.place);
}
