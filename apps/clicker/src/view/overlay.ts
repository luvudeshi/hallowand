// One canvas over the whole stage: ink, the spotlight, and the laser with its trail.
// All the numbers come from the pure helpers; this file only paints.

import type { Stroke } from './adapter';
import { toRgba } from './color';
import { el } from './dom';
import { slideUnitToStage, unitToStage, type Rect, type Size, type UnitPoint } from './geometry';
import { spotlightRadius } from './spotlight';
import type { CanvasTokens } from './tokens';
import { laserOpacity, laserRadius, pruneTrail, pushTrail, trailSegments, type Trail } from './trail';

export interface OverlayState {
  /** The current slide's strokes, in slide coordinates. */
  readonly strokes: readonly Stroke[];
  readonly slideRect: Rect;
  /** Stage point of the laser, or null when it is hidden. */
  readonly laser: UnitPoint | null;
  /** `performance.now()` when the laser last moved. */
  readonly laserMovedAt: number;
  readonly spotlight: boolean;
  readonly spotlightScale: number;
  readonly inking: boolean;
}

export interface Overlay {
  readonly canvas: HTMLCanvasElement;
  resize(stage: Size, pixelRatio: number): void;
  set(patch: Partial<OverlayState>): void;
  /** One ring that opens out from the laser, to confirm a re-centre. */
  pulse(): void;
  destroy(): void;
}

const PULSE_MS = 520;
const SPOTLIGHT_DIM = 0.9;
/** The spotlight's edge is soft: clear inside this share of the radius. */
const SPOTLIGHT_CLEAR = 0.8;
const TAU = Math.PI * 2;

export function createOverlay(tokens: CanvasTokens, reducedMotion: () => boolean): Overlay {
  const canvas = el('canvas', { class: 'ck-overlay', attrs: { 'aria-hidden': 'true' } });
  const context = canvas.getContext('2d');

  let stage: Size = { width: 1, height: 1 };
  let ratio = 1;
  let state: OverlayState = {
    strokes: [],
    slideRect: { x: 0, y: 0, width: 1, height: 1 },
    laser: null,
    laserMovedAt: 0,
    spotlight: false,
    spotlightScale: 1,
    inking: false,
  };
  let trail: Trail = [];
  /** Where the spotlight stays when the laser is hidden. */
  let lastAim: UnitPoint = { x: 0.5, y: 0.5 };
  let pulseAt = -1;
  let paintedOpacity = 0;
  let frame = 0;
  let dirty = true;
  let destroyed = false;

  function schedule(): void {
    if (frame === 0 && !destroyed) frame = requestAnimationFrame(tick);
  }

  function drawInk(c: CanvasRenderingContext2D): void {
    if (state.strokes.length === 0) return;
    const width = Math.min(8, Math.max(2.5, state.slideRect.width * 0.004));
    c.lineCap = 'round';
    c.lineJoin = 'round';
    // Twice: a dark under-stroke first, so ink reads on white slides and on dark ones.
    for (const pass of [
      { style: toRgba(tokens.ink, 0.85), width: width + 3 },
      { style: toRgba(tokens.spectral, 1), width },
    ]) {
      c.strokeStyle = pass.style;
      c.lineWidth = pass.width;
      for (const stroke of state.strokes) {
        const first = stroke.points[0];
        if (first === undefined) continue;
        const start = slideUnitToStage(first, state.slideRect);
        c.beginPath();
        c.moveTo(start.x, start.y);
        // A stroke with one point still shows, as a dot.
        if (stroke.points.length === 1) c.lineTo(start.x + 0.01, start.y);
        for (let i = 1; i < stroke.points.length; i++) {
          const point = stroke.points[i];
          if (point === undefined) continue;
          const px = slideUnitToStage(point, state.slideRect);
          c.lineTo(px.x, px.y);
        }
        c.stroke();
      }
    }
  }

  function drawSpotlight(c: CanvasRenderingContext2D): void {
    const centre = unitToStage(state.laser ?? lastAim, stage);
    const radius = spotlightRadius(stage, state.spotlightScale);
    const dim = c.createRadialGradient(centre.x, centre.y, radius * SPOTLIGHT_CLEAR, centre.x, centre.y, radius);
    dim.addColorStop(0, toRgba(tokens.ink, 0));
    dim.addColorStop(1, toRgba(tokens.ink, SPOTLIGHT_DIM));
    c.fillStyle = dim;
    c.fillRect(0, 0, stage.width, stage.height);
    // A thin rim, so the lit circle reads on a dark slide too.
    c.strokeStyle = toRgba(tokens.spectral, 0.35);
    c.lineWidth = 1.5;
    c.beginPath();
    c.arc(centre.x, centre.y, radius * 0.9, 0, TAU);
    c.stroke();
  }

  function drawLaser(c: CanvasRenderingContext2D, now: number, opacity: number): void {
    if (state.laser === null || opacity <= 0) return;
    const centre = unitToStage(state.laser, stage);
    // In the spotlight the circle does the pointing, so the dot steps back.
    const radius = laserRadius(stage) * (state.spotlight ? 0.6 : 1);

    // The trail is a will-o'-the-wisp: a soft glow that thins and fades behind the dot.
    // A faint dark layer goes under it, so the glow still shows on a white slide.
    const segments = trailSegments(trail, now);
    // Flat ends: round ones would overlap along the trail and pile the faint layers up into a solid line.
    c.lineCap = 'butt';
    for (const pass of [
      { colour: tokens.ink, alpha: 0.14, width: 3.6 },
      { colour: tokens.spectral, alpha: 0.1, width: 3.2 },
      { colour: tokens.spectral, alpha: 0.2, width: 2 },
      { colour: tokens.spectral, alpha: 0.55, width: 0.8 },
    ]) {
      for (const segment of segments) {
        if (segment.alpha <= 0) continue;
        const from = unitToStage(segment.from, stage);
        const to = unitToStage(segment.to, stage);
        c.strokeStyle = toRgba(pass.colour, pass.alpha * segment.alpha * opacity);
        c.lineWidth = Math.max(1, radius * pass.width * segment.width);
        c.beginPath();
        c.moveTo(from.x, from.y);
        c.lineTo(to.x, to.y);
        c.stroke();
      }
    }

    const circle = (r: number, style: string | CanvasGradient): void => {
      c.fillStyle = style;
      c.beginPath();
      c.arc(centre.x, centre.y, r, 0, TAU);
      c.fill();
    };

    // A soft glow for dark slides, then a soft shadow and a solid dark outline for white ones.
    const glow = c.createRadialGradient(centre.x, centre.y, radius, centre.x, centre.y, radius * 3.6);
    glow.addColorStop(0, toRgba(tokens.spectral, 0.38 * opacity));
    glow.addColorStop(1, toRgba(tokens.spectral, 0));
    circle(radius * 3.6, glow);
    circle(radius + 7, toRgba(tokens.ink, 0.25 * opacity));
    circle(radius + 3, toRgba(tokens.ink, opacity));
    circle(radius, toRgba(tokens.spectral, opacity));
    circle(radius * 0.36, toRgba(tokens.bone, 0.9 * opacity));
  }

  function drawPulse(c: CanvasRenderingContext2D, now: number): boolean {
    if (pulseAt < 0) return false;
    const progress = (now - pulseAt) / PULSE_MS;
    if (progress >= 1) {
      pulseAt = -1;
      return false;
    }
    const centre = unitToStage(state.laser ?? lastAim, stage);
    const eased = 1 - (1 - progress) * (1 - progress);
    const radius = laserRadius(stage) * (1.5 + eased * 5);
    for (const pass of [
      { style: toRgba(tokens.ink, 0.6 * (1 - progress)), width: 5 },
      { style: toRgba(tokens.spectral, 1 - progress), width: 2 },
    ]) {
      c.strokeStyle = pass.style;
      c.lineWidth = pass.width;
      c.beginPath();
      c.arc(centre.x, centre.y, radius, 0, TAU);
      c.stroke();
    }
    return true;
  }

  function tick(now: number): void {
    frame = 0;
    if (destroyed || context === null) return;

    const hadTrail = trail.length > 0;
    trail = pruneTrail(trail, now);
    // The dot stays while it is doing a job (ink, spotlight); otherwise it fades when left alone.
    const working = state.inking || state.spotlight;
    const opacity = state.laser === null ? 0 : working ? 1 : laserOpacity(now - state.laserMovedAt);
    const moving = hadTrail || opacity !== paintedOpacity || pulseAt >= 0;

    if (dirty || moving) {
      dirty = false;
      paintedOpacity = opacity;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, stage.width, stage.height);
      drawInk(context);
      if (state.spotlight) drawSpotlight(context);
      drawLaser(context, now, opacity);
      drawPulse(context, now);
    }

    // Keep ticking while something will change by itself: a trail, a pulse, or a dot waiting to fade.
    if (trail.length > 0 || pulseAt >= 0 || (opacity > 0 && !working)) schedule();
  }

  return {
    canvas,
    resize(next, pixelRatio) {
      stage = { width: Math.max(1, next.width), height: Math.max(1, next.height) };
      ratio = Number.isFinite(pixelRatio) && pixelRatio > 0 ? pixelRatio : 1;
      canvas.width = Math.max(1, Math.round(stage.width * ratio));
      canvas.height = Math.max(1, Math.round(stage.height * ratio));
      dirty = true;
      schedule();
    },
    set(patch) {
      const before = state.laser;
      state = { ...state, ...patch };
      if (state.laser !== null && state.laser !== before) {
        lastAim = state.laser;
        trail = reducedMotion() ? [] : pushTrail(trail, state.laser, state.laserMovedAt);
      }
      if (state.laser === null) trail = [];
      dirty = true;
      schedule();
    },
    pulse() {
      if (reducedMotion()) return;
      pulseAt = performance.now();
      schedule();
    },
    destroy() {
      destroyed = true;
      if (frame !== 0) cancelAnimationFrame(frame);
      canvas.remove();
    },
  };
}
