// The ground: verge, road strip, kerbs, lane dashes, the chequered lap line and
// the headlight cone. Thin canvas calls over the slices projection.ts worked out.

import type { Ctx } from './art-kit';
import { TINTS, TOKENS, alpha, mix } from './palette';
import { DRAW_DISTANCE, KART_DEPTH, NEAR, fogAt, offsetAt, scaleAt, screenY } from './projection';
import type { Camera, RoadSlice, Viewport } from './projection';
import { clamp } from './ride';
import { sectionAt } from './roadside';
import type { Section } from './roadside';

export interface RoadShape {
  halfWidth: number; // metres
  laneWidth: number;
  lanes: number;
}

const FOG_STEPS = 24;
const fogged = new Map<string, string>();

/** `colour` seen through `fog` (0..1). Cached, so a frame makes no new strings. */
export function inFog(colour: string, fog: number): string {
  const step = Math.round(clamp(fog, 0, 1) * FOG_STEPS);
  if (step === 0) return colour;
  const key = `${colour}${step}`;
  let seen = fogged.get(key);
  if (seen === undefined) {
    seen = mix(colour, TINTS.fog, (step / FOG_STEPS) * 0.92);
    fogged.set(key, seen);
  }
  return seen;
}

// The verge changes with the section of the lap, so each one has its own ground.
const VERGE: Readonly<Record<Section, readonly [string, string]>> = {
  graveyard: [TINTS.verge, TINTS.vergeAlt],
  'pumpkin-field': [mix(TINTS.verge, TOKENS.emberDeep, 0.12), mix(TINTS.vergeAlt, TOKENS.emberDeep, 0.17)],
  'dead-forest': [mix(TINTS.verge, TINTS.moss, 0.3), mix(TINTS.vergeAlt, TINTS.moss, 0.38)],
  'mansion-gates': [mix(TINTS.verge, TOKENS.ink3, 0.5), mix(TINTS.vergeAlt, TOKENS.boneDim, 0.07)],
};

const KERB_LIGHT = mix(TOKENS.bone, TOKENS.ink3, 0.3);
const KERB_DARK = TOKENS.emberDeep;
const DASH = mix(TOKENS.boneDim, TOKENS.ink3, 0.2);
const KERB_WIDTH = 0.4; // metres
const DASH_WIDTH = 0.16;

function quad(c: Ctx, nearLeft: number, nearRight: number, nearY: number, farLeft: number, farRight: number, farY: number, fill: string): void {
  c.beginPath();
  c.moveTo(nearLeft, nearY);
  c.lineTo(nearRight, nearY);
  c.lineTo(farRight, farY);
  c.lineTo(farLeft, farY);
  c.closePath();
  c.fillStyle = fill;
  c.fill();
}

/** Verge and road, far to near. */
export function drawGround(c: Ctx, view: Viewport, camera: Camera, slices: readonly RoadSlice[], lapLength: number, road: RoadShape): void {
  c.fillStyle = inFog(TINTS.verge, 1);
  c.fillRect(0, camera.horizonY, view.width, view.height - camera.horizonY);

  for (let i = slices.length - 2; i >= 0; i -= 1) {
    const near = slices[i];
    const far = slices[i + 1];
    if (!near || !far) continue;
    const alt = Math.floor(near.index / 2) % 2 === 0;
    const fog = near.fog;
    const farY = far.y - 0.6; // a small overlap hides the seams between bands
    const nearY = i === 0 ? Math.max(near.y, view.height) : near.y;

    const verge = VERGE[sectionAt(near.z, lapLength)];
    c.fillStyle = inFog(alt ? verge[0] : verge[1], fog);
    c.fillRect(0, farY, view.width, nearY - farY);

    const nearKerb = near.halfWidth + KERB_WIDTH * near.scale;
    const farKerb = far.halfWidth + KERB_WIDTH * far.scale;
    quad(c, near.x - nearKerb, near.x + nearKerb, nearY, far.x - farKerb, far.x + farKerb, farY, inFog(alt ? KERB_LIGHT : KERB_DARK, fog));
    quad(c, near.x - near.halfWidth, near.x + near.halfWidth, nearY, far.x - far.halfWidth, far.x + far.halfWidth, farY, inFog(alt ? TINTS.road : TINTS.roadAlt, fog));

    if (alt && fog < 0.9) {
      const dash = inFog(DASH, fog);
      for (let lane = 1; lane < road.lanes; lane += 1) {
        const at = -road.halfWidth + lane * road.laneWidth;
        const nearX = near.x + at * near.scale;
        const farX = far.x + at * far.scale;
        const nearHalf = (DASH_WIDTH / 2) * near.scale;
        const farHalf = (DASH_WIDTH / 2) * far.scale;
        quad(c, nearX - nearHalf, nearX + nearHalf, nearY, farX - farHalf, farX + farHalf, farY, dash);
      }
    }
  }
}

const CHEQUER_COLUMNS = 12;
const CHEQUER_ROWS = 2;
const CHEQUER_DEPTH = 1.1; // metres per row

/** The chequered band across the road at world position `lineZ`. */
export function drawLapLine(c: Ctx, camera: Camera, slices: readonly RoadSlice[], lineZ: number, halfWidth: number): void {
  for (let row = CHEQUER_ROWS - 1; row >= 0; row -= 1) {
    const nearDepth = Math.max(NEAR, lineZ + row * CHEQUER_DEPTH - camera.z);
    const farDepth = lineZ + (row + 1) * CHEQUER_DEPTH - camera.z;
    if (farDepth <= nearDepth || nearDepth > DRAW_DISTANCE) continue;
    const nearScale = scaleAt(camera, nearDepth);
    const farScale = scaleAt(camera, farDepth);
    const nearCentre = camera.centreX + (offsetAt(slices, nearDepth) - camera.x) * nearScale;
    const farCentre = camera.centreX + (offsetAt(slices, farDepth) - camera.x) * farScale;
    const nearY = screenY(camera, nearDepth);
    const farY = screenY(camera, farDepth);
    const fog = fogAt(nearDepth);
    const light = inFog(TOKENS.bone, fog);
    const dark = inFog(TOKENS.ink, fog);
    const step = (halfWidth * 2) / CHEQUER_COLUMNS;
    for (let col = 0; col < CHEQUER_COLUMNS; col += 1) {
      const left = -halfWidth + col * step;
      const right = left + step;
      quad(
        c,
        nearCentre + left * nearScale,
        nearCentre + right * nearScale,
        nearY,
        farCentre + left * farScale,
        farCentre + right * farScale,
        farY,
        (col + row) % 2 === 0 ? light : dark,
      );
    }
  }
}

const BEAM_DEPTHS = [KART_DEPTH + 0.6, 11, 15, 21, 29, 40, 54] as const;
const BEAM_HALF = [0.7, 1.3, 1.9, 2.6, 3.4, 4.3, 5.2] as const;
const BEAM = mix(TOKENS.bone, TOKENS.ember, 0.2);

/** The headlight cone on the road ahead of the kart. `strength` is 0..1. */
export function drawHeadlights(c: Ctx, camera: Camera, slices: readonly RoadSlice[], kartX: number, strength: number): void {
  const home = offsetAt(slices, KART_DEPTH);
  const left: [number, number][] = [];
  const right: [number, number][] = [];
  for (let i = 0; i < BEAM_DEPTHS.length; i += 1) {
    const depth = BEAM_DEPTHS[i] ?? KART_DEPTH;
    const half = BEAM_HALF[i] ?? 1;
    const scale = scaleAt(camera, depth);
    // The beam leans into the bend a little, the way a kart's nose does.
    const centre = camera.centreX + (home + kartX + (offsetAt(slices, depth) - home) * 0.7 - camera.x) * scale;
    const y = screenY(camera, depth);
    left.push([centre - half * scale, y]);
    right.push([centre + half * scale, y]);
  }
  const first = left[0];
  const last = left[left.length - 1];
  if (!first || !last) return;
  const beam = c.createLinearGradient(0, first[1], 0, last[1]);
  const s = clamp(strength, 0, 1);
  beam.addColorStop(0, alpha(BEAM, 0.26 * s));
  beam.addColorStop(0.6, alpha(BEAM, 0.1 * s));
  beam.addColorStop(1, alpha(BEAM, 0));
  c.beginPath();
  left.forEach(([x, y], i) => (i === 0 ? c.moveTo(x, y) : c.lineTo(x, y)));
  for (let i = right.length - 1; i >= 0; i -= 1) {
    const p = right[i];
    if (p) c.lineTo(p[0], p[1]);
  }
  c.closePath();
  c.globalCompositeOperation = 'lighter';
  c.fillStyle = beam;
  c.fill();
  c.globalCompositeOperation = 'source-over';
}
