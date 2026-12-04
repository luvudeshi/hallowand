// Every texture of the 3D world, painted on small canvases at load time. No files.
// Only called from makeRenderer3d, so nothing here runs in Node.

import { CanvasTexture, ClampToEdgeWrapping, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace } from 'three';
import { makeRandom } from '../view/rand';
import { TINTS3, TOKENS3, css3, mix3, rgba3 } from './palette3d';

/** Metres of road one repeat of the road texture covers. */
export const ROAD_TILE = 12;

function canvas(width: number, height: number): { el: HTMLCanvasElement; c: CanvasRenderingContext2D } {
  const el = document.createElement('canvas');
  el.width = width;
  el.height = height;
  const c = el.getContext('2d');
  if (!c) throw new Error('no 2D canvas for textures');
  return { el, c };
}

function finish(el: HTMLCanvasElement, repeat: boolean, anisotropy: number): CanvasTexture {
  const texture = new CanvasTexture(el);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = ClampToEdgeWrapping;
  texture.wrapT = repeat ? RepeatWrapping : ClampToEdgeWrapping;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.anisotropy = anisotropy;
  texture.needsUpdate = true;
  return texture;
}

function paintLines(c: CanvasRenderingContext2D, w: number, h: number, colour: string, lanes: number): void {
  c.fillStyle = colour;
  const edge = w * 0.018;
  c.fillRect(w * 0.022, 0, edge, h);
  c.fillRect(w * (1 - 0.022) - edge, 0, edge, h);
  const dash = w * 0.014;
  for (let lane = 1; lane < lanes; lane += 1) {
    const x = (w * lane) / lanes - dash / 2;
    c.fillRect(x, 0, dash, h * 0.36); // a dash of 4.3 m in every 12 m
  }
}

/** Asphalt with grain, worn lanes, edge lines and lane dashes. U runs across the road, V along it. */
export function roadTexture(lanes: number, anisotropy: number): CanvasTexture {
  const { el, c } = canvas(512, 512);
  const random = makeRandom(41);
  c.fillStyle = css3(TINTS3.asphalt);
  c.fillRect(0, 0, 512, 512);
  // Grain: light and dark flecks.
  for (let i = 0; i < 9000; i += 1) {
    const light = random() < 0.5;
    c.fillStyle = rgba3(light ? TOKENS3.boneDim : TOKENS3.ink, 0.05 + random() * 0.16);
    const size = 1 + random() * 2.2;
    c.fillRect(random() * 512, random() * 512, size, size);
  }
  // Darker bands where wheels run, one pair per lane.
  for (let lane = 0; lane < lanes; lane += 1) {
    for (const offset of [0.3, 0.7]) {
      const x = ((lane + offset) / lanes) * 512;
      const band = c.createLinearGradient(x - 26, 0, x + 26, 0);
      band.addColorStop(0, rgba3(TOKENS3.ink, 0));
      band.addColorStop(0.5, rgba3(TOKENS3.ink, 0.2));
      band.addColorStop(1, rgba3(TOKENS3.ink, 0));
      c.fillStyle = band;
      c.fillRect(x - 26, 0, 52, 512);
    }
  }
  // A few cracks and patches.
  c.strokeStyle = rgba3(TOKENS3.ink, 0.4);
  c.lineWidth = 1.2;
  for (let i = 0; i < 7; i += 1) {
    let x = random() * 512;
    let y = random() * 512;
    c.beginPath();
    c.moveTo(x, y);
    for (let k = 0; k < 6; k += 1) {
      x += (random() - 0.5) * 50;
      y += random() * 34;
      c.lineTo(x, y);
    }
    c.stroke();
  }
  paintLines(c, 512, 512, rgba3(TINTS3.line, 0.9), lanes);
  // Wear on the paint.
  for (let i = 0; i < 1500; i += 1) {
    c.fillStyle = rgba3(TINTS3.asphalt, 0.35);
    c.fillRect(random() * 512, random() * 512, 2, 2);
  }
  return finish(el, true, anisotropy);
}

/** Only the painted lines, on black: a faint glow so the lines read at night. */
export function roadLineTexture(lanes: number, anisotropy: number): CanvasTexture {
  const { el, c } = canvas(256, 256);
  c.fillStyle = '#000000';
  c.fillRect(0, 0, 256, 256);
  paintLines(c, 256, 256, css3(TINTS3.line), lanes);
  return finish(el, true, anisotropy);
}

/** A checked band for the lap line. */
export function lapLineTexture(anisotropy: number): CanvasTexture {
  const { el, c } = canvas(256, 64);
  const cols = 18;
  const rows = 4;
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      c.fillStyle = css3((x + y) % 2 === 0 ? TOKENS3.bone : TOKENS3.ink2);
      c.fillRect((x * 256) / cols, (y * 64) / rows, 256 / cols + 1, 64 / rows + 1);
    }
  }
  return finish(el, false, anisotropy);
}

/** A soft round dot, white, for glows and sparks. */
export function dotTexture(): CanvasTexture {
  const { el, c } = canvas(64, 64);
  const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255, 255, 255, 1)');
  g.addColorStop(0.25, 'rgba(255, 255, 255, 0.55)');
  g.addColorStop(0.6, 'rgba(255, 255, 255, 0.12)');
  g.addColorStop(1, 'rgba(255, 255, 255, 0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 64, 64);
  return finish(el, false, 1);
}

/** A soft, lumpy blob, white, for clouds and ground fog. */
export function blobTexture(seed: number): CanvasTexture {
  const { el, c } = canvas(256, 256);
  const random = makeRandom(seed);
  for (let i = 0; i < 26; i += 1) {
    const x = 128 + (random() - 0.5) * 150;
    const y = 128 + (random() - 0.5) * 70;
    const r = 26 + random() * 44;
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(255, 255, 255, 0.2)');
    g.addColorStop(1, 'rgba(255, 255, 255, 0)');
    c.fillStyle = g;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  return finish(el, false, 1);
}

/** The harvest moon: a warm disc with seas and craters, darker towards one limb. */
export function moonTexture(): CanvasTexture {
  const { el, c } = canvas(512, 512);
  const random = makeRandom(7);
  c.beginPath();
  c.arc(256, 256, 250, 0, Math.PI * 2);
  c.clip();
  const g = c.createRadialGradient(200, 200, 30, 256, 256, 260);
  g.addColorStop(0, css3(mix3(TINTS3.moon, TOKENS3.bone, 0.5)));
  g.addColorStop(0.7, css3(TINTS3.moon));
  g.addColorStop(1, css3(TINTS3.moonShade));
  c.fillStyle = g;
  c.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 9; i += 1) {
    const x = 90 + random() * 330;
    const y = 90 + random() * 330;
    const r = 26 + random() * 62;
    const sea = c.createRadialGradient(x, y, 0, x, y, r);
    sea.addColorStop(0, rgba3(TINTS3.moonShade, 0.34));
    sea.addColorStop(1, rgba3(TINTS3.moonShade, 0));
    c.fillStyle = sea;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 26; i += 1) {
    const x = 60 + random() * 390;
    const y = 60 + random() * 390;
    const r = 3 + random() * 11;
    c.fillStyle = rgba3(TOKENS3.emberDeep, 0.16);
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = rgba3(TOKENS3.bone, 0.2);
    c.lineWidth = 1.2;
    c.beginPath();
    c.arc(x, y, r, 0.6, 2.6);
    c.stroke();
  }
  return finish(el, false, 1);
}

/** A wide, soft glow for the moon's halo and for pools of lamp light. */
export function haloTexture(): CanvasTexture {
  const { el, c } = canvas(128, 128);
  const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255, 255, 255, 0.9)');
  g.addColorStop(0.3, 'rgba(255, 255, 255, 0.35)');
  g.addColorStop(0.65, 'rgba(255, 255, 255, 0.08)');
  g.addColorStop(1, 'rgba(255, 255, 255, 0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 128, 128);
  return finish(el, false, 1);
}
