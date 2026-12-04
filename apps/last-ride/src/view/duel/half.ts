// One half of the split screen: its own 3D world following its own seat, and the compact HUD
// over it. The 3D world is the one-player renderer, made once per half. It also paints the
// one-player HUD on the canvas it is given; that HUD is 12 px at half width, so each half hands
// it a canvas that never goes on the page, and lays its own HUD canvas over the world instead.

import { wantsFlat } from '../../view3d/pick';
import { makeRenderer3d } from '../../view3d/renderer3d';
import { makeRenderer } from '../renderer';
import type { Frame, Renderer } from '../renderer';
import { canvasSize } from '../viewport';
import type { Viewport } from '../projection';
import { drawDuelHud, edgesFor } from './draw';
import type { Edges, HalfHud } from './draw';
import { layoutDuelHud } from './hud';
import type { DuelHudLayout } from './hud';
import type { Rect } from './layout';

export interface Half {
  readonly el: HTMLElement;
  /** Put the half at `rect` (CSS pixels) and size its canvases. */
  place(rect: Rect, pixelRatio: number): void;
  draw(frame: Frame, hud: HalfHud, showHud: boolean): void;
}

export function makeHalf(parent: HTMLElement, label: string): Half {
  const el = document.createElement('section');
  el.className = 'duel__half';
  el.setAttribute('aria-label', label);
  let world = document.createElement('canvas');
  world.className = 'duel__canvas';
  world.setAttribute('aria-hidden', 'true');
  const hudCanvas = document.createElement('canvas');
  hudCanvas.className = 'duel__canvas';
  hudCanvas.setAttribute('aria-hidden', 'true');
  el.append(world, hudCanvas);
  parent.append(el);

  const hudCtx = hudCanvas.getContext('2d');
  const unseen = document.createElement('canvas'); // the 3D world's own HUD goes here, off the page

  let flat = false;
  let renderer: Renderer | null = null;
  let size: [number, number, number] | null = null;

  function goFlat(why: string): void {
    if (flat) return;
    flat = true;
    if (why) console.warn(`[planchette] Last Ride: ${why}, so ${label} is drawn flat.`);
    const plain = document.createElement('canvas');
    plain.className = 'duel__canvas';
    plain.setAttribute('aria-hidden', 'true');
    world.replaceWith(plain);
    world = plain;
    renderer = makeRenderer(plain);
    if (size) renderer.resize(size[0], size[1], size[2]);
  }

  if (wantsFlat(window.location.search)) {
    goFlat('');
  } else {
    try {
      renderer = makeRenderer3d(world, unseen, () => goFlat('the 3D picture was lost'));
    } catch {
      renderer = null;
    }
    if (!renderer) goFlat('WebGL could not start');
  }

  let view: Viewport = { width: 640, height: 720 };
  let ratio = 1;
  let layout: DuelHudLayout = layoutDuelHud(view);
  let edges: Edges | null = null;

  return {
    el,
    place(rect, pixelRatio) {
      el.style.left = `${rect.x}px`;
      el.style.top = `${rect.y}px`;
      el.style.width = `${rect.w}px`;
      el.style.height = `${rect.h}px`;
      size = [rect.w, rect.h, pixelRatio];
      renderer?.resize(rect.w, rect.h, pixelRatio);
      const box = canvasSize(rect.w, rect.h, pixelRatio);
      if (hudCanvas.width !== box.width) hudCanvas.width = box.width;
      if (hudCanvas.height !== box.height) hudCanvas.height = box.height;
      ratio = box.ratio;
      view = { width: box.width / ratio, height: box.height / ratio };
      layout = layoutDuelHud(view);
      edges = null;
    },
    draw(frame, hud, showHud) {
      // The flat road draws its own one-player HUD unless it is shown the title.
      const shown: Frame = flat ? { ...frame, screen: 'title' } : frame;
      try {
        renderer?.draw(shown);
      } catch {
        goFlat('the 3D world stopped');
      }
      if (!hudCtx) return;
      hudCtx.setTransform(1, 0, 0, 1, 0, 0);
      hudCtx.clearRect(0, 0, hudCanvas.width, hudCanvas.height);
      hudCtx.setTransform(ratio, 0, 0, ratio, 0, 0);
      edges = edgesFor(hudCtx, view, edges);
      drawDuelHud(hudCtx, view, layout, edges, frame.snapshot, hud, showHud);
    },
  };
}
