// What stands beside the road, as a fixed rule of the road position. Pure.
// Each lap has four sections, so three laps feel like going round a place.

import { SEGMENT_LENGTH } from './projection';
import { hash2 } from './rand';

export type Section = 'graveyard' | 'pumpkin-field' | 'dead-forest' | 'mansion-gates';

export const SECTIONS: readonly Section[] = ['graveyard', 'pumpkin-field', 'dead-forest', 'mansion-gates'];

export type SceneryKind =
  | 'kerb-pumpkin'
  | 'headstone'
  | 'cross'
  | 'fence'
  | 'crypt'
  | 'pumpkin-pile'
  | 'scarecrow'
  | 'corn'
  | 'tree'
  | 'lantern-tree'
  | 'wisp'
  | 'gate-pillar'
  | 'hedge'
  | 'candle-post';

/** The kinds each section may hold. Kerb pumpkins line every section. */
export const SECTION_KINDS: Readonly<Record<Section, readonly SceneryKind[]>> = {
  graveyard: ['kerb-pumpkin', 'headstone', 'cross', 'fence', 'crypt'],
  'pumpkin-field': ['kerb-pumpkin', 'pumpkin-pile', 'scarecrow', 'corn'],
  'dead-forest': ['kerb-pumpkin', 'tree', 'lantern-tree', 'wisp'],
  'mansion-gates': ['kerb-pumpkin', 'gate-pillar', 'hedge', 'candle-post'],
};

export interface SceneryItem {
  kind: SceneryKind;
  x: number; // metres from the road centre, always beyond the road edge
  size: number; // 0.8..1.25, multiplies the piece's own size
  flip: boolean; // mirror the piece
  variant: number; // 0..3, picks one of the drawn variants
}

export const MAX_SCENERY_PER_SLICE = 6;
const KERB_EVERY = 4; // slices between kerb jack-o'-lanterns

function lapOf(lapLength: number): number {
  return Number.isFinite(lapLength) && lapLength >= 4 * SEGMENT_LENGTH ? lapLength : 1200;
}

/** Which section the road position `z` lies in. Depends only on z mod lapLength. */
export function sectionAt(z: number, lapLength: number): Section {
  const lap = lapOf(lapLength);
  const zz = Number.isFinite(z) ? z : 0;
  const along = ((zz % lap) + lap) % lap;
  const index = Math.min(3, Math.floor((along / lap) * 4));
  return SECTIONS[index] ?? 'graveyard';
}

/** The scenery standing on slice line `sliceIndex`. Same answer every time. */
export function sceneryAt(sliceIndex: number, lapLength: number, roadHalfWidth: number): SceneryItem[] {
  const lap = lapOf(lapLength);
  const slicesPerLap = Math.max(4, Math.round(lap / SEGMENT_LENGTH));
  const raw = Number.isFinite(sliceIndex) ? Math.trunc(sliceIndex) : 0;
  // Fold the index into one lap so every lap looks the same.
  const i = ((raw % slicesPerLap) + slicesPerLap) % slicesPerLap;
  const half = Number.isFinite(roadHalfWidth) && roadHalfWidth > 0 ? roadHalfWidth : 4.5;
  const section = sectionAt(i * SEGMENT_LENGTH, lap);
  const items: SceneryItem[] = [];

  const put = (kind: SceneryKind, side: number, beyond: number, salt: number): void => {
    items.push({
      kind,
      x: side * (half + Math.max(0.6, beyond)),
      size: 0.8 + 0.45 * hash2(i, salt + 11),
      flip: hash2(i, salt + 23) < 0.5,
      variant: Math.floor(hash2(i, salt + 37) * 4) % 4,
    });
  };

  if (i % KERB_EVERY === 0) {
    put('kerb-pumpkin', -1, 0.9, 1);
    put('kerb-pumpkin', 1, 0.9, 2);
  }

  for (const side of [-1, 1]) {
    const salt = side < 0 ? 100 : 200;
    const r = hash2(i, salt);
    const far = hash2(i, salt + 1);
    switch (section) {
      case 'graveyard':
        if (i % 2 === 0) put('fence', side, 2.4, salt + 2);
        if (r < 0.5) put(far < 0.3 ? 'cross' : 'headstone', side, 3.6 + far * 10, salt + 3);
        else if (r > 0.965) put('crypt', side, 9 + far * 6, salt + 4);
        break;
      case 'pumpkin-field':
        if (r < 0.42) put('corn', side, 3.2 + far * 11, salt + 2);
        else if (r < 0.74) put('pumpkin-pile', side, 2.6 + far * 9, salt + 3);
        else if (r > 0.93) put('scarecrow', side, 3.8 + far * 5, salt + 4);
        break;
      case 'dead-forest':
        if (r < 0.5) put('tree', side, 3 + far * 11, salt + 2);
        else if (r < 0.6) put('lantern-tree', side, 2.4 + far * 2.5, salt + 3);
        else if (r > 0.9) put('wisp', side, 2 + far * 7, salt + 4);
        break;
      case 'mansion-gates':
        if (i % 6 === 0) put('gate-pillar', side, 2, salt + 2);
        else if (i % 2 === 0) put('hedge', side, 2.9, salt + 3);
        if (r > 0.86) put('candle-post', side, 1.5, salt + 4);
        break;
    }
  }
  return items.slice(0, MAX_SCENERY_PER_SLICE);
}

/**
 * The world position of the next lap line the camera can see, or null.
 * Lap lines sit at every whole multiple of the lap length, the start line included.
 */
export function lapLineAhead(cameraZ: number, lapLength: number, drawDistance: number): number | null {
  if (!Number.isFinite(cameraZ) || !Number.isFinite(lapLength) || lapLength <= 0) return null;
  const line = Math.ceil(cameraZ / lapLength) * lapLength;
  return line - cameraZ <= drawDistance ? line : null;
}
