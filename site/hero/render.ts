// Draws the hero picture: a spirit board, a planchette, a phone and a candle,
// with a jack-o'-lantern, a cobweb, three bats and low fog around them.
// All SVG, built here from the pure geometry in board.ts and seance.ts.
// Colours come from classes in site.css, which read kit/styles/tokens.css.
// It also lets the visitor steer: the mouse, a finger or a real phone's tilt
// moves the drawn phone, and the planchette follows it (live.ts has the maths).

import { BOARD, boardDigits, boardGlyphs, type Point } from './board';
import {
  DWELL_MS,
  NO_DWELL,
  READOUT_LENGTH,
  arrived,
  dwell,
  follow,
  letterUnder,
  nearestLetter,
  targetPose,
  tiltFromDevice,
  tiltFromPointer,
  type Dwell,
  type Tilt,
} from './live';
import { mountScenes } from './scenes';
import { BATS, BOARD_WORD, PHONE, SCENE, phonePose, restPose, seanceCss, spell, type Pose } from './seance';

const SVG_NS = 'http://www.w3.org/2000/svg';

type Attrs = Record<string, string | number>;

function svg(name: string, attrs: Attrs = {}, children: Array<SVGElement | string> = []): SVGElement {
  const node = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  for (const child of children) node.append(child);
  return node;
}

// The planchette, drawn around the centre of its window: a teardrop with the
// point up, and a round hole (fill-rule evenodd) so the letter shows through.
const R = BOARD.windowRadius;
const PLANCHETTE_BODY = 'M0 -68 C12 -45 40 -19 40 7 A40 40 0 0 1 -40 7 C-40 -19 -12 -45 0 -68 Z';
const PLANCHETTE_HOLE = `M${R} 0 A${R} ${R} 0 1 0 ${-R} 0 A${R} ${R} 0 1 0 ${R} 0 Z`;

const poseAttr = (pose: Pose): string => `translate(${pose.x} ${pose.y}) rotate(${pose.rotate})`;

function defs(): SVGElement {
  const fade = (id: string, tone: string, strength: number): SVGElement =>
    svg('radialGradient', { id }, [
      svg('stop', { offset: 0, class: tone, 'stop-opacity': strength }),
      // A middle stop makes the light fall off like light, not like a cone.
      svg('stop', { offset: 0.45, class: tone, 'stop-opacity': strength * 0.3 }),
      svg('stop', { offset: 1, class: tone, 'stop-opacity': 0 }),
    ]);
  return svg('defs', {}, [
    fade('seance-candlelight', 'g-ember', 0.3),
    fade('seance-spirit', 'g-spectral', 0.42),
    fade('seance-fog', 'g-bone', 0.26),
  ]);
}

const tenth = (n: number): number => Math.round(n * 10) / 10;

/**
 * A cobweb in the top right corner of the board's border, as one path: five
 * spokes from the corner, then three threads that sag between them.
 */
function cobweb(): SVGElement {
  const { width, inset } = BOARD;
  // A point on the border's rounded corner (its radius is 16).
  const corner: Point = { x: width - inset - 4.7, y: inset + 4.7 };
  const ends: readonly Point[] = [
    { x: width - inset - 60, y: inset },
    { x: corner.x - 46.2, y: corner.y + 19.1 },
    { x: corner.x - 29.7, y: corner.y + 29.7 },
    { x: corner.x - 19.1, y: corner.y + 46.2 },
    { x: width - inset, y: inset + 60 },
  ];
  const along = (end: Point, part: number): Point => ({
    x: corner.x + (end.x - corner.x) * part,
    y: corner.y + (end.y - corner.y) * part,
  });
  const xy = (p: Point): string => `${tenth(p.x)} ${tenth(p.y)}`;

  const parts = ends.map((end) => `M${xy(corner)} L${xy(end)}`);
  for (const part of [0.4, 0.7, 1]) {
    const knots = ends.map((end) => along(end, part));
    const first = knots[0];
    if (!first) continue;
    let thread = `M${xy(first)}`;
    knots.slice(1).forEach((knot, i) => {
      const before = knots[i] ?? knot;
      // Pull the middle of each stretch towards the corner, so the thread sags.
      const mid = along({ x: (before.x + knot.x) / 2, y: (before.y + knot.y) / 2 }, 0.8);
      thread += ` Q${xy(mid)} ${xy(knot)}`;
    });
    parts.push(thread);
  }
  return svg('path', { class: 's-web', d: parts.join(' ') });
}

function board(planchette: SVGElement): SVGElement {
  const { width, height, inset } = BOARD;
  const group = svg('g', {
    // The spirit board is scene 0 of the three the hero turns through (scenes.ts).
    class: 'scene scene-0',
    transform: `translate(${SCENE.board.x} ${SCENE.board.y}) rotate(${SCENE.board.tiltDeg} ${width / 2} ${height / 2})`,
  });

  group.append(
    svg('rect', { class: 's-board', width, height, rx: 26 }),
    svg('rect', { class: 's-rule', x: inset, y: inset, width: width - 2 * inset, height: height - 2 * inset, rx: 16 }),
    svg('text', { class: 's-word', x: 58, y: 68 }, ['YES']),
    svg('text', { class: 's-word', x: width - 58, y: 68, 'text-anchor': 'end' }, ['NO']),
    // The name and the claim are printed in the band between YES and NO by index.html (site.css places them).
  );

  for (const glyph of boardGlyphs()) {
    group.append(
      svg('text', { class: 's-letter', transform: `translate(${glyph.x} ${glyph.y}) rotate(${glyph.rotate})`, dy: '.35em' }, [
        glyph.char,
      ]),
    );
  }

  for (const digit of boardDigits()) {
    group.append(svg('text', { class: 's-digit', x: digit.x, y: digit.y }, [digit.char]));
  }
  group.append(svg('text', { class: 's-word', x: width / 2, y: 378, 'text-anchor': 'middle' }, ['GOODBYE']));

  group.append(cobweb(), planchette);
  return group;
}

function planchette(pose: Pose): SVGElement {
  return svg('g', { class: 'planchette', transform: poseAttr(pose) }, [
    svg('path', { class: 's-shadow', d: PLANCHETTE_BODY, transform: 'translate(5 9)' }),
    svg('circle', { cy: 4, r: 78, fill: 'url(#seance-spirit)' }),
    svg('path', { class: 's-planchette', d: `${PLANCHETTE_BODY} ${PLANCHETTE_HOLE}` }),
    svg('circle', { class: 's-window', r: R }),
    svg('circle', { class: 's-pin', cx: 0, cy: -52, r: 2 }),
  ]);
}

function candle(): SVGElement {
  const { x, y } = SCENE.candle;
  return svg('g', { transform: `translate(${x} ${y})` }, [
    svg('circle', { class: 'candle-glow', cx: 0, cy: -24, r: 240, fill: 'url(#seance-candlelight)' }),
    svg('ellipse', { class: 's-holder', cx: 0, cy: 86, rx: 26, ry: 7 }),
    svg('path', { class: 's-wax', d: 'M-13 86 V4 Q-13 0 -9 0 H9 Q13 0 13 4 V86 Z M13 8 Q19 12 17 26 Q16 32 13 30 Z' }),
    svg('path', { class: 's-wick', d: 'M0 0 V-7' }),
    // The flame is drawn from its base, so a scale flickers it in place.
    svg('g', { transform: 'translate(0 -7)' }, [
      svg('g', { class: 'flame' }, [
        svg('path', { class: 's-flame', d: 'M0 0 C-10 -8 -6 -22 0 -36 C6 -22 10 -8 0 0 Z' }),
        svg('path', { class: 's-flame-core', d: 'M0 -2 C-4 -7 -3 -14 0 -20 C3 -14 4 -7 0 -2 Z' }),
      ]),
    ]),
  ]);
}

// A small carved pumpkin beside the candle, drawn up from the middle of its foot.
// Its face and its glow breathe with the candle (site.css).
function pumpkin(): SVGElement {
  const { x, y } = SCENE.pumpkin;
  return svg('g', { transform: `translate(${x} ${y})` }, [
    svg('circle', { class: 'pumpkin-glow', cx: 0, cy: -22, r: 104, fill: 'url(#seance-candlelight)' }),
    svg('ellipse', { class: 's-shadow', cx: 2, cy: 1, rx: 34, ry: 5 }),
    svg('path', { class: 's-stem', d: 'M-4 -43 C-4 -50 -1 -55 5 -57 L8 -52 C5 -51 4 -48 4 -43 Z' }),
    svg('path', {
      class: 's-pumpkin',
      d: 'M0 -45 C22 -47 35 -35 35 -21 C35 -6 22 0 0 0 C-22 0 -35 -6 -35 -21 C-35 -35 -22 -47 0 -45 Z',
    }),
    svg('path', {
      class: 's-pumpkin-rib',
      d: 'M-13 -44 C-23 -32 -23 -12 -13 -1 M13 -44 C23 -32 23 -12 13 -1 M-25 -38 C-31 -28 -31 -14 -25 -5 M25 -38 C31 -28 31 -14 25 -5',
    }),
    svg('g', { class: 'pumpkin-face' }, [
      svg('path', { class: 's-carve', d: 'M-19 -25 L-11 -34 L-6 -23 Z M19 -25 L11 -34 L6 -23 Z M-3 -18 L0 -23 L3 -18 Z' }),
      svg('path', {
        class: 's-carve',
        d: 'M-21 -15 L-15 -12 L-11 -15 L-6 -11 L0 -14 L6 -11 L11 -15 L15 -12 L21 -15 C17 -5 8 -3 0 -3 C-8 -3 -17 -5 -21 -15 Z',
      }),
    ]),
  ]);
}

// One bat, about 28 units from wing tip to wing tip, drawn around its middle.
const BAT_SHAPE =
  'M0 -3 L2 -7 L3.5 -3.5 C7 -7 11 -6.5 14 -2.5 C12.5 -2.5 11 -1.5 10 0.5 C9 -1 7 -1 6 1 C5 0 2.5 1.5 0 5 C-2.5 1.5 -5 0 -6 1 C-7 -1 -9 -1 -10 0.5 C-11 -1.5 -12.5 -2.5 -14 -2.5 C-11 -6.5 -7 -7 -3.5 -3.5 L-2 -7 Z';

// In the markup each bat hangs between the board's printed name and NO. Its flight is in seanceCss,
// so it only flies when motion is allowed. The inner group flaps (site.css).
function bats(): SVGElement {
  return svg(
    'g',
    { class: 'scene scene-0' },
    BATS.map((bat, i) =>
      svg('g', { class: `bat bat-${i}`, transform: `translate(${bat.park.x} ${bat.park.y}) scale(${bat.size})` }, [
        svg('g', { class: 'bat-wings' }, [svg('path', { class: 's-bat', d: BAT_SHAPE })]),
      ]),
    ),
  );
}

// Low fog along the bottom of the picture, in two layers that drift past each other.
function fog(): SVGElement {
  const puff = (cx: number, cy: number, rx: number, ry: number): SVGElement =>
    svg('ellipse', { cx, cy, rx, ry, fill: 'url(#seance-fog)' });
  return svg('g', {}, [
    svg('g', { class: 'fog fog-a' }, [puff(110, 452, 260, 26), puff(560, 458, 300, 22)]),
    svg('g', { class: 'fog fog-b' }, [puff(-10, 462, 150, 18), puff(360, 448, 240, 24), puff(820, 460, 140, 20)]),
  ]);
}

const phoneAttr = (pose: Pose): string => {
  const { rotate, lift } = phonePose(pose);
  return `translate(${SCENE.phone.x} ${(SCENE.phone.y + lift).toFixed(2)}) rotate(${rotate.toFixed(2)})`;
};

function phone(pose: Pose): SVGElement {
  const body = svg('g', { transform: `scale(${SCENE.phone.scale})` }, [
    svg('rect', { class: 's-phone', x: -PHONE.width / 2, y: -PHONE.height / 2, width: PHONE.width, height: PHONE.height, rx: 20 }),
    svg('rect', { class: 's-phone-screen', x: -50, y: -98, width: 100, height: 196, rx: 12 }),
    svg('rect', { class: 's-phone-notch', x: -13, y: -107, width: 26, height: 4, rx: 2 }),
    // A room code and the connected state, as a ring and a word.
    svg('text', { class: 's-phone-code', x: 0, y: -62 }, ['K7M2Q']),
    svg('circle', { class: 's-phone-ring', cx: -33, cy: -38, r: 4 }),
    svg('text', { class: 's-phone-label', x: -23, y: -38, dy: '.35em' }, ['connected']),
    // One big zone with a level in it.
    svg('rect', { class: 's-phone-zone', x: -40, y: -14, width: 80, height: 96, rx: 10 }),
    svg('text', { class: 's-phone-label', x: 0, y: 12, 'text-anchor': 'middle' }, ['TILT']),
    svg('path', { class: 's-phone-level', d: 'M-26 46 H26' }),
    svg('circle', { class: 's-phone-dot', cx: 0, cy: 46, r: 4 }),
  ]);
  return svg('g', { class: 'phone scene scene-0', transform: phoneAttr(pose) }, [body]);
}

function fillReadout(readout: HTMLElement): void {
  let letter = 0;
  const spans = [...BOARD_WORD].map((char) => {
    const span = document.createElement('span');
    span.textContent = char;
    if (char.trim() !== '') {
      span.dataset['letter'] = String(letter);
      letter += 1;
    }
    return span;
  });
  readout.replaceChildren(...spans);
}

/** The read-out while the visitor steers: the letters rested on, then a dot for each empty place. */
function showDwell(readout: HTMLElement, text: string): void {
  const spans = Array.from({ length: READOUT_LENGTH }, (_, i) => {
    const span = document.createElement('span');
    const char = text[i];
    span.textContent = char ?? '·';
    if (char === undefined) span.className = 'readout-empty';
    return span;
  });
  readout.replaceChildren(...spans);
}

/** Where an element is right now, loop or not, read from its computed transform. */
function currentPose(node: SVGElement, fallback: Pose): Pose {
  const value = getComputedStyle(node).transform;
  if (!value || value === 'none') return fallback;
  try {
    const m = new DOMMatrixReadOnly(value);
    const pose = { x: m.e, y: m.f, rotate: (Math.atan2(m.b, m.a) * 180) / Math.PI };
    return Number.isFinite(pose.x + pose.y + pose.rotate) ? pose : fallback;
  } catch {
    return fallback;
  }
}

/** With nothing steering for this long, the planchette glides home and the loop starts again. */
const IDLE_MS = 6000;
/** How far a real phone must tilt, as a part of full tilt, before it starts steering. A phone lying on a table stays quiet. */
const DEVICE_WAKE = 0.08;
/** While steering, a real phone must move at least this much to count as still in use. */
const DEVICE_STIR = 0.02;
/** How long to wait for motion to come by itself before offering the button that asks for it. */
const MOTION_WAIT_MS = 1000;

const HINT_MOUSE = 'Move the mouse. The phone tilts and the planchette follows.';
const HINT_TOUCH = 'Tilt this phone, or drag across the picture. The planchette follows.';
const LIVE_LINE = 'It moves. Rest on a letter to write it down.';
const MOTION_REFUSED = 'The page cannot read motion here. Drag across the picture instead.';

/** The function some browsers have for asking the visitor for motion. It must be called from a tap. */
interface MotionGate {
  requestPermission?: () => Promise<string>;
}

interface Parts {
  figure: HTMLElement;
  picture: SVGElement;
  readout: HTMLElement;
  /** The first pose of the loop, where steering hands back to it. */
  home: Pose;
  /** The still pose. */
  still: Pose;
  onScreen: () => boolean;
}

/** Lets the visitor steer the picture. The loop plays until they do, and again 6 s after they stop. */
function steerable({ figure, picture, readout, home, still, onScreen }: Parts): void {
  const planchetteNode = picture.querySelector<SVGElement>('.planchette');
  const phoneNode = picture.querySelector<SVGElement>('.phone');
  const dot = picture.querySelector<SVGElement>('.s-phone-dot');
  if (!planchetteNode || !phoneNode || !dot) return;

  const caption = figure.querySelector<HTMLElement>('.caption');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const hint = window.matchMedia('(hover: hover) and (pointer: fine)').matches ? HINT_MOUSE : HINT_TOUCH;
  if (caption) caption.textContent = hint;

  let pose = still;
  // The phone answers faster than the planchette: the hand leads, the planchette follows.
  let lead = still;
  let target = still;
  let live = false;
  let returning = false;
  let lastInput = 0;
  let lastFrame = 0;
  let frame = 0;
  let rest: Dwell = NO_DWELL;
  let shown: string | null = null;
  let timer = 0;

  const draw = (): void => {
    planchetteNode.setAttribute('transform', `translate(${pose.x.toFixed(2)} ${pose.y.toFixed(2)}) rotate(${pose.rotate.toFixed(2)})`);
    phoneNode.setAttribute('transform', phoneAttr(lead));
    const { steer, lift } = phonePose(lead);
    dot.setAttribute('transform', `translate(${(steer * 22).toFixed(1)} ${(lift * 2).toFixed(1)})`);
  };

  const write = (): void => {
    if (rest.text === shown) return;
    shown = rest.text;
    showDwell(readout, shown);
  };

  const wake = (): void => {
    if (live) return;
    live = true;
    // Take over from wherever the loop has the planchette, so nothing jumps.
    if (!reduced.matches) pose = currentPose(planchetteNode, pose);
    lead = pose;
    draw();
    figure.classList.add('is-live');
    rest = NO_DWELL;
    shown = null;
    write();
    if (caption) {
      caption.textContent = LIVE_LINE;
      caption.classList.add('is-struck');
    }
  };

  const sleep = (): void => {
    live = false;
    returning = false;
    pose = still;
    lead = still;
    draw();
    // In the loop the level's dot rests in the middle.
    dot.removeAttribute('transform');
    figure.classList.remove('is-live');
    fillReadout(readout);
    if (caption) {
      caption.textContent = hint;
      caption.classList.remove('is-struck');
    }
  };

  const tick = (now: number): void => {
    frame = 0;
    const dt = Math.min(100, Math.max(0, now - lastFrame));
    lastFrame = now;
    if (!returning && now - lastInput > IDLE_MS) {
      returning = true;
      target = home;
    }
    pose = follow(pose, target, dt);
    lead = follow(lead, target, dt * 2.5);
    if (returning && arrived(pose, home)) {
      sleep();
      return;
    }
    draw();
    if (!returning) {
      rest = dwell(rest, letterUnder(pose), dt);
      write();
    }
    frame = requestAnimationFrame(tick);
  };

  // Reduced motion: no glide. The planchette is placed on the nearest letter at once.
  const snap = (): void => {
    const glyph = nearestLetter(target);
    // It leans as it would when steered there, which is less than the letter's own slant.
    pose = { x: glyph.x, y: glyph.y, rotate: target.rotate };
    lead = pose;
    draw();
    if (glyph.char === rest.letter) return;
    window.clearTimeout(timer);
    rest = dwell(rest, glyph.char, 0);
    timer = window.setTimeout(() => {
      rest = dwell(rest, glyph.char, DWELL_MS);
      write();
    }, DWELL_MS);
  };

  const input = (tilt: Tilt): void => {
    if (!onScreen()) return;
    lastInput = performance.now();
    returning = false;
    target = targetPose(tilt);
    wake();
    if (reduced.matches) {
      snap();
      return;
    }
    if (frame === 0) {
      lastFrame = lastInput;
      frame = requestAnimationFrame(tick);
    }
  };

  const onPointer = (event: PointerEvent): void => {
    input(tiltFromPointer(event.clientX, event.clientY, window.innerWidth, window.innerHeight));
  };
  window.addEventListener('pointermove', onPointer, { passive: true });
  window.addEventListener('pointerdown', onPointer, { passive: true });

  const ask = figure.querySelector<HTMLElement>('.motion-ask');
  const button = ask?.querySelector<HTMLButtonElement>('.motion-button');
  const note = ask?.querySelector<HTMLElement>('.motion-note');

  // A real phone. The first reading is how it is held; steering is measured from there.
  let restBeta: number | null = null;
  let anchor: Tilt | null = null;
  let heard = false;
  const onDevice = (event: DeviceOrientationEvent): void => {
    if (event.beta === null && event.gamma === null) return;
    // Motion is coming in, so there is nothing to ask for.
    heard = true;
    if (ask) ask.hidden = true;
    if (restBeta === null) restBeta = event.beta ?? 0;
    const tilt = tiltFromDevice(event.beta, event.gamma, restBeta);
    if (!anchor) {
      anchor = tilt;
      return;
    }
    const moved = Math.hypot(tilt.steer - anchor.steer, tilt.pitch - anchor.pitch);
    if (moved >= (live ? DEVICE_STIR : DEVICE_WAKE)) {
      anchor = tilt;
      input(tilt);
    } else if (live && !returning && !reduced.matches) {
      target = targetPose(tilt);
    }
  };

  if (!('DeviceOrientationEvent' in window)) return;
  // Most browsers send motion with no question. Listen at once.
  window.addEventListener('deviceorientation', onDevice, { passive: true });

  // Some browsers on a phone hand out motion only after a tap. Others have the
  // same function and need no tap. So the button is offered only on a touch
  // screen, and only when no motion has come by itself after a moment.
  const gate = window.DeviceOrientationEvent as unknown as MotionGate;
  if (typeof gate.requestPermission !== 'function' || !ask || !button) return;
  if (!window.matchMedia('(pointer: coarse)').matches) return;
  window.setTimeout(() => {
    if (!heard) ask.hidden = false;
  }, MOTION_WAIT_MS);
  const refused = (): void => {
    button.hidden = true;
    if (note) note.textContent = MOTION_REFUSED;
  };
  button.addEventListener('click', () => {
    gate.requestPermission?.().then((answer) => {
      if (answer === 'granted') ask.hidden = true;
      else refused();
    }, refused);
  });
}

/**
 * Builds the picture inside `stage` and the read-out letters inside `readout`.
 * `figure` holds both; it gets the `is-paused` class while it is off screen
 * and the `is-live` class while the visitor steers.
 */
export function mountSeance(figure: HTMLElement, stage: HTMLElement, readout: HTMLElement): void {
  const timeline = spell(BOARD_WORD);
  // The still version. The keyframes take over only when motion is allowed.
  const rest = restPose(timeline);
  const first = timeline.stops[0];
  const home: Pose = first ? { x: first.x, y: first.y, rotate: first.rotate } : rest;

  const style = document.createElement('style');
  style.textContent = seanceCss(timeline);

  const fogLayer = fog();
  const picture = svg('svg', { viewBox: `0 0 ${SCENE.width} ${SCENE.height}`, 'aria-hidden': 'true', focusable: 'false' }, [
    defs(),
    board(planchette(rest)),
    candle(),
    pumpkin(),
    phone(rest),
    fogLayer,
    bats(),
  ]);

  // This also takes away the "Setting the table." block that index.html shows until now.
  stage.replaceChildren(style, picture);
  fillReadout(readout);
  // The slide deck and the race take turns with the board, under the fog.
  mountScenes(figure, stage, picture, fogLayer);

  let seen = true;
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        seen = entry.isIntersecting;
        figure.classList.toggle('is-paused', !seen);
      }
    });
    observer.observe(stage);
  }

  steerable({ figure, picture, readout, home, still: rest, onScreen: () => seen });
}
