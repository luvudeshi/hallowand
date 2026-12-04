// One frame, far to near: sky, horizon, road, everything standing on it, the
// player's kart, effects, then the HUD. This file owns the canvas; the maths
// lives in the pure files beside it.

import { glow, line } from './art-kit';
import type { Ctx } from './art-kit';
import { RACER, drawRacer } from './art-racers';
import { OBSTACLES } from './art-scenery';
import { drawCountdown, drawHud } from './draw-hud';
import { drawGround, drawHeadlights, drawLapLine } from './draw-road';
import { drawGroundFog, drawSky, makeSky } from './draw-sky';
import type { Sky } from './draw-sky';
import { shakeOffset, sparkTint } from './effects';
import { layoutHud } from './hud';
import type { HudLayout } from './hud';
import { ROAD, roadCurvature } from './logic';
import { TOKENS, alpha } from './palette';
import { DRAW_DISTANCE, makeCamera, projectRoad, spriteBox } from './projection';
import type { Camera, RoadSlice, SpriteBox, Viewport } from './projection';
import { hash2 } from './rand';
import { clamp } from './ride';
import type { RideSnapshot } from './ride';
import { lapLineAhead, sceneryAt } from './roadside';
import type { Screen } from './screens';
import { makeSprites, stamp } from './sprites';
import type { Sprite, Sprites } from './sprites';
import { canvasSize } from './viewport';

export interface Frame {
  snapshot: RideSnapshot; // already blended between two race steps
  screen: Screen;
  time: number; // seconds on the wall clock, for flicker and drifting fog
  scroll: number; // how far the horizon has slid, in pixels
  lean: number; // -1..1, eased steering
  slide: number; // -1..1, eased drift direction
  hit: number; // 1 just after a hit, falling to 0
  boost: number; // 0..1, the boost glow
  brake: boolean;
  goAge: number; // seconds since "go", negative before it
  reduced: boolean; // prefers-reduced-motion
}

export interface Renderer {
  /** Fit the canvas to its CSS box and repaint the cached art for that size. */
  resize(cssWidth: number, cssHeight: number, pixelRatio: number): void;
  draw(frame: Frame): void;
}

interface Item {
  depth: number;
  sprite: Sprite | null; // null marks the player's kart, which is drawn live
  box: SpriteBox;
  flip: boolean;
  opacity: number;
}

const FOG_BAND_DEPTH = 42; // the nearer fog band lies in front of things beyond this
const WHEEL_X = 0.77; // metres from the kart's centre to a rear wheel
const ARCH_AHEAD = 14; // the bone arch stands this far past each lap line

function fract(value: number): number {
  return value - Math.floor(value);
}

export function makeRenderer(canvas: HTMLCanvasElement): Renderer {
  const ctx = canvas.getContext('2d', { alpha: false });
  let view: Viewport = { width: 1280, height: 720 };
  let ratio = 1;
  let layout: HudLayout = layoutHud(view, ROAD.lives);
  let sky: Sky | null = null;
  let sprites: Sprites | null = null;
  let quality = 0;
  let vignette: CanvasGradient | null = null;
  let flash: CanvasGradient | null = null;
  let rush: CanvasGradient | null = null;
  const items: Item[] = [];

  function edge(c: Ctx, tint: string, strength: number, inner: number): CanvasGradient {
    const g = c.createRadialGradient(
      view.width / 2,
      view.height * 0.55,
      Math.max(view.width, view.height) * inner,
      view.width / 2,
      view.height * 0.55,
      Math.hypot(view.width, view.height) * 0.62,
    );
    g.addColorStop(0, alpha(tint, 0));
    g.addColorStop(1, alpha(tint, strength));
    return g;
  }

  function resize(cssWidth: number, cssHeight: number, pixelRatio: number): void {
    const size = canvasSize(cssWidth, cssHeight, pixelRatio);
    if (canvas.width !== size.width) canvas.width = size.width;
    if (canvas.height !== size.height) canvas.height = size.height;
    ratio = size.ratio;
    view = { width: size.width / ratio, height: size.height / ratio };
    layout = layoutHud(view, ROAD.lives);
    if (!ctx) return;
    sky = makeSky(view, ratio);
    const wanted = Math.round(clamp(ratio * layout.scale, 0.5, 1.5) * 4) / 4;
    if (!sprites || wanted !== quality) {
      sprites = makeSprites(wanted);
      quality = wanted;
    }
    vignette = edge(ctx, TOKENS.ink, 0.62, 0.3);
    flash = edge(ctx, TOKENS.blood, 0.6, 0.18);
    rush = edge(ctx, TOKENS.ember, 0.3, 0.24);
  }

  function collect(s: RideSnapshot, camera: Camera, slices: readonly RoadSlice[], gateZ: number | null, f: Frame, art: Sprites): void {
    items.length = 0;
    const push = (sprite: Sprite | null, box: SpriteBox | null, flip = false, opacity = 1): void => {
      if (!box || box.x > view.width || box.x + box.width < 0) return;
      items.push({ depth: box.depth, sprite, box, flip, opacity });
    };

    // Roadside scenery stands on the slice lines.
    for (let i = 1; i < slices.length; i += 1) {
      const slice = slices[i];
      if (!slice || slice.fog > 0.97) continue;
      if (gateZ !== null && Math.abs(slice.z - gateZ - ARCH_AHEAD) < 1.5) continue; // the arch stands here
      for (const item of sceneryAt(slice.index, s.lapLength, ROAD.halfWidth)) {
        const sprite = art.scenery(item.kind, item.variant);
        if (!sprite) continue;
        const flicker = item.kind === 'wisp' && !f.reduced ? 0.55 + 0.45 * Math.sin(f.time * 3 + slice.index) : 1;
        push(sprite, spriteBox(camera, slices, slice.z, item.x, sprite.w * item.size, sprite.h * item.size, -sprite.base * item.size), item.flip, flicker);
      }
    }

    for (const o of s.obstacles) {
      if (o.kind === 'lantern' && o.spent) continue; // a collected lantern is gone
      const sprite = art.obstacle(o.kind, o.spent);
      if (!sprite) continue;
      const floats = o.kind === 'ghost' || o.kind === 'lantern';
      const bob = floats && !f.reduced ? Math.sin(f.time * 2.2 + o.id) * 0.12 : 0;
      push(sprite, spriteBox(camera, slices, o.z, o.x, sprite.w, sprite.h, OBSTACLES[o.kind].lift + bob - sprite.base));
    }

    for (const rival of s.rivals) {
      const sprite = art.rival(rival.character);
      if (sprite) push(sprite, spriteBox(camera, slices, rival.z, rival.x, sprite.w, sprite.h, -sprite.base));
    }

    if (gateZ !== null) {
      // The bone arch stands a little past the lap line, with candles floating up to it.
      if (art.arch) push(art.arch, spriteBox(camera, slices, gateZ + ARCH_AHEAD, 0, art.arch.w, art.arch.h, -art.arch.base));
      const candle = art.candle;
      if (candle) {
        for (let k = 0; k < 6; k += 1) {
          const lift = 1.3 + (f.reduced ? 0 : Math.sin(f.time * 1.6 + k * 1.3) * 0.18);
          for (const side of [-1, 1]) {
            const x = side * (ROAD.halfWidth + 1.4 + (k % 2) * 0.9);
            push(candle, spriteBox(camera, slices, gateZ + 1 + k * 4.5, x, candle.w, candle.h, lift - candle.base));
          }
        }
      }
    }

    push(null, spriteBox(camera, slices, s.distance, s.x, RACER.w, RACER.h + RACER.base, -RACER.base));
    items.sort((a, b) => b.depth - a.depth);
  }

  function drawPlayer(c: Ctx, box: SpriteBox, s: RideSnapshot, f: Frame): void {
    const slide = clamp(f.slide, -1, 1);
    c.save();
    c.translate(box.x + box.width / 2, box.y + box.height - RACER.base * box.scale);
    c.scale(box.scale, box.scale);
    c.rotate(clamp(f.lean, -1, 1) * 0.06 + slide * 0.13);
    c.transform(1, 0, -slide * 0.16, 1, 0, 0); // the tail steps out in a drift
    c.lineJoin = 'round';

    const drifting = Math.abs(slide) > 0.15;
    if (drifting) {
      const tint = TOKENS[sparkTint(s.boostTier)];
      const strength = Math.abs(slide);
      const away = slide > 0 ? -1 : 1; // sparks fly to the outside of the turn
      for (const wheel of [-WHEEL_X, WHEEL_X]) {
        glow(c, wheel, -0.08, 0.5, tint, 0.45 * strength);
        if (f.reduced) continue; // a steady glow stands in for the flying sparks
        for (let i = 0; i < 7; i += 1) {
          const phase = fract(f.time * 2.8 + i * 0.143 + (wheel > 0 ? 0.31 : 0));
          const reach = 0.25 + phase * (0.9 + hash2(i, 3) * 0.6);
          const x = wheel + away * reach;
          const y = -0.06 - Math.sin(phase * Math.PI) * (0.25 + hash2(i, 8) * 0.35);
          line(c, x, y, x + away * 0.14, y + 0.03, alpha(tint, (1 - phase) * strength), 0.045);
        }
      }
    }

    drawRacer(c, 'ghost', {
      brake: f.brake,
      boost: clamp(f.boost, 0, 1),
      flicker: f.reduced ? 0.5 : 0.5 + 0.5 * Math.sin(f.time * 38),
      ghosted: s.invulnerable > 0,
      face: f.screen === 'title' || f.screen === 'finished',
    });
    c.restore();
  }

  function drawRush(c: Ctx, f: Frame): void {
    const boost = clamp(f.boost, 0, 1);
    if (boost <= 0.01) return;
    if (rush) {
      // The edges warm up for a boost. With reduced motion this is the whole effect.
      c.globalAlpha = f.reduced ? boost : boost * 0.6;
      c.fillStyle = rush;
      c.fillRect(0, 0, view.width, view.height);
      c.globalAlpha = 1;
    }
    if (f.reduced) return;
    const cx = view.width / 2;
    const cy = view.height * 0.5;
    const reach = Math.hypot(view.width, view.height) / 2;
    c.lineCap = 'round';
    c.lineWidth = Math.max(1, 2 * layout.scale);
    for (let i = 0; i < 28; i += 1) {
      const angle = hash2(i, 5) * Math.PI * 2;
      const phase = fract(f.time * 2.4 + hash2(i, 9));
      const from = (0.4 + 0.5 * phase) * reach;
      const to = from + reach * 0.12;
      c.strokeStyle = alpha(TOKENS.bone, boost * 0.5 * Math.sin(phase * Math.PI));
      c.beginPath();
      c.moveTo(cx + Math.cos(angle) * from, cy + Math.sin(angle) * from);
      c.lineTo(cx + Math.cos(angle) * to, cy + Math.sin(angle) * to);
      c.stroke();
    }
  }

  function draw(f: Frame): void {
    if (!ctx || !sky || !sprites) return;
    const c = ctx;
    const s = f.snapshot;
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = TOKENS.ink;
    c.fillRect(0, 0, view.width, view.height);

    const shake = shakeOffset(f.time, f.hit, f.reduced);
    c.save();
    c.translate(shake.x * layout.scale, shake.y * layout.scale);

    drawSky(c, sky, f.time, f.scroll, f.reduced);
    const camera = makeCamera(view, s.x, s.distance);
    const slices = projectRoad(camera, (z) => roadCurvature(s.seed, z), ROAD.halfWidth);
    drawGround(c, view, camera, slices, s.lapLength, ROAD);

    // Lap lines: the start, each lap, the finish. Nothing beyond the finish.
    const end = s.laps * s.lapLength + 1;
    const ahead = lapLineAhead(camera.z, s.lapLength, DRAW_DISTANCE);
    if (ahead !== null && ahead <= end) drawLapLine(c, camera, slices, ahead, ROAD.halfWidth);
    // The arch belongs to the line just passed until the camera is through it.
    const gate = lapLineAhead(camera.z - ARCH_AHEAD, s.lapLength, DRAW_DISTANCE + ARCH_AHEAD);
    const gateZ = gate !== null && gate <= end ? gate : null;

    drawGroundFog(c, sky, f.time, 0, f.reduced);
    drawHeadlights(c, camera, slices, s.x, s.gameOver ? 0.3 : 1);

    collect(s, camera, slices, gateZ, f, sprites);
    let fogDrawn = false;
    for (const item of items) {
      if (!fogDrawn && item.depth < FOG_BAND_DEPTH) {
        drawGroundFog(c, sky, f.time, 1, f.reduced);
        fogDrawn = true;
      }
      if (item.sprite) stamp(c, item.sprite, item.box, item.flip, item.opacity);
      else drawPlayer(c, item.box, s, f);
    }
    if (!fogDrawn) drawGroundFog(c, sky, f.time, 1, f.reduced);

    drawRush(c, f);
    c.restore();

    if (vignette) {
      c.fillStyle = vignette;
      c.fillRect(0, 0, view.width, view.height);
    }
    if (flash && f.hit > 0.01) {
      c.globalAlpha = clamp(f.hit, 0, 1);
      c.fillStyle = flash;
      c.fillRect(0, 0, view.width, view.height);
      c.globalAlpha = 1;
    }

    if (f.screen !== 'title') {
      drawHud(c, view, layout, s, f.reduced ? 0 : f.time * 7);
      if (f.screen === 'racing') drawCountdown(c, view, s, f.goAge, f.reduced);
    }
  }

  return { resize, draw };
}
