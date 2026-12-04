// Bitmap cache. Every piece of art is drawn once into an offscreen canvas and
// then stamped each frame with drawImage, which is what keeps the scene at 60 fps.

import type { Ctx } from './art-kit';
import { ACCENTS, RACER, drawRacer } from './art-racers';
import { BONE_ARCH, FLOATING_CANDLE, OBSTACLES, SCENERY } from './art-scenery';
import type { Piece } from './art-scenery';
import type { SpriteBox } from './projection';
import { RIVAL_CHARACTERS, clamp } from './ride';
import type { ObstacleKind, RacerCharacter } from './ride';
import type { SceneryKind } from './roadside';

export interface Sprite {
  readonly image: HTMLCanvasElement;
  readonly w: number; // metres wide
  readonly h: number; // metres tall, the part below the ground line included
  readonly base: number; // metres below the ground line
}

const MAX_SIDE = 1024; // pixels: no bitmap is larger than this on a side

function render(piece: Pick<Piece, 'w' | 'h' | 'base' | 'ppm'>, quality: number, draw: (c: Ctx) => void): Sprite | null {
  const tall = piece.h + piece.base;
  const ppm = Math.min(piece.ppm * quality, MAX_SIDE / piece.w, MAX_SIDE / tall);
  const image = document.createElement('canvas');
  image.width = Math.max(1, Math.ceil(piece.w * ppm));
  image.height = Math.max(1, Math.ceil(tall * ppm));
  const c = image.getContext('2d');
  if (!c) return null;
  c.translate(image.width / 2, piece.h * ppm);
  c.scale(ppm, ppm);
  c.lineJoin = 'round';
  draw(c);
  return { image, w: piece.w, h: tall, base: piece.base };
}

export interface Sprites {
  scenery(kind: SceneryKind, variant: number): Sprite | null;
  obstacle(kind: ObstacleKind, spent: boolean): Sprite | null;
  rival(character: RacerCharacter): Sprite | null;
  readonly arch: Sprite | null;
  readonly candle: Sprite | null;
}

/**
 * Draw every piece once. `quality` (0.5..1.5) scales the bitmaps: pass the pixel
 * ratio times the HUD scale so a small canvas does not pay for large bitmaps.
 */
export function makeSprites(quality: number): Sprites {
  const q = clamp(quality, 0.5, 1.5);
  const scenery = new Map<string, Sprite | null>();
  const obstacles = new Map<string, Sprite | null>();
  const rivals = new Map<RacerCharacter, Sprite | null>();

  for (const kind of Object.keys(SCENERY) as SceneryKind[]) {
    const piece = SCENERY[kind];
    for (let v = 0; v < piece.variants; v += 1) scenery.set(`${kind}:${v}`, render(piece, q, (c) => piece.draw(c, v)));
  }
  for (const kind of Object.keys(OBSTACLES) as ObstacleKind[]) {
    const piece = OBSTACLES[kind];
    for (let v = 0; v < 2; v += 1) obstacles.set(`${kind}:${v}`, render(piece, q, (c) => piece.draw(c, v)));
  }
  for (const character of RIVAL_CHARACTERS) rivals.set(character, render(RACER, q, (c) => drawRacer(c, character)));

  return {
    scenery(kind, variant) {
      const variants = SCENERY[kind].variants;
      const v = ((Math.trunc(variant) % variants) + variants) % variants;
      return scenery.get(`${kind}:${v}`) ?? null;
    },
    obstacle(kind, spent) {
      return obstacles.get(`${kind}:${spent ? 1 : 0}`) ?? null;
    },
    rival(character) {
      return rivals.get(character) ?? null;
    },
    arch: render(BONE_ARCH, q, (c) => BONE_ARCH.draw(c, 0)),
    candle: render(FLOATING_CANDLE, q, (c) => FLOATING_CANDLE.draw(c, 0)),
  };
}

/** Stamp a sprite into a projected box, thinner the deeper it stands in the fog. */
export function stamp(c: Ctx, sprite: Sprite, box: SpriteBox, flip = false, opacity = 1): void {
  const a = clamp(opacity, 0, 1) * (1 - box.fog * 0.9);
  if (a <= 0.01 || box.width < 0.5 || box.height < 0.5) return;
  c.globalAlpha = a;
  if (flip) {
    c.save();
    c.translate(box.x + box.width / 2, 0);
    c.scale(-1, 1);
    c.drawImage(sprite.image, -box.width / 2, box.y, box.width, box.height);
    c.restore();
  } else {
    c.drawImage(sprite.image, box.x, box.y, box.width, box.height);
  }
  c.globalAlpha = 1;
}

/** Each racer's colour, for marks that are not sprites. */
export const RACER_ACCENTS = ACCENTS;
