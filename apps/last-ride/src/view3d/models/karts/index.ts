// Picks the kart for a racer id and rigs it. Ids are matched loosely, because the race
// knows its rivals by kind ('witch'), by number (0 to 6) and by name ('Granny Hex').

import { ROSTER } from '../../../race/roster';
import type { KartModel } from '../types';
import { ghostKart } from './ghost';
import { mummyKart } from './mummy';
import { plainKart } from './plain';
import { pumpkinKart } from './pumpkin';
import { reaperKart } from './reaper';
import { rigKart } from './rig';
import type { KartSpec } from './rig';
import { scarecrowKart } from './scarecrow';
import { skeletonKart } from './skeleton';
import { vampireKart } from './vampire';
import { witchKart } from './witch';

const BUILDERS: Readonly<Record<string, () => KartSpec>> = {
  player: ghostKart,
  witch: witchKart,
  skeleton: skeletonKart,
  pumpkin: pumpkinKart,
  vampire: vampireKart,
  mummy: mummyKart,
  scarecrow: scarecrowKart,
  reaper: reaperKart,
};

/** The ids `buildKart` knows: the player first, then the rival kinds in ROSTER order. */
export const RACER_IDS: readonly string[] = ['player', ...ROSTER.map((racer) => racer.kind)];

const ALIASES: Readonly<Record<string, string>> = {
  ghost: 'player',
  you: 'player',
  'pumpkin-head': 'pumpkin',
};

/** The known id for whatever the caller passed, or 'plain'. */
export function racerKey(racerId: string): string {
  const id = String(racerId).trim().toLowerCase();
  if (Object.prototype.hasOwnProperty.call(BUILDERS, id)) return id;
  if (Object.prototype.hasOwnProperty.call(ALIASES, id)) return ALIASES[id] ?? 'plain';
  if (/^[0-9]$/.test(id)) {
    const racer = ROSTER[Number(id)];
    if (racer) return racer.kind;
  }
  for (const racer of ROSTER) if (racer.name.toLowerCase() === id) return racer.kind;
  return 'plain';
}

export function buildKart(racerId: string): KartModel {
  const key = racerKey(racerId);
  const builder = BUILDERS[key] ?? plainKart;
  try {
    return rigKart(key, builder());
  } catch {
    return rigKart('plain', plainKart());
  }
}
