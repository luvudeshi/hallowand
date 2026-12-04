// The Halloween dressing of the start screen: a moon, bats, a cobweb, low fog and a candle.
// All of it is drawn here in code (SVG and CSS shapes). Colours come from clicker.css, which
// uses the tokens; nothing in this file names a colour. It is decoration only: hidden from
// screen readers and never in the way of a click. The slide stage does not use any of it.

import { el } from './dom';

const SVG_NS = 'http://www.w3.org/2000/svg';

function svg(viewBox: string, className: string): SVGSVGElement {
  const node = document.createElementNS(SVG_NS, 'svg');
  node.setAttribute('viewBox', viewBox);
  node.setAttribute('class', className);
  node.setAttribute('aria-hidden', 'true');
  node.setAttribute('focusable', 'false');
  return node;
}

function shape(tag: 'path' | 'circle' | 'rect' | 'ellipse', className: string, attrs: Readonly<Record<string, string>>): SVGElement {
  const node = document.createElementNS(SVG_NS, tag);
  node.setAttribute('class', className);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  return node;
}

const round = (v: number): string => v.toFixed(1);

/**
 * The path of a cobweb spun in a top right corner. The corner is at (size, 0).
 * Pure: `spokes` threads fan out from the corner, and `rings` sagging threads join them.
 */
export function cobwebPath(size: number, spokes: number, rings: number): string {
  const count = Math.max(2, Math.floor(spokes));
  const length = size * 0.96;
  const at = (angle: number, radius: number): string => `${round(size - radius * Math.cos(angle))} ${round(radius * Math.sin(angle))}`;
  const angles = Array.from({ length: count }, (_, i) => (i / (count - 1)) * (Math.PI / 2));
  const parts: string[] = [];
  for (const angle of angles) parts.push(`M${size} 0L${at(angle, length)}`);
  for (let ring = 1; ring <= Math.floor(rings); ring++) {
    const radius = (length * ring) / (rings + 0.4);
    for (let i = 0; i + 1 < angles.length; i++) {
      const from = angles[i] ?? 0;
      const to = angles[i + 1] ?? 0;
      // Each thread sags towards the corner between two spokes.
      parts.push(`M${at(from, radius)}Q${at((from + to) / 2, radius * 0.8)} ${at(to, radius)}`);
    }
  }
  return parts.join('');
}

function cobweb(): SVGSVGElement {
  const node = svg('0 0 240 240', 'ck-cobweb');
  node.append(shape('path', 'ck-cobweb-thread', { d: cobwebPath(240, 6, 5) }));
  return node;
}

const BAT =
  'M24 9L22 4L21 9C17 6 12 5 6 6C3 7 1 9 0 12C3 10 6 10 8 12C10 10 13 10 15 13C17 11 20 12 21 15L24 19' +
  'L27 15C28 12 31 11 33 13C35 10 38 10 40 12C42 10 45 10 48 12C47 9 45 7 42 6C36 5 31 6 27 9L26 4Z';

function bat(className: string): HTMLElement {
  const node = svg('0 0 48 24', 'ck-bat-shape');
  node.append(shape('path', 'ck-bat-body', { d: BAT }));
  // The wrapper holds the place; the shape inside it does the bobbing.
  return el('span', { class: `ck-bat ${className}` }, [node]);
}

/** A lit candle for the corner of the drop area. */
export function candle(): SVGSVGElement {
  const node = svg('0 0 40 100', 'ck-candle');
  node.append(
    shape('circle', 'ck-candle-glow', { cx: '20', cy: '22', r: '20' }),
    shape('ellipse', 'ck-candle-base', { cx: '20', cy: '93', rx: '17', ry: '4.5' }),
    shape('rect', 'ck-candle-body', { x: '11', y: '38', width: '18', height: '54', rx: '3' }),
    shape('path', 'ck-candle-drip', { d: 'M11 41C11 47 15 47 15 54C15 58 19 58 19 52L19 38L11 38Z' }),
    shape('path', 'ck-candle-wick', { d: 'M20 31L20 38' }),
    shape('path', 'ck-candle-flame', { d: 'M20 6C27 16 28 23 20 32C12 23 13 16 20 6Z' }),
    shape('path', 'ck-candle-heart', { d: 'M20 17C23.5 22 23.5 26 20 31C16.5 26 16.5 22 20 17Z' }),
  );
  return node;
}

/** A full moon with three bats across it. It goes behind the heading. */
export function moonAndBats(): HTMLElement {
  return el('div', { class: 'ck-sky', attrs: { 'aria-hidden': 'true' } }, [
    el('div', { class: 'ck-moon' }),
    bat('ck-bat-a'),
    bat('ck-bat-b'),
    bat('ck-bat-c'),
  ]);
}

/**
 * A faint film grain over the dark. It is noise worked out by the browser, drawn once and
 * never moved, so it costs nothing after the first paint. It names no colour.
 */
function grain(): SVGSVGElement {
  const node = document.createElementNS(SVG_NS, 'svg');
  node.setAttribute('class', 'ck-grain');
  node.setAttribute('aria-hidden', 'true');
  node.setAttribute('focusable', 'false');
  const filter = document.createElementNS(SVG_NS, 'filter');
  filter.setAttribute('id', 'ck-grain-noise');
  const noise = document.createElementNS(SVG_NS, 'feTurbulence');
  noise.setAttribute('type', 'fractalNoise');
  noise.setAttribute('baseFrequency', '0.85');
  noise.setAttribute('numOctaves', '2');
  noise.setAttribute('stitchTiles', 'stitch');
  const grey = document.createElementNS(SVG_NS, 'feColorMatrix');
  grey.setAttribute('type', 'saturate');
  grey.setAttribute('values', '0');
  filter.append(noise, grey);
  const sheet = document.createElementNS(SVG_NS, 'rect');
  sheet.setAttribute('width', '100%');
  sheet.setAttribute('height', '100%');
  sheet.setAttribute('filter', 'url(#ck-grain-noise)');
  node.append(filter, sheet);
  return node;
}

/**
 * What sits behind the whole start screen: light pooled on the table, a cobweb in the
 * corner, fog along the floor, then grain and a vignette over all of it.
 */
export function startScreenDecor(): HTMLElement {
  return el('div', { class: 'ck-decor', attrs: { 'aria-hidden': 'true' } }, [
    el('div', { class: 'ck-table-light' }),
    cobweb(),
    el('div', { class: 'ck-fog' }, [el('div', { class: 'ck-fog-layer ck-fog-near' }), el('div', { class: 'ck-fog-layer ck-fog-far' })]),
    grain(),
    el('div', { class: 'ck-vignette' }),
  ]);
}
