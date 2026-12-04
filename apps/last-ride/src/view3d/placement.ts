// What stands beside one chunk of road, in the models' own kinds. Pure.
// The sections and the rule come from the flat world's `sceneryAt`, so both
// worlds agree on where the graveyard ends and the pumpkin field begins.

import { SEGMENT_LENGTH } from '../view/projection';
import { hash2 } from '../view/rand';
import { sceneryAt } from '../view/roadside';
import type { SceneryKind as FlatKind } from '../view/roadside';
import { CHUNK_LENGTH } from './chunks';

/** The scenery kinds of the models contract (issue #42). */
export type Kind3 =
  | 'tombstone'
  | 'cross'
  | 'dead-tree'
  | 'pumpkin'
  | 'lamp-post'
  | 'fence'
  | 'mausoleum'
  | 'scarecrow'
  | 'candles'
  | 'coffins';

export interface Placed {
  kind: Kind3;
  variant: number; // 0..3
  distance: number; // metres along the road, inside the chunk
  lateral: number; // metres right of the centre line, always beyond the road edge
  scale: number;
  turn: number; // radians about up, 0 = facing down the road
}

/** The bone arch stands this far past each lap line. */
export const ARCH_AHEAD = 14;
/** Nothing is placed nearer the road edge than this: a kart can run 1.5 m past the edge, and is 1.5 m wide. */
export const CLEAR = 2.6;
/** The flat world's pieces stand closer in than that, so each is moved out by this much. */
const MOVE_OUT = 1.8;

const SLICES = CHUNK_LENGTH / SEGMENT_LENGTH;

const KIND: Readonly<Record<FlatKind, { kind: Kind3; scale: number } | null>> = {
  'kerb-pumpkin': { kind: 'pumpkin', scale: 0.75 },
  headstone: { kind: 'tombstone', scale: 1 },
  cross: { kind: 'cross', scale: 1 },
  fence: { kind: 'fence', scale: 1 },
  crypt: { kind: 'mausoleum', scale: 1 },
  'pumpkin-pile': { kind: 'pumpkin', scale: 1.35 },
  scarecrow: { kind: 'scarecrow', scale: 1 },
  corn: { kind: 'pumpkin', scale: 0.9 },
  tree: { kind: 'dead-tree', scale: 1.15 },
  'lantern-tree': { kind: 'lamp-post', scale: 1 },
  wisp: null, // wisps are particles in the 3D world
  'gate-pillar': { kind: 'lamp-post', scale: 1.1 },
  hedge: { kind: 'fence', scale: 1 },
  'candle-post': { kind: 'candles', scale: 1 },
};

function facing(kind: Kind3, side: number, wobble: number): number {
  // + turn swings the front from down the road towards the left. A piece on the
  // right faces the road at a quarter turn; a little more and it also faces the driver.
  if (kind === 'dead-tree') return wobble * Math.PI * 2;
  if (kind === 'fence') return side * (Math.PI / 2);
  return side * (Math.PI / 2 + 0.55) + (wobble - 0.5) * 0.5;
}

/** Everything standing beside chunk `chunk`. Same answer every time. */
export function placeChunk(chunk: number, lapLength: number, halfWidth: number): Placed[] {
  const index = Number.isFinite(chunk) ? Math.max(-1e6, Math.min(1e6, Math.trunc(chunk))) : 0;
  const half = Number.isFinite(halfWidth) && halfWidth > 0 ? halfWidth : 4.5;
  const lap = Number.isFinite(lapLength) && lapLength >= 40 ? lapLength : 1200;
  const out: Placed[] = [];
  const start = index * CHUNK_LENGTH;

  for (let k = 0; k < SLICES; k += 1) {
    const slice = index * SLICES + k;
    const base = slice * SEGMENT_LENGTH;
    const along = ((base % lap) + lap) % lap;
    const nearArch = Math.abs(along - ARCH_AHEAD) < 4; // the arch's feet stand here

    const put = (kind: Kind3, lateral: number, scale: number, variant: number, salt: number): void => {
      const side = lateral < 0 ? -1 : 1;
      const reach = Math.max(half + CLEAR, Math.abs(lateral));
      if (nearArch && reach < half + 6) return;
      const jitter = hash2(slice, salt + 5);
      out.push({
        kind,
        variant: ((Math.trunc(variant) % 4) + 4) % 4,
        distance: Math.min(start + CHUNK_LENGTH - 0.05, base + 0.4 + jitter * 1.2),
        lateral: side * reach,
        scale,
        turn: facing(kind, side, hash2(slice, salt + 9)),
      });
    };

    let n = 0;
    for (const item of sceneryAt(slice, lap, half)) {
      const mapped = KIND[item.kind];
      n += 1;
      if (!mapped) continue;
      put(mapped.kind, item.x + Math.sign(item.x) * MOVE_OUT, mapped.scale * item.size, item.variant, n * 31 + (item.x < 0 ? 400 : 500));
    }

    for (const side of [-1, 1]) {
      const salt = side < 0 ? 700 : 800;
      // A lamp post every 20 metres, on alternate sides.
      const even = ((index % 2) + 2) % 2 === 0;
      if (k === 0 && even === side > 0) put('lamp-post', side * (half + 3.1), 1, slice, salt);
      // A dead wood further out, so the night has a far edge.
      const r = hash2(slice, salt + 1);
      if (r < 0.34) {
        put('dead-tree', side * (half + 15 + hash2(slice, salt + 2) * 24), 1.3 + hash2(slice, salt + 3) * 0.9, r * 97, salt + 4);
      }
      // Now and then a stack of coffins or a ring of candles.
      if (r > 0.975) put('coffins', side * (half + 4 + hash2(slice, salt + 6) * 4), 1, r * 53, salt + 7);
      else if (r > 0.95) put('candles', side * (half + 2.8), 1, r * 71, salt + 8);
    }
  }
  return out;
}
