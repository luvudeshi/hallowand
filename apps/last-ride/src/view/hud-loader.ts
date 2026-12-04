// The loader: the planchette mark, a ring that fills, one status line.
// Its markup is #loader in index.html. Anything that takes time to get ready
// (fonts now, a 3D world later) calls setLoaderProgress and then finishLoader.
//
//   import { finishLoader, setLoaderProgress } from './hud-loader';
//   setLoaderProgress(0.4);                    // our own status line for 40%
//   setLoaderProgress(0.7, 'Hanging the moon.'); // or a line of your own
//   finishLoader();                            // fades the loader away
//
// loaderView is the pure part and is tested; the rest touches the page.

export const LOADER_RING = 2 * Math.PI * 52; // the ring's length: its radius in the SVG is 52
export const LOADER_STALL_MS = 15000; // a loader nobody feeds for this long finishes by itself
const FADE_MS = 320;

const LINES: ReadonlyArray<readonly [number, string]> = [
  [0.34, 'Lighting the candles.'],
  [0.67, 'Raising the headstones.'],
  [1, 'Waking the riders.'],
];
const DONE_LINE = 'The road is ready.';

export interface LoaderView {
  readonly progress: number; // 0..1
  readonly percent: number; // whole, 0..100
  readonly offset: number; // stroke-dashoffset of the ring: LOADER_RING when empty, 0 when full
  readonly line: string;
}

/** What the loader shows for a progress value. Hostile numbers are clamped; `floor` stops the ring running back. */
export function loaderView(progress: number, floor = 0, line?: string): LoaderView {
  const low = Number.isFinite(floor) ? Math.max(0, Math.min(1, floor)) : 0;
  const p = Number.isFinite(progress) ? Math.max(low, Math.min(1, progress)) : low;
  const own = p >= 1 ? DONE_LINE : (LINES.find(([upTo]) => p < upTo)?.[1] ?? DONE_LINE);
  const said = typeof line === 'string' && line.trim() !== '' ? line.trim() : own;
  return { progress: p, percent: Math.round(p * 100), offset: LOADER_RING * (1 - p), line: said };
}

let shown = 0;
let held = false;
let finished = false;
let stall: ReturnType<typeof setTimeout> | null = null;

function paint(view: LoaderView): void {
  if (typeof document === 'undefined') return;
  const root = document.getElementById('loader');
  if (!root) return;
  const ring = root.querySelector<SVGCircleElement>('#loader-ring');
  if (ring) ring.style.strokeDashoffset = String(view.offset);
  const percent = root.querySelector('#loader-percent');
  if (percent) percent.textContent = String(view.percent);
  const line = root.querySelector('#loader-line');
  if (line && line.textContent !== view.line) line.textContent = view.line;
  root.setAttribute('aria-valuenow', String(view.percent));
}

/** Put a finished loader back up, for a step that starts late (a world that loads after the page). */
function reopen(): void {
  finished = false;
  shown = 0;
  if (typeof document === 'undefined') return;
  const root = document.getElementById('loader');
  if (!root) return;
  root.removeAttribute('data-done');
  root.hidden = false;
}

function feed(progress: number, line?: string): void {
  if (finished) {
    if (!held || !(progress < 1)) return;
    reopen();
  }
  const view = loaderView(progress, shown, line);
  shown = view.progress;
  paint(view);
  if (stall !== null) clearTimeout(stall);
  stall = setTimeout(finishLoader, LOADER_STALL_MS);
}

/**
 * Set the loader's progress, 0 to 1, with an optional status line in our voice.
 * The first call from outside the page shell takes the loader over: it then
 * stays up until finishLoader() is called (or nothing is heard for 15 seconds).
 * A call with less than 1 after the loader has gone puts it back up, so a world
 * that starts loading late still gets its loader.
 */
export function setLoaderProgress(progress: number, line?: string): void {
  held = true;
  feed(progress, line);
}

/** Fill the ring and take the loader away. Safe to call more than once. */
export function finishLoader(): void {
  if (finished) return;
  paint(loaderView(1, shown));
  finished = true;
  shown = 1;
  if (stall !== null) clearTimeout(stall);
  stall = null;
  if (typeof document === 'undefined') return;
  const root = document.getElementById('loader');
  if (!root) return;
  const still = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (still) {
    root.hidden = true;
    return;
  }
  root.setAttribute('data-done', '');
  setTimeout(() => {
    if (finished) root.hidden = true; // unless it was put back up meanwhile
  }, FADE_MS + 40);
}

/**
 * The page shell's own steps: they move the ring, but they give way as soon as
 * someone else has called setLoaderProgress. Used by overlays.ts only.
 */
export function shellLoader(progress: number, done = false): void {
  if (held) return;
  if (done) finishLoader();
  else feed(progress);
}
