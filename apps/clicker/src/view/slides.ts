// The slide itself: two stacked canvases, so a new slide can come in over the old one.
// The move is CSS (opacity and a short slide, 300 ms); this file only decides which canvas
// is on top and which side the new one comes from.

import type { LoadedDeck } from './adapter';
import { el } from './dom';
import { DEFAULT_ASPECT, type Size } from './geometry';

export interface StageBox extends Size {
  readonly pixelRatio: number;
}

export interface SlideLayer {
  readonly element: HTMLElement;
  /** Render slide `index`, then cross-fade to it. Resolves when this request is done or was replaced. */
  show(index: number): Promise<void>;
  /** Draw the current slide again at the stage's new size, with no fade. */
  rerender(): Promise<void>;
  /** Width / height of the slide on screen. */
  aspect(): number;
  destroy(): void;
}

const FADE_MS = 300;

export function createSlideLayer(deck: LoadedDeck, stage: () => StageBox, reducedMotion: () => boolean): SlideLayer {
  const element = el('div', { class: 'ck-slides' });
  const canvases = [el('canvas', { class: 'ck-slide' }), el('canvas', { class: 'ck-slide' })] as const;
  element.append(canvases[0], canvases[1]);

  let shown: 0 | 1 = 0;
  let current = -1;
  let ticket = 0;
  let aspect = DEFAULT_ASPECT;
  let warned = false;
  let destroyed = false;
  /** `performance.now()` at the last faded swap, or -Infinity when no fade can be running. */
  let fadeStartedAt = -Infinity;

  /**
   * End a fade that is still running. The canvas on show becomes solid at once and the other
   * one is hidden at once, so the hidden one can be redrawn without anything showing through.
   */
  function settle(): void {
    if (performance.now() - fadeStartedAt > FADE_MS + 80) return;
    fadeStartedAt = -Infinity;
    element.classList.add('is-instant');
    // Read a layout value so the browser applies the class now, not at the next frame.
    void element.offsetWidth;
  }

  async function draw(index: number, fade: boolean): Promise<void> {
    const mine = ++ticket;
    // A press that comes in the middle of a fade must not redraw a canvas that is still visible.
    settle();
    const target = canvases[shown === 0 ? 1 : 0];
    const leaving = canvases[shown];
    const box = stage();
    try {
      await deck.renderPage(index, target, { width: box.width, height: box.height, pixelRatio: box.pixelRatio });
    } catch (error) {
      if (!warned) {
        warned = true;
        const reason = error instanceof Error ? error.message : String(error);
        console.warn(`[planchette] Clicker could not draw slide ${index + 1}: ${reason}`);
      }
      return;
    }
    // A newer request took over while this one was drawing: let it finish instead.
    if (destroyed || mine !== ticket) return;

    // A later slide comes in from the right, an earlier one from the left.
    element.dataset.dir = index < current ? 'prev' : 'next';
    current = index;
    if (target.width > 0 && target.height > 0) aspect = target.width / target.height;
    const fading = fade && !reducedMotion();
    element.classList.toggle('is-instant', !fading);
    fadeStartedAt = fading ? performance.now() : -Infinity;
    target.classList.add('is-shown');
    leaving.classList.remove('is-shown');
    shown = shown === 0 ? 1 : 0;
  }

  return {
    element,
    show: (index) => draw(index, current !== -1),
    rerender: () => (current === -1 ? Promise.resolve() : draw(current, false)),
    aspect: () => aspect,
    destroy: () => {
      destroyed = true;
      element.remove();
    },
  };
}
