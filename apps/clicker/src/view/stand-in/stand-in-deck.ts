// STAND-IN. Not the real sample deck.
// The real deck is a PDF made and read by issue #8 (apps/clicker/src/pdf/ and
// apps/clicker/public/sample-deck.pdf). These six slides are drawn in code so the
// presenter screen can be tried before that lands. Deleted once it is on main
// (clicker-view tasks.md, task 17).

import type { LoadedDeck, RenderBox } from '../adapter';
import { toRgba } from '../color';
import { DEFAULT_ASPECT, fitRect } from '../geometry';
import { readTokens } from '../tokens';

interface StandInSlide {
  readonly title: string;
  readonly line: string;
  /** Light slides are there to judge the laser's dark outline. */
  readonly light: boolean;
}

const SLIDES: readonly StandInSlide[] = [
  { title: 'Planchette', line: 'Turn any phone into a motion controller for any web page.', light: false },
  { title: 'A projector, a laptop, and no clicker.', line: 'The usual way a talk begins.', light: true },
  { title: 'Scan. Tap. Move.', line: 'No app to install and no account to make.', light: false },
  { title: 'What the phone does', line: 'Laser pointer, slide clicker, spotlight, ink and speaker notes.', light: true },
  { title: 'Nothing leaves the room', line: 'Phone to screen, directly. The PDF stays in the browser.', light: false },
  { title: 'It moves.', line: 'One kit. Two apps: Last Ride and Clicker.', light: true },
];

function draw(canvas: HTMLCanvasElement, index: number, pixelWidth: number, pixelHeight: number): void {
  const slide = SLIDES[index];
  const context = canvas.getContext('2d');
  if (slide === undefined || context === null) return;
  const tokens = readTokens();
  const paper = slide.light ? tokens.bone : tokens.ink;
  const text = slide.light ? tokens.ink : tokens.bone;
  const u = pixelWidth / 100;

  context.fillStyle = toRgba(paper, 1);
  context.fillRect(0, 0, pixelWidth, pixelHeight);

  context.fillStyle = toRgba(tokens.spectral, slide.light ? 0 : 1);
  context.fillRect(8 * u, pixelHeight * 0.3, 6 * u, 0.35 * u);

  context.fillStyle = toRgba(text, 1);
  context.textBaseline = 'alphabetic';
  context.font = `600 ${5.2 * u}px ${tokens.fontDisplay}`;
  context.fillText(slide.title, 8 * u, pixelHeight * 0.5, 84 * u);
  context.font = `400 ${2.4 * u}px ${tokens.fontUi}`;
  context.fillStyle = toRgba(text, 0.78);
  context.fillText(slide.line, 8 * u, pixelHeight * 0.5 + 6 * u, 84 * u);

  context.font = `400 ${1.6 * u}px ${tokens.fontMono}`;
  context.fillStyle = toRgba(text, 0.6);
  context.fillText(`${index + 1} / ${SLIDES.length}`, 8 * u, pixelHeight - 5 * u);
  context.fillText('stand-in slide', 78 * u, pixelHeight - 5 * u);
}

function checkIndex(index: number): void {
  if (!Number.isInteger(index) || index < 0 || index >= SLIDES.length) {
    throw new RangeError(`Slide ${index} is outside this deck (0 to ${SLIDES.length - 1}).`);
  }
}

export function createStandInDeck(): LoadedDeck {
  return {
    pageCount: SLIDES.length,
    hash: 'stand-in-deck',
    async renderPage(index: number, canvas: HTMLCanvasElement, box: RenderBox): Promise<void> {
      checkIndex(index);
      const fit = fitRect({ width: box.width, height: box.height }, DEFAULT_ASPECT);
      const ratio = box.pixelRatio !== undefined && box.pixelRatio > 0 ? box.pixelRatio : 1;
      canvas.width = Math.max(1, Math.round(fit.width * ratio));
      canvas.height = Math.max(1, Math.round(fit.height * ratio));
      canvas.style.width = `${fit.width}px`;
      canvas.style.height = `${fit.height}px`;
      draw(canvas, index, canvas.width, canvas.height);
    },
    async renderThumbnail(index: number): Promise<string> {
      checkIndex(index);
      const canvas = document.createElement('canvas');
      canvas.width = 240;
      canvas.height = 135;
      draw(canvas, index, canvas.width, canvas.height);
      return canvas.toDataURL('image/jpeg', 0.5);
    },
    async destroy(): Promise<void> {},
  };
}
