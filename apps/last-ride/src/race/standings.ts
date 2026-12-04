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

/** A human kart, for placing. */
export interface HumanPlace {
  readonly distance: number;
  readonly finishTime: number | null;
}

/**
 * Two players: places for every kart, rivals and humans. Finishers first by time, then by
 * distance along the road. A human against a rival keeps the rule of `isAhead` (ties go to the
 * human); two humans level go to the lower index; two rivals level to the lower id.
 * With one human this gives what `withPlaces` gives.
 */
export function placeAll(
  rivals: readonly Rival[],
  humans: readonly HumanPlace[],
): { rivals: Rival[]; positions: number[] } {
  type Entry = { readonly done: number; readonly key: number; readonly kind: number; readonly index: number };
  const entry = (finishTime: number | null, distance: number, kind: number, index: number): Entry =>
    finishTime !== null
      ? { done: 0, key: finishTime, kind, index }
      : { done: 1, key: -distance, kind, index };
  const entries: Entry[] = [
    ...humans.map((h, i) => entry(h.finishTime, h.distance, 0, i)),
    ...rivals.map((r, i) => entry(r.finishTime, r.z, 1, i)),
  ];
  entries.sort((a, b) => {
    if (a.done !== b.done) return a.done - b.done;
    if (a.key !== b.key) return a.key - b.key;
    if (a.kind !== b.kind) return a.kind - b.kind;
    if (a.kind === 1) return (rivals[a.index] as Rival).id - (rivals[b.index] as Rival).id;
    return a.index - b.index;
  });
  const positions = humans.map(() => 0);
  const places = rivals.map(() => 0);
  entries.forEach((e, n) => {
    if (e.kind === 0) positions[e.index] = n + 1;
    else places[e.index] = n + 1;
  });
  return {
    rivals: rivals.map((r, i) => {
      const place = places[i] as number;
      return place === r.place ? r : { ...r, place };
    }),
    positions,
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
  rows.push({ place: state.position, racer: 'player', name: 'Kiro', finishTime: state.finishTime });
  return rows.sort((a, b) => a.place - b.place);
}
