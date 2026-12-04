// Which world draws the race: the 3D one, or the flat one from ../view.
// The flat world is used with `?flat=1`, when WebGL cannot start, when the WebGL
// context is lost, and if the 3D world ever throws. Nothing may freeze.

import type { Frame, Renderer } from '../view/renderer';
import { makeRenderer3d } from './renderer3d';

/** True when the page address asks for the flat world: `?flat`, `?flat=1`, `?flat=true`. */
export function wantsFlat(search: string): boolean {
  if (typeof search !== 'string') return false;
  const match = /(?:^|[?&])flat(?:=([^&#]*))?(?:&|#|$)/.exec(search);
  if (!match) return false;
  const value = (match[1] ?? '').toLowerCase();
  return value !== '0' && value !== 'false' && value !== 'no';
}

/**
 * The renderer for the race. `hud` is the page's canvas: the flat world draws
 * everything on it; the 3D world draws only the HUD there and puts its own
 * WebGL canvas underneath.
 */
export function makeWorldRenderer(hud: HTMLCanvasElement, makeFlat: (canvas: HTMLCanvasElement) => Renderer): Renderer {
  if (wantsFlat(window.location.search)) return makeFlat(hud);

  const world = document.createElement('canvas');
  world.className = hud.className;
  world.setAttribute('aria-hidden', 'true');
  hud.before(world);

  let flat: Renderer | null = null;
  let size: [number, number, number] | null = null;

  function fallBack(why: string): void {
    if (flat) return;
    console.warn(`[planchette] Last Ride: ${why}, so the road is drawn flat.`);
    world.remove();
    flat = makeFlat(hud);
    if (size) flat.resize(size[0], size[1], size[2]);
  }

  let three: Renderer | null = null;
  try {
    three = makeRenderer3d(world, hud, () => fallBack('the 3D picture was lost'));
  } catch {
    three = null;
  }
  if (!three) {
    world.remove();
    return makeFlat(hud);
  }
  const live = three;

  return {
    resize(cssWidth: number, cssHeight: number, pixelRatio: number): void {
      size = [cssWidth, cssHeight, pixelRatio];
      (flat ?? live).resize(cssWidth, cssHeight, pixelRatio);
    },
    draw(frame: Frame): void {
      if (flat) {
        flat.draw(frame);
        return;
      }
      try {
        live.draw(frame);
      } catch {
        fallBack('the 3D world stopped');
        (flat as Renderer | null)?.draw(frame);
      }
    },
  };
}
