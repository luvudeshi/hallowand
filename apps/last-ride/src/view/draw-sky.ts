// The night behind the road: sky, harvest moon, stars, bats, a witch now and
// then, three horizon layers with the mansion and the church, and the fog.
// The still parts are painted once into bitmaps when the canvas changes size.

import { box, glow, line, oval, poly } from './art-kit';
import type { Ctx } from './art-kit';
import { parallax, skyTraffic } from './effects';
import { TINTS, TOKENS, alpha, mix } from './palette';
import { HORIZON } from './projection';
import type { Viewport } from './projection';
import { makeRandom } from './rand';

interface Layer {
  image: HTMLCanvasElement;
  rate: number; // share of the sky scroll this layer moves by
  top: number; // CSS pixels from the top of the canvas
  height: number;
}

export interface Sky {
  view: Viewport;
  horizonY: number;
  unit: number; // one design pixel at 720 high
  tile: number; // width of one horizon tile, CSS pixels
  backdrop: HTMLCanvasElement | null;
  layers: Layer[];
  fog: HTMLCanvasElement | null;
  moon: { x: number; y: number; r: number };
}

function sheet(width: number, height: number, ratio: number): { image: HTMLCanvasElement; c: Ctx } | null {
  const image = document.createElement('canvas');
  image.width = Math.max(1, Math.ceil(width * ratio));
  image.height = Math.max(1, Math.ceil(height * ratio));
  const c = image.getContext('2d');
  if (!c) return null;
  c.scale(ratio, ratio);
  c.lineJoin = 'round';
  return { image, c };
}

// ---------- the still sky ----------

function paintBackdrop(c: Ctx, width: number, height: number, moon: Sky['moon'], u: number): void {
  const sky = c.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, TINTS.skyTop);
  sky.addColorStop(0.55, TINTS.skyMid);
  sky.addColorStop(1, TINTS.skyLow);
  c.fillStyle = sky;
  c.fillRect(0, 0, width, height);

  const rnd = makeRandom(1031);
  for (let i = 0; i < 150; i += 1) {
    const x = rnd() * width;
    const y = Math.pow(rnd(), 1.4) * height * 0.86;
    const r = (0.5 + rnd() * 1.0) * u;
    const tint = rnd() < 0.15 ? TOKENS.spectral : TOKENS.bone;
    oval(c, x, y, r, r, alpha(tint, 0.2 + rnd() * 0.6));
  }

  // The harvest moon: huge, low and a little orange.
  glow(c, moon.x, moon.y, moon.r * 2.6, TINTS.moon, 0.32);
  const disc = c.createRadialGradient(moon.x - moon.r * 0.3, moon.y - moon.r * 0.35, moon.r * 0.1, moon.x, moon.y, moon.r);
  disc.addColorStop(0, mix(TINTS.moon, TOKENS.bone, 0.45));
  disc.addColorStop(0.7, TINTS.moon);
  disc.addColorStop(1, mix(TINTS.moon, TINTS.moonShade, 0.55));
  c.save();
  c.beginPath();
  c.arc(moon.x, moon.y, moon.r, 0, Math.PI * 2);
  c.fillStyle = disc;
  c.fill();
  c.clip();
  const seas: readonly (readonly [number, number, number])[] = [
    [-0.38, -0.3, 0.26],
    [0.22, -0.42, 0.17],
    [0.34, 0.12, 0.3],
    [-0.2, 0.3, 0.2],
    [-0.56, 0.16, 0.12],
    [0.02, -0.06, 0.1],
  ];
  for (const [dx, dy, size] of seas) {
    oval(c, moon.x + dx * moon.r, moon.y + dy * moon.r, size * moon.r, size * moon.r * 0.86, alpha(TINTS.moonShade, 0.2), dx);
  }
  c.restore();

  // Thin cloud across the moon and the low sky.
  for (let i = 0; i < 7; i += 1) {
    const x = i < 3 ? moon.x + (rnd() - 0.5) * moon.r * 2.6 : rnd() * width;
    const y = i < 3 ? moon.y + (rnd() - 0.3) * moon.r * 1.1 : height * (0.45 + rnd() * 0.4);
    oval(c, x, y, (120 + rnd() * 200) * u, (5 + rnd() * 8) * u, alpha(TINTS.skyMid, 0.5));
  }
}

// ---------- horizon silhouettes ----------

function branch(c: Ctx, rnd: () => number, colour: string, x: number, y: number, angle: number, length: number, width: number, depth: number): void {
  const x2 = x + Math.sin(angle) * length;
  const y2 = y - Math.cos(angle) * length;
  line(c, x, y, x2, y2, colour, width);
  if (depth <= 0) return;
  const twigs = rnd() < 0.3 ? 3 : 2;
  for (let i = 0; i < twigs; i += 1) {
    const spread = (i / (twigs - 1) - 0.5) * 1.3 + (rnd() - 0.5) * 0.5;
    branch(c, rnd, colour, x2, y2, angle + spread, length * (0.52 + rnd() * 0.22), width * 0.62, depth - 1);
  }
}

function litWindow(c: Ctx, x: number, y: number, w: number, h: number, tint: string): void {
  glow(c, x + w / 2, y + h / 2, 16, tint, 0.4);
  box(c, x, y, w, h, tint);
  line(c, x + w / 2, y, x + w / 2, y + h, alpha(TOKENS.ink, 0.7), 1);
}

/** A haunted mansion, drawn in design pixels with its doorstep at (0, 0). */
function mansion(c: Ctx, colour: string): void {
  c.fillStyle = colour;
  box(c, -60, -62, 120, 64, colour);
  poly(c, [-66, -62, -42, -92, 42, -92, 66, -62], colour);
  box(c, -86, -98, 30, 100, colour);
  poly(c, [-92, -98, -71, -146, -50, -98], colour);
  box(c, 50, -82, 26, 84, colour);
  poly(c, [45, -82, 65, -122, 81, -82], colour);
  poly(c, [-18, -92, 0, -120, 18, -92], colour);
  box(c, 24, -108, 8, 18, colour);
  box(c, -36, -104, 7, 14, colour);
  line(c, -71, -146, -71, -160, colour, 1.5);
  line(c, -77, -154, -65, -156, colour, 1.5);
  // Porch.
  box(c, -16, -30, 32, 30, colour);
  poly(c, [-22, -30, 0, -44, 22, -30], colour);
  const dark = alpha(TOKENS.ink, 0.75);
  for (const [x, y, lit] of [
    [-46, -52, 1],
    [-26, -52, 0],
    [18, -52, 1],
    [38, -52, 0],
    [-46, -26, 0],
    [36, -26, 1],
  ] as const) {
    if (lit) litWindow(c, x, y, 9, 14, TOKENS.ember);
    else box(c, x, y, 9, 14, dark);
  }
  litWindow(c, -75, -82, 8, 18, TOKENS.ember);
  litWindow(c, 59, -66, 8, 16, mix(TOKENS.ember, TOKENS.emberDeep, 0.4));
  glow(c, 0, -100, 12, TOKENS.spectral, 0.4);
  oval(c, 0, -100, 4.5, 4.5, TOKENS.spectral);
  box(c, -5, -18, 10, 18, dark, 4);
}

/** A crooked church, drawn in design pixels with its door at (0, 0). */
function church(c: Ctx, colour: string): void {
  box(c, -8, -40, 70, 42, colour);
  poly(c, [-12, -40, 27, -68, 66, -40], colour);
  for (const x of [8, 26, 44]) {
    glow(c, x + 3, -22, 12, TOKENS.ember, 0.3);
    poly(c, [x, -12, x, -26, x + 3, -32, x + 6, -26, x + 6, -12], mix(TOKENS.ember, TOKENS.emberDeep, 0.3));
  }
  c.save();
  c.translate(-20, 2);
  c.rotate(-0.08);
  box(c, -12, -80, 24, 80, colour);
  poly(c, [-15, -80, 0, -132, 15, -80], colour);
  line(c, 0, -132, 0, -148, colour, 2);
  line(c, -5, -141, 5, -141, colour, 2);
  glow(c, 0, -60, 10, TOKENS.ember, 0.35);
  poly(c, [-4, -52, -4, -64, 0, -70, 4, -64, 4, -52], TOKENS.ember);
  c.restore();
}

function hills(tile: number, parts: readonly (readonly [number, number, number])[], lift: number): (x: number) => number {
  // Whole numbers of waves per tile, so the layer joins itself with no seam.
  return (x) => {
    let h = lift;
    for (const [waves, height, phase] of parts) h += Math.sin((x / tile) * Math.PI * 2 * waves + phase) * height;
    return Math.max(0, h);
  };
}

function fillHills(c: Ctx, tile: number, ground: number, depth: number, heightAt: (x: number) => number, colour: string): void {
  c.beginPath();
  c.moveTo(0, ground + depth);
  for (let x = 0; x <= tile; x += 4) c.lineTo(x, ground - heightAt(x));
  c.lineTo(tile, ground + depth);
  c.closePath();
  c.fillStyle = colour;
  c.fill();
}

/** Lay a veil of fog over what is already painted, thickest at the ground. */
function haze(c: Ctx, tile: number, top: number, bottom: number, strength: number): void {
  const g = c.createLinearGradient(0, top, 0, bottom);
  g.addColorStop(0, alpha(TINTS.fog, 0));
  g.addColorStop(1, alpha(TINTS.fog, strength));
  c.globalCompositeOperation = 'source-atop';
  c.fillStyle = g;
  c.fillRect(0, top, tile, bottom - top);
  c.globalCompositeOperation = 'source-over';
}

function paintFarHills(c: Ctx, tile: number, ground: number, depth: number, u: number): void {
  const colour = mix(TINTS.skyLow, TOKENS.ink3, 0.6);
  const heightAt = hills(tile, [[2, 16 * u, 0.4], [5, 9 * u, 1.9], [11, 4 * u, 0.3]], 34 * u);
  fillHills(c, tile, ground, depth, heightAt, colour);
  // A far graveyard on one of the hills: nothing but crosses against the sky.
  const rnd = makeRandom(77);
  for (let i = 0; i < 26; i += 1) {
    const x = (0.42 + rnd() * 0.2) * tile;
    const y = ground - heightAt(x);
    const size = (5 + rnd() * 5) * u;
    const lean = (rnd() - 0.5) * 3 * u;
    line(c, x, y + 2, x + lean, y - size, colour, 1.6 * u);
    line(c, x + lean * 0.6 - size * 0.3, y - size * 0.65, x + lean * 0.6 + size * 0.3, y - size * 0.6, colour, 1.6 * u);
  }
  haze(c, tile, ground - 60 * u, ground + depth, 0.5);
}

function paintRidge(c: Ctx, tile: number, ground: number, depth: number, u: number): void {
  const colour = mix(TOKENS.ink2, TOKENS.ink3, 0.4);
  const heightAt = hills(tile, [[1, 9 * u, 2.2], [3, 7 * u, 0.7], [7, 3 * u, 1.1]], 20 * u);
  fillHills(c, tile, ground, depth, heightAt, colour);
  const rnd = makeRandom(4242);

  const stand = (at: number, paint: () => void, size = 1): void => {
    const x = at * tile;
    c.save();
    c.translate(x, ground - heightAt(x) + 2 * u);
    c.scale(u * size, u * size);
    paint();
    c.restore();
  };

  // Dead trees along the ridge.
  for (let i = 0; i < 9; i += 1) {
    const at = (i + 0.2 + rnd() * 0.6) / 9;
    if (Math.abs(at - 0.24) < 0.07 || Math.abs(at - 0.7) < 0.05) continue;
    stand(at, () => branch(c, rnd, colour, 0, 0, (rnd() - 0.5) * 0.3, 20 + rnd() * 14, 4, 3));
  }
  // Leaning headstones and an iron fence beside the church.
  for (let i = 0; i < 12; i += 1) {
    const at = 0.735 + i * 0.011 + rnd() * 0.004;
    stand(at, () => {
      c.rotate((rnd() - 0.5) * 0.5);
      if (i % 3 === 0) {
        line(c, 0, 0, 0, -13, colour, 2.4);
        line(c, -4, -9, 4, -9, colour, 2.4);
      } else {
        box(c, -3.5, -10, 7, 12, colour, 3);
      }
    });
  }
  for (let i = 0; i < 22; i += 1) {
    const at = 0.135 + i * 0.0034;
    stand(at, () => {
      line(c, 0, 0, 0, -11, colour, 1.2);
      poly(c, [-1.6, -11, 0, -15, 1.6, -11], colour);
    });
  }
  const fenceLeft = 0.135 * tile;
  const fenceRight = (0.135 + 21 * 0.0034) * tile;
  line(c, fenceLeft, ground - heightAt(fenceLeft) - 7 * u, fenceRight, ground - heightAt(fenceRight) - 7 * u, colour, 1.2 * u);

  stand(0.24, () => mansion(c, colour), 1.05);
  stand(0.7, () => church(c, colour));
  haze(c, tile, ground - 40 * u, ground + depth, 0.34);
}

function paintTreeLine(c: Ctx, tile: number, ground: number, depth: number, u: number): void {
  const colour = mix(TOKENS.ink, TOKENS.ink2, 0.55);
  const heightAt = hills(tile, [[4, 4 * u, 0.2], [9, 3 * u, 2.6], [17, 2 * u, 1.3]], 9 * u);
  fillHills(c, tile, ground, depth, heightAt, colour);
  const rnd = makeRandom(909);
  for (let i = 0; i < 15; i += 1) {
    const x = ((i + 0.15 + rnd() * 0.7) / 15) * tile;
    const tall = (16 + rnd() * 22) * u;
    branch(c, rnd, colour, x, ground - heightAt(x) + 2 * u, (rnd() - 0.5) * 0.4, tall, (3.5 + rnd() * 2.5) * u, 3);
  }
  // A scarecrow out in the field, arms wide.
  for (const at of [0.37, 0.88]) {
    const x = at * tile;
    const y = ground - heightAt(x);
    line(c, x, y + 2 * u, x, y - 34 * u, colour, 2.4 * u);
    line(c, x - 16 * u, y - 25 * u, x + 16 * u, y - 27 * u, colour, 2.4 * u);
    oval(c, x, y - 37 * u, 5 * u, 5.5 * u, colour);
    poly(c, [x - 10 * u, y - 41 * u, x + 10 * u, y - 41 * u, x + 2 * u, y - 52 * u, x - 4 * u, y - 48 * u], colour);
    poly(c, [x - 7 * u, y - 28 * u, x + 7 * u, y - 28 * u, x + 9 * u, y - 8 * u, x - 9 * u, y - 8 * u], colour);
  }
  // Fence posts with a sagging rail.
  for (let i = 0; i < 40; i += 1) {
    const x = (i / 40) * tile;
    if (Math.floor(i / 8) % 2 === 1) continue;
    const y = ground - heightAt(x);
    line(c, x, y + 2 * u, x + (rnd() - 0.5) * 3 * u, y - (9 + rnd() * 3) * u, colour, 1.8 * u);
  }
}

function paintFog(c: Ctx, width: number, height: number): void {
  const rnd = makeRandom(555);
  for (let i = 0; i < 16; i += 1) {
    const x = rnd() * width;
    const y = height * (0.3 + rnd() * 0.4);
    const r = width * (0.07 + rnd() * 0.1);
    const strength = 0.1 + rnd() * 0.12;
    // Painted three times, one tile apart, so the band joins itself.
    for (const shift of [-width, 0, width]) {
      c.save();
      c.translate(x + shift, y);
      c.scale(1, (height * 0.28) / r);
      glow(c, 0, 0, r, TINTS.fog, strength);
      c.restore();
    }
  }
}

/** Paint everything that does not change from frame to frame. */
export function makeSky(view: Viewport, ratio: number): Sky {
  const width = Math.max(1, view.width);
  const height = Math.max(1, view.height);
  const horizonY = height * HORIZON;
  const u = height / 720;
  const tile = Math.ceil(Math.max(width * 1.5, 1600 * u));
  const r = 0.16 * Math.min(width, height * 1.6);
  const moon = { x: width * 0.3, y: horizonY - r * 0.42, r };
  const sky: Sky = { view: { width, height }, horizonY, unit: u, tile, backdrop: null, layers: [], fog: null, moon };

  const back = sheet(width, horizonY + 2, ratio);
  if (back) {
    paintBackdrop(back.c, width, horizonY + 2, moon, u);
    sky.backdrop = back.image;
  }

  const depth = 10 * u; // each layer reaches a little below the horizon
  const painters: readonly (readonly [number, number, (c: Ctx, tile: number, ground: number, depth: number, u: number) => void])[] = [
    [0.12, 84 * u, paintFarHills],
    [0.26, 230 * u, paintRidge],
    [0.5, 112 * u, paintTreeLine],
  ];
  for (const [rate, tall, paint] of painters) {
    const made = sheet(tile, tall + depth, ratio);
    if (!made) continue;
    paint(made.c, tile, tall, depth, u);
    sky.layers.push({ image: made.image, rate, top: horizonY - tall, height: tall + depth });
  }

  const fog = sheet(width, height * 0.2, ratio * 0.5);
  if (fog) {
    paintFog(fog.c, width, height * 0.2);
    sky.fog = fog.image;
  }
  return sky;
}

// ---------- each frame ----------

function bat(c: Ctx, x: number, y: number, size: number, flap: number): void {
  const tip = -flap * size * 0.5;
  c.beginPath();
  c.moveTo(x, y - size * 0.12);
  c.quadraticCurveTo(x + size * 0.5, y - size * 0.5 + tip * 0.4, x + size, y + tip);
  c.quadraticCurveTo(x + size * 0.72, y + tip * 0.5 + size * 0.02, x + size * 0.6, y + size * 0.22 + tip * 0.4);
  c.quadraticCurveTo(x + size * 0.42, y + size * 0.02, x + size * 0.28, y + size * 0.2);
  c.quadraticCurveTo(x + size * 0.12, y + size * 0.04, x, y + size * 0.26);
  c.quadraticCurveTo(x - size * 0.12, y + size * 0.04, x - size * 0.28, y + size * 0.2);
  c.quadraticCurveTo(x - size * 0.42, y + size * 0.02, x - size * 0.6, y + size * 0.22 + tip * 0.4);
  c.quadraticCurveTo(x - size * 0.72, y + tip * 0.5 + size * 0.02, x - size, y + tip);
  c.quadraticCurveTo(x - size * 0.5, y - size * 0.5 + tip * 0.4, x, y - size * 0.12);
  c.fillStyle = TOKENS.ink;
  c.fill();
  // Ears.
  poly(c, [x - size * 0.1, y - size * 0.1, x - size * 0.08, y - size * 0.3, x, y - size * 0.14, x + size * 0.08, y - size * 0.3, x + size * 0.1, y - size * 0.1], TOKENS.ink);
}

function skyWitch(c: Ctx, x: number, y: number, s: number): void {
  c.save();
  c.translate(x, y);
  c.scale(s, s);
  c.rotate(-0.06);
  // A lantern on the broom's nose lets her be seen against the dark.
  glow(c, 34, -2, 22, TOKENS.ember, 0.5);
  oval(c, 34, -2, 2.4, 3, TINTS.flame);
  const ink = TOKENS.ink;
  const rim = alpha(TOKENS.boneDim, 0.5);
  line(c, -34, 3, 34, 0, ink, 2.4);
  poly(c, [-34, 3, -56, -4, -58, 3, -56, 10], ink, rim, 0.8); // bristles
  poly(c, [-6, 2, 2, -22, 12, -20, 14, 2], ink, rim, 0.8); // body, leaning in
  poly(c, [-4, -6, -30, -14, -22, -2, -32, 4, -8, 4], ink, rim, 0.8); // cloak streaming back
  oval(c, 9, -25, 5, 5.5, ink);
  poly(c, [-1, -28, 20, -29, 12, -31, 6, -48, 2, -31], ink, rim, 0.8); // hat
  line(c, 12, -14, 24, -2, ink, 2.2); // arm to the broom
  c.restore();
}

/** Sky, moon, things that fly, and the three horizon layers. */
export function drawSky(c: Ctx, sky: Sky, time: number, scroll: number, reduced: boolean): void {
  const { width, height } = sky.view;
  if (sky.backdrop) c.drawImage(sky.backdrop, 0, 0, width, sky.horizonY + 2);
  else {
    c.fillStyle = TINTS.skyMid;
    c.fillRect(0, 0, width, sky.horizonY + 2);
  }

  const traffic = skyTraffic(time, reduced);
  const { moon, unit } = sky;
  for (const b of traffic.bats) {
    const x = moon.x + (b.u - 0.5) * moon.r * 3.4;
    const y = moon.y - moon.r * 0.95 + b.v * moon.r * 1.5;
    bat(c, x, y, 11 * unit * b.size, b.flap);
  }
  if (traffic.witch) {
    const x = (traffic.witch.u * 1.3 - 0.15) * width;
    const y = moon.y - moon.r * 0.4 + (traffic.witch.v - 0.22) * height * 0.5;
    skyWitch(c, x, y, unit * 1.15);
  }

  for (const layer of sky.layers) {
    const off = parallax(scroll, layer.rate, sky.tile, reduced);
    c.drawImage(layer.image, -off, layer.top, sky.tile, layer.height);
    if (sky.tile - off < width) c.drawImage(layer.image, sky.tile - off, layer.top, sky.tile, layer.height);
  }
}

/** One band of ground fog. `band` 0 lies on the horizon, 1 is nearer and lower. */
export function drawGroundFog(c: Ctx, sky: Sky, time: number, band: 0 | 1, reduced: boolean): void {
  if (!sky.fog) return;
  const { width, height } = sky.view;
  const tall = height * (band === 0 ? 0.16 : 0.24);
  const top = sky.horizonY + height * (band === 0 ? -0.07 : 0.03);
  const speed = band === 0 ? 9 : -15;
  const raw = reduced ? width * (band === 0 ? 0.2 : 0.6) : (time * speed * sky.unit) % width;
  const off = raw < 0 ? raw + width : raw;
  c.globalAlpha = band === 0 ? 0.9 : 0.7;
  c.drawImage(sky.fog, off - width, top, width, tall);
  c.drawImage(sky.fog, off, top, width, tall);
  c.globalAlpha = 1;
}
