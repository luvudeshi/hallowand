// Draws the hero picture: a spirit board, a planchette, a phone and a candle.
// All SVG, built here from the pure geometry in board.ts and seance.ts.
// Colours come from classes in site.css, which read kit/styles/tokens.css.

import { BOARD, boardGlyphs } from './board';
import { BOARD_WORD, SCENE, phonePose, restPose, seanceCss, spell, type Pose } from './seance';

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
  ]);
}

function board(planchette: SVGElement): SVGElement {
  const { width, height, inset } = BOARD;
  const group = svg('g', {
    transform: `translate(${SCENE.board.x} ${SCENE.board.y}) rotate(${SCENE.board.tiltDeg} ${width / 2} ${height / 2})`,
  });

  group.append(
    svg('rect', { class: 's-board', width, height, rx: 26 }),
    svg('rect', { class: 's-rule', x: inset, y: inset, width: width - 2 * inset, height: height - 2 * inset, rx: 16 }),
    svg('text', { class: 's-word', x: 58, y: 68 }, ['YES']),
    svg('text', { class: 's-word', x: width - 58, y: 68, 'text-anchor': 'end' }, ['NO']),
    // A crescent moon and three stars between YES and NO.
    svg('path', { class: 's-ornament', d: 'M0 -16 A16 16 0 0 0 0 16 A22 22 0 0 1 0 -16 Z', transform: `translate(${width / 2 + 6} 60)` }),
    svg('circle', { class: 's-ornament', cx: width / 2 - 34, cy: 52, r: 1.6 }),
    svg('circle', { class: 's-ornament', cx: width / 2 + 34, cy: 46, r: 1.4 }),
    svg('circle', { class: 's-ornament', cx: width / 2 + 26, cy: 76, r: 1.2 }),
  );

  for (const glyph of boardGlyphs()) {
    group.append(
      svg('text', { class: 's-letter', transform: `translate(${glyph.x} ${glyph.y}) rotate(${glyph.rotate})`, dy: '.35em' }, [
        glyph.char,
      ]),
    );
  }

  [...'1234567890'].forEach((digit, i) => {
    group.append(svg('text', { class: 's-digit', x: width / 2 + (i - 4.5) * 30, y: 348 }, [digit]));
  });
  group.append(svg('text', { class: 's-word', x: width / 2, y: 378, 'text-anchor': 'middle' }, ['GOODBYE']));

  group.append(planchette);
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

function phone(pose: Pose): SVGElement {
  const { rotate, lift } = phonePose(pose);
  const body = svg('g', { transform: `scale(${SCENE.phone.scale})` }, [
    svg('rect', { class: 's-phone', x: -58, y: -112, width: 116, height: 224, rx: 20 }),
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
  return svg('g', { class: 'phone', transform: `translate(${SCENE.phone.x} ${(SCENE.phone.y + lift).toFixed(2)}) rotate(${rotate.toFixed(2)})` }, [body]);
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

/**
 * Builds the picture inside `stage` and the read-out letters inside `readout`.
 * `figure` holds both; it gets the `is-paused` class while it is off screen.
 */
export function mountSeance(figure: HTMLElement, stage: HTMLElement, readout: HTMLElement): void {
  const timeline = spell(BOARD_WORD);
  // The still version. The keyframes take over only when motion is allowed.
  const rest = restPose(timeline);

  const style = document.createElement('style');
  style.textContent = seanceCss(timeline);

  const picture = svg('svg', { viewBox: `0 0 ${SCENE.width} ${SCENE.height}`, 'aria-hidden': 'true', focusable: 'false' }, [
    defs(),
    board(planchette(rest)),
    candle(),
    phone(rest),
  ]);

  stage.replaceChildren(style, picture);
  fillReadout(readout);

  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) figure.classList.toggle('is-paused', !entry.isIntersecting);
    });
    observer.observe(stage);
  }
}
