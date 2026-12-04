// The hero turns through three scenes on the same table: the spirit board,
// a slide deck with a magic wand pointer, and a small kart race. Each scene is
// drawn on a maple board of the same size, with the small phone on the right
// showing that app's controls. The candle, the pumpkin and the fog stay put.
// Colours come from classes in site.css. Spec: .kiro/specs/site/, requirement 20.

import { BOARD } from './board';
import { PHONE, SCENE } from './seance';

const SVG_NS = 'http://www.w3.org/2000/svg';

type Attrs = Record<string, string | number>;

function svg(name: string, attrs: Attrs = {}, children: Array<SVGElement | string> = []): SVGElement {
  const node = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  for (const child of children) node.append(child);
  return node;
}

/** How long each scene stays before the next one. */
export const SCENE_MS = 7000;

export interface SceneText {
  /** What a screen reader hears for the picture. */
  label: string;
  /** The line under the picture. */
  caption: string;
  /** The name on the dot that shows this scene. */
  dot: string;
}

/** Scene 0 is the spirit board; its words stay in index.html and render.ts. */
export const SCENES: readonly SceneText[] = [
  {
    label:
      'A phone tilts from side to side. On a spirit board, a planchette follows it from letter to letter and spells: it moves.',
    caption: '',
    dot: 'Show the spirit board',
  },
  {
    label: 'A phone points at a slide deck. A magic wand follows it across the slide, from bar to bar.',
    caption: 'Point the phone. The wand follows, and a tap turns the slide.',
    dot: 'Show the slide deck',
  },
  {
    label: 'A phone held sideways tilts like a steering wheel. On a small oval track, two karts race round.',
    caption: 'Tilt the phone to steer. Shake it to boost.',
    dot: 'Show the race',
  },
];

/** The next scene after `current`, round and round. */
export function nextScene(current: number, count: number = SCENES.length): number {
  if (count <= 0) return 0;
  return (((current + 1) % count) + count) % count;
}

/** The maple board every scene is drawn on, in the same place as the spirit board. */
function maple(children: SVGElement[]): SVGElement {
  const { width, height, inset } = BOARD;
  return svg(
    'g',
    { transform: `translate(${SCENE.board.x} ${SCENE.board.y}) rotate(${SCENE.board.tiltDeg} ${width / 2} ${height / 2})` },
    [
      svg('rect', { class: 's-board', width, height, rx: 26 }),
      svg('rect', { class: 's-rule', x: inset, y: inset, width: width - 2 * inset, height: height - 2 * inset, rx: 16 }),
      ...children,
    ],
  );
}

/** A small moving part, only when the visitor allows motion. */
function motion(name: 'animateTransform' | 'animateMotion', attrs: Attrs): SVGElement | null {
  const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  return reduced ? null : svg(name, { repeatCount: 'indefinite', ...attrs });
}

const keep = (nodes: Array<SVGElement | null>): SVGElement[] => nodes.filter((n): n is SVGElement => n !== null);

/** The phone body with its room code and connected ring, then `screen` below them. */
function phone(screen: SVGElement[], sway: string, swayMs: number): SVGElement {
  const body = svg('g', { transform: `scale(${SCENE.phone.scale})` }, [
    svg('rect', { class: 's-phone', x: -PHONE.width / 2, y: -PHONE.height / 2, width: PHONE.width, height: PHONE.height, rx: 20 }),
    svg('rect', { class: 's-phone-screen', x: -50, y: -98, width: 100, height: 196, rx: 12 }),
    svg('rect', { class: 's-phone-notch', x: -13, y: -107, width: 26, height: 4, rx: 2 }),
    svg('text', { class: 's-phone-code', x: 0, y: -62 }, ['K7M2Q']),
    svg('circle', { class: 's-phone-ring', cx: -33, cy: -38, r: 4 }),
    svg('text', { class: 's-phone-label', x: -23, y: -38, dy: '.35em' }, ['connected']),
    ...screen,
  ]);
  const turn = svg('g', {}, keep([body, motion('animateTransform', { attributeName: 'transform', type: 'rotate', values: sway, dur: `${swayMs}ms`, calcMode: 'spline', keyTimes: '0;0.5;1', keySplines: '.45 0 .55 1;.45 0 .55 1' })]));
  return svg('g', { transform: `translate(${SCENE.phone.x} ${SCENE.phone.y})` }, [turn]);
}

// Where the wand's tip rests on the slide, board units: the top of each bar, then back.
const WAND_STOPS = ['0 0', '62 -38', '124 -70', '186 -24', '0 0'];

/** Scene 1: a slide deck on the board, with a wand that points from bar to bar. */
export function deckScene(): SVGElement {
  const bars = [
    { x: 150, h: 60 },
    { x: 212, h: 98 },
    { x: 274, h: 130 },
    { x: 336, h: 84 },
  ];
  const floor = 336;
  const wandTip = { x: 168, y: floor - 60 - 14 };

  const slide = [
    svg('rect', { class: 's-slide', x: 100, y: 160, width: 360, height: 196, rx: 8 }),
    svg('rect', { class: 's-slide-line', x: 124, y: 180, width: 150, height: 9, rx: 4.5 }),
    svg('rect', { class: 's-slide-line', x: 124, y: 196, width: 96, height: 7, rx: 3.5, opacity: 0.6 }),
    svg('path', { class: 's-slide-axis', d: `M124 ${floor} H436` }),
    ...bars.map((bar, i) =>
      svg('rect', { class: i === 2 ? 's-bar s-bar-hot' : 's-bar', x: bar.x, y: floor - bar.h, width: 36, height: bar.h, rx: 4 }),
    ),
  ];

  // The wand: a dark stick with a bone band, its tip a small star in a glow.
  const wand = svg(
    'g',
    { class: 'wand' },
    keep([
      svg('g', { transform: `translate(${wandTip.x} ${wandTip.y})` }, [
        svg('circle', { r: 46, fill: 'url(#seance-spirit)' }),
        svg('path', { class: 's-wand', d: 'M6 8 L96 96', 'stroke-linecap': 'round' }),
        svg('path', { class: 's-wand-band', d: 'M70 70 L82 82', 'stroke-linecap': 'round' }),
        svg('path', { class: 's-wand-star', d: 'M0 -11 L3 -3 L11 0 L3 3 L0 11 L-3 3 L-11 0 L-3 -3 Z' }),
      ]),
      motion('animateTransform', {
        attributeName: 'transform',
        type: 'translate',
        values: WAND_STOPS.join(';'),
        keyTimes: '0;0.25;0.5;0.75;1',
        dur: '6000ms',
        calcMode: 'spline',
        keySplines: Array(4).fill('.2 .8 .2 1').join(';'),
      }),
    ]),
  );

  const screen = [
    svg('rect', { class: 's-phone-zone', x: -40, y: -14, width: 80, height: 62, rx: 10 }),
    svg('text', { class: 's-phone-label', x: 0, y: 4, 'text-anchor': 'middle' }, ['POINT']),
    svg('circle', { class: 's-phone-dot', cx: 0, cy: 26, r: 4 }),
    svg('rect', { class: 's-phone-zone', x: -40, y: 56, width: 37, height: 30, rx: 8 }),
    svg('rect', { class: 's-phone-zone', x: 3, y: 56, width: 37, height: 30, rx: 8 }),
    svg('text', { class: 's-phone-label', x: -21.5, y: 71, dy: '.35em', 'text-anchor': 'middle' }, ['BACK']),
    svg('text', { class: 's-phone-label', x: 21.5, y: 71, dy: '.35em', 'text-anchor': 'middle' }, ['NEXT']),
  ];

  return svg('g', { class: 'scene scene-1' }, [
    maple([
      svg('text', { class: 's-word', x: 58, y: 68 }, ['BACK']),
      svg('text', { class: 's-word', x: BOARD.width - 58, y: 68, 'text-anchor': 'end' }, ['NEXT']),
      ...slide,
      wand,
      svg('text', { class: 's-digit', x: BOARD.width / 2, y: 380 }, ['3 / 12']),
    ]),
    phone(screen, '-7;7;-7', 6000),
  ]);
}

// The track: an oval in board units, centred under the printed name.
const TRACK = { cx: 280, cy: 266, rx: 196, ry: 86 } as const;
const LOOP = `M${TRACK.cx - TRACK.rx} ${TRACK.cy} a${TRACK.rx} ${TRACK.ry} 0 1 0 ${2 * TRACK.rx} 0 a${TRACK.rx} ${TRACK.ry} 0 1 0 ${-2 * TRACK.rx} 0`;

/** A kart seen from above, drawn around its middle, facing right (the way animateMotion turns it). */
function kart(tone: 's-kart' | 's-kart-rival', lapMs: number, beginMs: number): SVGElement {
  return svg(
    'g',
    {},
    keep([
      svg('g', {}, [
        svg('rect', { class: 's-wheel', x: -11, y: -11, width: 8, height: 4, rx: 1.5 }),
        svg('rect', { class: 's-wheel', x: 4, y: -11, width: 8, height: 4, rx: 1.5 }),
        svg('rect', { class: 's-wheel', x: -11, y: 7, width: 8, height: 4, rx: 1.5 }),
        svg('rect', { class: 's-wheel', x: 4, y: 7, width: 8, height: 4, rx: 1.5 }),
        svg('rect', { class: tone, x: -13, y: -7, width: 26, height: 14, rx: 5 }),
        svg('circle', { class: 's-kart-seat', cx: -2, cy: 0, r: 3.5 }),
      ]),
      motion('animateMotion', { path: LOOP, rotate: 'auto', dur: `${lapMs}ms`, begin: `${-beginMs}ms` }),
    ]),
  );
}

/** Scene 2: a small oval race on the board, two karts going round. */
export function raceScene(): SVGElement {
  const { cx, cy, rx, ry } = TRACK;
  // Without motion the karts rest on the track, near the finish line.
  const rest = (x: number, y: number): string => `translate(${x} ${y})`;
  const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const finish = Array.from({ length: 6 }, (_, i) =>
    svg('rect', { class: i % 2 === 0 ? 's-check' : 's-check s-check-dark', x: cx - 3, y: cy + ry - 15 + i * 5, width: 6, height: 5 }),
  );

  const lead = kart('s-kart', 5200, 0);
  const rival = kart('s-kart-rival', 5600, 700);
  if (reduced) {
    lead.setAttribute('transform', rest(cx + 40, cy + ry));
    rival.setAttribute('transform', rest(cx - 20, cy + ry));
  }

  const screen = [
    svg('rect', { class: 's-phone-zone', x: -40, y: -14, width: 80, height: 50, rx: 10 }),
    svg('text', { class: 's-phone-label', x: 0, y: 4, 'text-anchor': 'middle' }, ['TILT']),
    svg('path', { class: 's-phone-level', d: 'M-26 22 H26' }),
    svg('circle', { class: 's-phone-dot', cx: 0, cy: 22, r: 4 }),
    svg('rect', { class: 's-phone-zone', x: -40, y: 44, width: 80, height: 42, rx: 10 }),
    svg('text', { class: 's-phone-label', x: 0, y: 65, dy: '.35em', 'text-anchor': 'middle' }, ['GAS']),
  ];

  return svg('g', { class: 'scene scene-2' }, [
    maple([
      svg('text', { class: 's-word', x: 58, y: 68 }, ['LAP 1']),
      svg('text', { class: 's-word', x: BOARD.width - 58, y: 68, 'text-anchor': 'end' }, ['1ST']),
      svg('ellipse', { class: 's-track', cx, cy, rx, ry }),
      svg('ellipse', { class: 's-track-line', cx, cy, rx, ry }),
      svg('ellipse', { class: 's-infield', cx, cy, rx: rx - 26, ry: ry - 24 }),
      ...finish,
      rival,
      lead,
    ]),
    phone(screen, '-14;14;-14', 3200),
  ]);
}

/**
 * Turns the hero through its scenes. `picture` is the hero SVG; the spirit
 * board's own parts carry the class `scene-0`. The scenes go in before `before`
 * (the fog), so the fog stays on top. Under the picture go one dot button per
 * scene; a click shows that scene and stops the turning. The scene in view is `data-scene` on
 * `figure`. The turning waits while the visitor steers the board (`is-live`)
 * and while the picture is off screen (`is-paused`).
 */
export function mountScenes(figure: HTMLElement, stage: HTMLElement, picture: SVGElement, before: SVGElement): void {
  picture.insertBefore(deckScene(), before);
  picture.insertBefore(raceScene(), before);

  const caption = document.createElement('span');
  caption.className = 'scene-caption';
  caption.setAttribute('aria-hidden', 'true');
  const dots = document.createElement('span');
  dots.className = 'scene-dots';
  figure.querySelector('figcaption')?.append(caption, dots);

  let current = 0;
  let stopped = false;

  const buttons = SCENES.map((scene, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'scene-dot';
    button.setAttribute('aria-label', scene.dot);
    button.addEventListener('click', () => {
      stopped = true;
      show(i);
    });
    return button;
  });
  dots.replaceChildren(...buttons);

  const show = (index: number): void => {
    current = index;
    figure.dataset['scene'] = String(index);
    const scene = SCENES[index];
    if (scene) {
      stage.setAttribute('aria-label', scene.label);
      caption.textContent = scene.caption;
    }
    buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
  };

  show(0);
  window.setInterval(() => {
    if (stopped || figure.classList.contains('is-live') || figure.classList.contains('is-paused')) return;
    show(nextScene(current));
  }, SCENE_MS);
}
