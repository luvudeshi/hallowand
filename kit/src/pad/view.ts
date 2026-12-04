// Draws the model. No decisions here: which screen, where each zone sits and what is lit
// all come from the reducer and the plan. Looks live in kit/styles/pad.css.
// Spec: .kiro/specs/kit-pad/design.md → "view.ts".

import type { DisplaySpec, PadLayout } from '../types';
import { COPY } from './copy';
import type { DisplayValues } from './display';
import { displayLabel, meterFraction, readoutText, safeImageSrc, valueOf } from './display';
import { GLYPH_PATHS, pipsOf, readoutRoles, splitHero, waitStep, zoneDress, type Glyph, type ReadoutRole } from './dress';
import type { Feel } from './feel';
import type { Insets, Rect } from './geometry';
import type { PadPlan } from './plan';
import type { PadModel, Screen } from './reducer';
import { screenOf } from './reducer';

export interface ViewHandlers {
  /** The person sent the five letters. */
  onCode(input: string): void;
  /** The first tap. Called inside the click, so a permission request made here counts as a gesture. */
  onTap(): void;
  /** "Call them again" after the pad gave up. */
  onRetry(): void;
}

export interface PadView {
  render(model: PadModel): void;
  /** Move the horizon's planchette and the wisp, and jolt when `jolts` has risen. Cheap: three custom properties. */
  feel(feel: Feel): void;
  /** Safe-area insets of the viewport, in px. */
  insets(): Insets;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
/** How long "It moves." stays over the pad when it first appears. */
const ARRIVE_MS = 1600;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function place(node: HTMLElement, rect: Rect): void {
  node.style.left = `${rect.x}px`;
  node.style.top = `${rect.y}px`;
  node.style.width = `${rect.w}px`;
  node.style.height = `${rect.h}px`;
}

/** The planchette: a rounded teardrop with a round window. Drawn here, no image file. */
function mark(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'pad-mark');
  svg.setAttribute('viewBox', '0 0 96 120');
  svg.setAttribute('aria-hidden', 'true');
  const body = document.createElementNS(SVG_NS, 'path');
  body.setAttribute('class', 'pad-mark__body');
  body.setAttribute('d', 'M48 116 C22 84 6 62 6 44 A42 42 0 0 1 90 44 C90 62 74 84 48 116 Z');
  const hole = document.createElementNS(SVG_NS, 'circle');
  hole.setAttribute('class', 'pad-mark__window');
  hole.setAttribute('cx', '48');
  hole.setAttribute('cy', '44');
  hole.setAttribute('r', '17');
  const glow = document.createElementNS(SVG_NS, 'circle');
  glow.setAttribute('class', 'pad-mark__glow');
  glow.setAttribute('cx', '48');
  glow.setAttribute('cy', '44');
  glow.setAttribute('r', '10');
  svg.append(body, hole, glow);
  return svg;
}

function svgPart(tag: string, className: string, attrs: Record<string, string>): SVGElement {
  const node = document.createElementNS(SVG_NS, tag);
  node.setAttribute('class', className);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  return node;
}

/** One of the engraved glyphs from dress.ts, as lines on a 48 × 48 grid. */
function glyph(name: Glyph, className: string): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', className);
  svg.setAttribute('viewBox', '0 0 48 48');
  svg.setAttribute('aria-hidden', 'true');
  for (const d of GLYPH_PATHS[name]) svg.append(svgPart('path', 'pad-glyph__line', { d }));
  return svg;
}

/** The small flame in the status strip and on the reconnecting notice. */
function flame(className: string): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', className);
  svg.setAttribute('viewBox', '0 0 16 22');
  svg.setAttribute('aria-hidden', 'true');
  svg.append(
    svgPart('path', 'pad-flame__body', {
      d: 'M8 1 C11 6 14.5 9 14.5 14 A6.5 6.5 0 0 1 1.5 14 C1.5 10 4.5 8.5 5.5 5 C7 7.5 8 6.5 8 1 Z',
    }),
  );
  return svg;
}

/** The flame that rides the surface of the vial's fill. The wrapper slides with the level. */
function lick(): HTMLElement {
  const wrap = el('div', 'pad-meter__lick');
  wrap.append(flame('pad-meter__tongue'));
  return wrap;
}

/** The sun and the moon from the corners of a spirit board. Decoration for the full-screen cards. */
function sky(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'pad-sky');
  svg.setAttribute('viewBox', '0 0 320 72');
  svg.setAttribute('preserveAspectRatio', 'xMidYMin meet');
  svg.setAttribute('aria-hidden', 'true');
  let rays = '';
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    const r0 = 16;
    const r1 = i % 2 === 0 ? 27 : 22;
    const at = (r: number): string => `${(36 + Math.cos(a) * r).toFixed(1)} ${(36 + Math.sin(a) * r).toFixed(1)}`;
    rays += `M${at(r0)} L${at(r1)} `;
  }
  svg.append(
    svgPart('circle', 'pad-sky__line', { cx: '36', cy: '36', r: '11' }),
    svgPart('path', 'pad-sky__line', { d: rays.trim() }),
    svgPart('path', 'pad-sky__line', { d: 'M292 14 A23 23 0 1 0 292 58 A17 17 0 1 1 292 14 Z' }),
    svgPart('path', 'pad-sky__line', { d: 'M70 36 H118 M202 36 H250 M132 36 L160 22 L188 36 L160 50 Z' }),
  );
  return svg;
}

/** A candle for the tap screen. The flame is its own shape so it can flicker. A snuffed one trails smoke. */
function candle(out = false): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', out ? 'pad-candle pad-candle--out' : 'pad-candle');
  svg.setAttribute('viewBox', '0 0 40 100');
  svg.setAttribute('aria-hidden', 'true');
  svg.append(
    svgPart('path', 'pad-candle__smoke', { d: 'M20 36 C14 28 26 24 20 16 C16 10 23 8 21 2' }),
    svgPart('path', 'pad-candle__flame', { d: 'M20 6 C29 21 31 30 20 40 C9 30 11 21 20 6 Z' }),
    svgPart('path', 'pad-candle__core', { d: 'M20 22 C24 29 25 33 20 38 C15 33 16 29 20 22 Z' }),
    svgPart('path', 'pad-candle__wick', { d: 'M20 38 L20 47' }),
    svgPart('path', 'pad-candle__wax', { d: 'M10 47 H30 V97 H10 Z M10 47 C10 58 15 58 15 66 C15 58 19 56 19 47' }),
  );
  return svg;
}

/** A quarter cobweb for the bottom-left corner of the stage: threads from the corner, sagging rings between them. */
function cobweb(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'pad-web');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('aria-hidden', 'true');
  const ends: Array<[number, number]> = [
    [100, 100],
    [95, 62],
    [76, 28],
    [42, 6],
    [0, 0],
  ];
  const at = (end: [number, number], r: number): [number, number] => [end[0] * r, 100 - (100 - end[1]) * r];
  let d = '';
  for (const end of ends) d += `M0 100 L${end[0]} ${end[1]} `;
  for (const r of [0.3, 0.52, 0.76, 1]) {
    ends.forEach((end, i) => {
      const [x, y] = at(end, r);
      if (i === 0) {
        d += `M${x.toFixed(1)} ${y.toFixed(1)} `;
        return;
      }
      const before = ends[i - 1] ?? end;
      const [px, py] = at(before, r);
      // The control point is pulled toward the corner, so each strand sags.
      const cx = ((px + x) / 2) * 0.86;
      const cy = 100 - (100 - (py + y) / 2) * 0.86;
      d += `Q${cx.toFixed(1)} ${cy.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)} `;
    });
  }
  svg.append(svgPart('path', 'pad-web__thread', { d: d.trim() }));
  return svg;
}

function tableLine(room: string | null): HTMLElement {
  const line = el('span', 'pad-card__table', room === null ? '' : `${COPY.table} ${room}`);
  line.dataset.padRoom = room ?? '';
  return line;
}

interface Readout {
  spec: DisplaySpec;
  role: ReadoutRole;
  /** The node whose text, picture or fill shows the value. */
  node: HTMLElement;
  /** Hero only: the large first word and the small rest. */
  head?: HTMLElement;
  tail?: HTMLElement;
  /** Rows only: the lanterns of a small count. */
  pips?: HTMLElement;
}

interface PadParts {
  layout: PadLayout;
  plan: PadPlan;
  stage: HTMLElement;
  state: HTMLElement;
  word: HTMLElement;
  readouts: Readout[];
  zones: HTMLElement[];
  veil: HTMLElement;
  dropped: HTMLElement;
  values: DisplayValues | null;
}

export function createView(root: HTMLElement, handlers: ViewHandlers): PadView {
  root.classList.add('pad');
  const probe = el('div', 'pad-probe');
  const host = el('div', 'pad-host');
  root.replaceChildren(probe, host);

  let screen: Screen | null = null;
  let pad: PadParts | null = null;
  let codeError: HTMLElement | null = null;
  let codeInput: HTMLInputElement | null = null;
  let lastFeel: Feel = { steer: 0, aimX: 0, aimY: 0, jolts: 0 };
  let joltTimer: ReturnType<typeof setTimeout> | undefined;
  let arriveTimer: ReturnType<typeof setTimeout> | undefined;
  let waitParts: { loader: HTMLElement; line: HTMLElement } | null = null;

  /** Three custom properties on the stage; pad.css turns them into transforms. */
  function paint(feel: Feel): void {
    if (pad === null) return;
    const style = pad.stage.style;
    style.setProperty('--feel-x', feel.steer.toFixed(3));
    style.setProperty('--aim-x', feel.aimX.toFixed(3));
    style.setProperty('--aim-y', feel.aimY.toFixed(3));
  }

  function feel(next: Feel): void {
    const jolted = next.jolts > lastFeel.jolts;
    const moved = next.steer !== lastFeel.steer || next.aimX !== lastFeel.aimX || next.aimY !== lastFeel.aimY;
    lastFeel = next;
    if (pad === null) return;
    if (moved) paint(next);
    if (jolted && pad.layout.gestures.includes('shake')) {
      const stage = pad.stage;
      stage.classList.add('is-jolt');
      clearTimeout(joltTimer);
      joltTimer = setTimeout(() => stage.classList.remove('is-jolt'), 320);
    }
  }

  function buildCode(model: PadModel): void {
    const card = el('section', 'pad-card');
    const form = el('form', 'pad-form');
    form.noValidate = true;
    const label = el('label', 'pad-form__label', COPY.codeLabel);
    label.htmlFor = 'pad-code';
    const input = el('input', 'pad-form__input');
    input.id = 'pad-code';
    input.name = 'code';
    input.type = 'text';
    input.inputMode = 'text';
    input.maxLength = 5;
    input.autocomplete = 'off';
    input.autocapitalize = 'characters';
    input.spellcheck = false;
    input.setAttribute('autocorrect', 'off');
    input.setAttribute('enterkeyhint', 'go');
    input.value = model.room ?? '';
    const error = el('p', 'pad-form__error');
    error.setAttribute('role', 'alert');
    const button = el('button', 'pad-button', COPY.codeButton);
    button.type = 'submit';
    form.append(label, input, error, button);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      handlers.onCode(input.value);
    });
    card.dataset.card = 'code';
    card.append(sky(), mark(), el('h1', 'pad-card__title', COPY.codeTitle), form);
    host.replaceChildren(card);
    codeError = error;
    codeInput = input;
  }

  function buildTap(model: PadModel): void {
    const button = el('button', 'pad-start');
    button.type = 'button';
    const altar = el('span', 'pad-start__altar');
    altar.append(el('span', 'pad-start__ring'), candle(), mark(), candle());
    button.append(
      sky(),
      tableLine(model.room),
      altar,
      el('span', 'pad-start__line', COPY.tap),
      el('span', 'pad-start__note', COPY.tapNote),
    );
    button.addEventListener('click', () => handlers.onTap());
    host.replaceChildren(button);
  }

  function buildCard(model: PadModel, which: 'wait' | 'lost' | 'ended'): void {
    const card = el('section', 'pad-card');
    card.setAttribute('role', which === 'wait' ? 'status' : 'alert');
    card.dataset.card = which;
    const altar = el('div', 'pad-card__altar');
    // The words sit together, so on a phone held sideways they form one column beside the altar.
    const words = el('div', 'pad-card__words');
    if (which === 'wait') {
      // The loader: the mark in a ring, and one line that follows the real steps of the way in.
      const loader = el('span', 'pad-loader');
      const ring = document.createElementNS(SVG_NS, 'svg');
      ring.setAttribute('class', 'pad-ring');
      ring.setAttribute('viewBox', '0 0 120 120');
      ring.setAttribute('aria-hidden', 'true');
      ring.append(
        svgPart('circle', 'pad-ring__track', { cx: '60', cy: '60', r: '54' }),
        svgPart('circle', 'pad-ring__arc', { cx: '60', cy: '60', r: '54', pathLength: '100' }),
      );
      loader.append(ring, mark());
      const line = el('p', 'pad-card__step');
      waitParts = { loader, line };
      altar.append(loader, candle());
      words.append(el('h1', 'pad-card__title', COPY.waiting), line, tableLine(model.room));
    } else if (which === 'lost') {
      const retry = el('button', 'pad-button', COPY.retry);
      retry.type = 'button';
      retry.addEventListener('click', () => handlers.onRetry());
      altar.append(mark(), candle(true));
      words.append(el('p', 'pad-card__text', COPY.gaveUp), retry);
    } else {
      altar.append(mark(), candle(true));
      words.append(el('p', 'pad-card__text', COPY.ended));
    }
    card.append(sky(), altar, words);
    host.replaceChildren(card);
  }

  function buildReadout(spec: DisplaySpec, role: ReadoutRole): [HTMLElement, Readout] {
    const box = el('div', 'pad-readout');
    box.dataset.kind = spec.kind;
    box.dataset.display = spec.id;
    box.dataset.role = role;
    const label = el('span', 'pad-readout__label', displayLabel(spec));
    const readout: Readout = { spec, role, node: box };
    if (spec.kind === 'meter') {
      // A vial: a cork, the glass, the fill, and three bubbles for when it is full.
      const track = el('div', 'pad-meter');
      track.setAttribute('role', 'meter');
      track.setAttribute('aria-label', displayLabel(spec));
      track.setAttribute('aria-valuemin', '0');
      track.setAttribute('aria-valuemax', '1');
      track.append(
        el('div', 'pad-meter__fill'),
        lick(),
        el('span', 'pad-meter__bubble'),
        el('span', 'pad-meter__bubble'),
        el('span', 'pad-meter__bubble'),
      );
      readout.node = track;
      box.append(el('span', 'pad-vial__cork'), track, label);
    } else if (spec.kind === 'image') {
      const image = el('img', 'pad-readout__image');
      image.alt = displayLabel(spec);
      image.draggable = false;
      image.hidden = true;
      readout.node = image;
      box.append(image, label);
    } else if (spec.kind === 'notes') {
      const notes = el('div', 'pad-notes');
      notes.tabIndex = 0;
      readout.node = notes;
      box.append(label, notes);
    } else if (role === 'hero') {
      const value = el('span', 'pad-readout__value');
      readout.head = el('span', 'pad-hero__head');
      readout.tail = el('span', 'pad-hero__tail');
      value.append(readout.head, readout.tail);
      readout.node = value;
      box.append(label, value);
    } else {
      readout.node = el('span', 'pad-readout__value');
      if (role === 'row') {
        readout.pips = el('span', 'pad-pips');
        readout.pips.setAttribute('aria-hidden', 'true');
        box.append(label, readout.pips, readout.node);
      } else {
        box.append(label, readout.node);
      }
    }
    return [box, readout];
  }

  function buildPad(model: PadModel, layout: PadLayout, plan: PadPlan, entering: boolean): void {
    const stage = el('div', entering ? 'pad-stage is-entering' : 'pad-stage');
    stage.dataset.rotation = String(plan.rotation);
    stage.dataset.shape = plan.shape;
    stage.dataset.gestures = layout.gestures.join(' ');
    stage.style.width = `${plan.stage.w}px`;
    stage.style.height = `${plan.stage.h}px`;
    stage.append(el('div', 'pad-glow'));

    const strip = el('header', 'pad-strip');
    strip.setAttribute('role', 'status');
    place(strip, plan.strip);
    const names = [model.app, layout.title].filter((name): name is string => typeof name === 'string' && name.trim() !== '');
    const title = el('span', 'pad-strip__title', [...new Set(names)].join(' · '));
    const state = el('span', 'pad-strip__state');
    const word = el('span', 'pad-strip__word');
    state.append(flame('pad-flame'), word);
    strip.append(title, state);
    stage.append(strip);

    const readouts: Readout[] = [];
    if (plan.panel !== null) {
      const panel = el('section', 'pad-panel');
      place(panel, plan.panel);
      const top = el('div', 'pad-panel__top');
      const rows = el('div', 'pad-readouts');
      const vials = el('div', 'pad-vials');
      const frames = el('div', 'pad-frames');
      const lines = el('div', 'pad-lines');
      const body = el('div', 'pad-panel__body');
      const display = layout.display ?? [];
      const roles = readoutRoles(display);
      display.forEach((spec, index) => {
        const role = roles[index] ?? 'row';
        const [box, readout] = buildReadout(spec, role);
        const home =
          role === 'meter' ? vials : role === 'image' ? frames : role === 'notes' ? body : role === 'line' ? lines : rows;
        home.append(box);
        readouts.push(readout);
      });
      top.append(rows, vials, frames);
      panel.append(mark(), top, lines, body);
      if (layout.gestures.includes('tilt')) {
        // The horizon: a planchette that slides and leans with the phone (see feel.ts).
        const feel = el('div', 'pad-feel');
        feel.setAttribute('aria-hidden', 'true');
        const arc = document.createElementNS(SVG_NS, 'svg');
        arc.setAttribute('class', 'pad-feel__arc');
        arc.setAttribute('viewBox', '0 0 300 60');
        arc.setAttribute('preserveAspectRatio', 'none');
        arc.append(
          svgPart('path', 'pad-feel__line', { d: 'M4 50 Q150 20 296 50' }),
          svgPart('path', 'pad-feel__tick', { d: 'M150 40 V47 M76 43 V49 M224 43 V49' }),
        );
        const rider = el('div', 'pad-feel__rider');
        rider.append(glyph('planchette', 'pad-feel__mark'));
        feel.append(arc, rider);
        feel.style.setProperty('--feel-w', `${Math.round(Math.max(0, plan.panel.w - 24) * 0.41)}px`);
        panel.append(feel);
      }
      stage.append(panel);
    }

    const zones: HTMLElement[] = [];
    for (const placed of plan.zones) {
      const zone = el('div', 'pad-zone');
      const dress = zoneDress(placed.spec);
      zone.dataset.zone = placed.spec.id;
      zone.dataset.mode = placed.spec.mode;
      zone.dataset.glyph = dress.glyph ?? 'none';
      zone.dataset.shape = dress.shape;
      zone.dataset.weight = dress.weight;
      const mode = placed.spec.mode === 'hold' ? COPY.hold : COPY.tapMode;
      zone.setAttribute('role', 'button');
      zone.setAttribute('aria-label', `${placed.spec.label}, ${mode}`);
      place(zone, placed.rect);
      // Padding keeps the face inside the safe part of a zone that reaches the glass edge.
      zone.style.paddingLeft = `${placed.inner.x - placed.rect.x}px`;
      zone.style.paddingTop = `${placed.inner.y - placed.rect.y}px`;
      zone.style.paddingRight = `${placed.rect.x + placed.rect.w - placed.inner.x - placed.inner.w}px`;
      zone.style.paddingBottom = `${placed.rect.y + placed.rect.h - placed.inner.y - placed.inner.h}px`;
      zone.style.setProperty('--zw', `${placed.inner.w}px`);
      zone.style.setProperty('--zh', `${placed.inner.h}px`);
      const face = el('span', 'pad-zone__face');
      if (dress.glyph !== null) {
        const carved = el('span', 'pad-zone__glyph');
        carved.append(glyph(dress.glyph, 'pad-glyph'));
        face.append(carved);
      }
      const label = el('span', 'pad-zone__label');
      label.append(el('span', 'pad-zone__name', placed.spec.label), el('span', 'pad-zone__mode', mode));
      face.append(label);
      zone.append(face);
      zones[placed.index] = zone;
      stage.append(zone);
    }

    if (layout.gestures.includes('point') && plan.zones.length > 0) {
      // The wisp: a small light over the zones that drifts with the aim (see feel.ts).
      const x0 = Math.min(...plan.zones.map((z) => z.inner.x));
      const y0 = Math.min(...plan.zones.map((z) => z.inner.y));
      const x1 = Math.max(...plan.zones.map((z) => z.inner.x + z.inner.w));
      const y1 = Math.max(...plan.zones.map((z) => z.inner.y + z.inner.h));
      const wisp = el('div', 'pad-wisp');
      wisp.setAttribute('aria-hidden', 'true');
      wisp.style.left = `${(x0 + x1) / 2}px`;
      wisp.style.top = `${(y0 + y1) / 2}px`;
      wisp.style.setProperty('--wisp-rx', `${Math.round((x1 - x0) * 0.3)}px`);
      wisp.style.setProperty('--wisp-ry', `${Math.round((y1 - y0) * 0.3)}px`);
      wisp.append(el('span', 'pad-wisp__core'));
      stage.append(wisp);
    }

    const top = plan.strip.y + plan.strip.h + (plan.notice?.h ?? 0);
    const content: Rect = { x: plan.safe.x, y: top, w: plan.safe.w, h: Math.max(0, plan.safe.y + plan.safe.h - top) };
    const veil = el('div', 'pad-veil');
    const dropped = el('div', 'pad-notice');
    dropped.dataset.kind = 'dropped';
    dropped.setAttribute('role', 'alert');
    place(dropped, content);
    const droppedText = el('p', 'pad-notice__text');
    droppedText.append(flame('pad-flame pad-flame--calling'), el('span', 'pad-notice__words', COPY.dropped));
    dropped.append(droppedText);
    veil.hidden = true;
    dropped.hidden = true;
    clearTimeout(arriveTimer);
    if (entering && model.link === 'open' && model.welcomed) {
      // The moment of connection: one plaque, then it leaves. It never takes a touch.
      const arrive = el('div', 'pad-arrive');
      arrive.setAttribute('aria-hidden', 'true');
      const plaque = el('p', 'pad-arrive__plaque');
      plaque.append(flame('pad-flame'), el('span', 'pad-arrive__words', COPY.connected), flame('pad-flame'));
      arrive.append(plaque);
      stage.append(arrive);
      arriveTimer = setTimeout(() => arrive.remove(), ARRIVE_MS);
    }
    if (plan.notice !== null && plan.notice.h > 0) {
      // Its own row in the plan, so it never covers a read-out or a zone.
      const note = el('div', 'pad-note');
      note.setAttribute('role', 'status');
      place(note, plan.notice);
      note.append(el('p', 'pad-note__text', COPY.noMotion));
      stage.append(note);
    }
    stage.append(cobweb(), veil, dropped);

    host.replaceChildren(stage);
    pad = { layout, plan, stage, state, word, readouts, zones, veil, dropped, values: null };
    paint(lastFeel);
  }

  function showValue(readout: Readout, values: DisplayValues): void {
    const value = valueOf(values, readout.spec.id);
    const { node, spec } = readout;
    if (spec.kind === 'meter') {
      const fraction = meterFraction(value);
      node.setAttribute('aria-valuenow', String(fraction));
      const box = node.parentElement;
      if (box !== null) box.dataset.full = fraction >= 1 ? 'true' : 'false';
      // On the glass, so the fill and the flame on its surface both read it.
      node.style.setProperty('--fill', String(fraction));
    } else if (spec.kind === 'image') {
      const src = safeImageSrc(value);
      if (node instanceof HTMLImageElement) {
        node.hidden = src === null;
        if (src === null) node.removeAttribute('src');
        else if (node.getAttribute('src') !== src) node.src = src;
      }
    } else if (readout.head !== undefined && readout.tail !== undefined) {
      const { head, tail } = splitHero(readoutText(value));
      if (readout.head.textContent !== head) {
        readout.head.textContent = head;
        // The longer the big word, the smaller it is set, so it shrinks before it is cut.
        node.style.setProperty('--hc', String(Math.max(2, [...head].length)));
      }
      if (readout.tail.textContent !== tail) readout.tail.textContent = tail;
    } else {
      const text = readoutText(value);
      if (node.textContent !== text) node.textContent = text;
      if (readout.pips !== undefined) showPips(readout.pips, spec.kind === 'text' ? pipsOf(text) : null);
    }
  }

  /** Lanterns for a small count such as "2 / 3": one per lap, lit up to the current one. */
  function showPips(box: HTMLElement, pips: { lit: number; total: number } | null): void {
    const total = pips?.total ?? 0;
    while (box.childElementCount > total) box.lastElementChild?.remove();
    while (box.childElementCount < total) box.append(el('span', 'pad-pip'));
    Array.from(box.children).forEach((pip, index) => pip.classList.toggle('is-lit', pips !== null && index < pips.lit));
  }

  function updatePad(model: PadModel, parts: PadParts): void {
    const moving = model.link === 'open' && model.welcomed;
    parts.state.dataset.state = moving ? 'moving' : 'calling';
    parts.stage.dataset.link = moving ? 'moving' : 'calling';
    const stateText = moving ? COPY.connected : '';
    if (parts.word.textContent !== stateText) parts.word.textContent = stateText;

    if (parts.values !== model.values) {
      for (const readout of parts.readouts) showValue(readout, model.values);
      parts.values = model.values;
    }

    const lit = new Map<number, { x: number; y: number }>();
    for (const pointer of Object.values(model.pointers)) {
      if (pointer.lit) lit.set(pointer.index, { x: pointer.x, y: pointer.y });
    }
    parts.zones.forEach((zone, index) => {
      const at = lit.get(index);
      zone.classList.toggle('is-down', at !== undefined);
      if (zone.dataset.mode === 'hold') zone.setAttribute('aria-pressed', at !== undefined ? 'true' : 'false');
      if (at !== undefined) {
        zone.style.setProperty('--tx', `${(at.x * 100).toFixed(1)}%`);
        zone.style.setProperty('--ty', `${(at.y * 100).toFixed(1)}%`);
      }
    });

    parts.veil.hidden = moving;
    parts.dropped.hidden = moving;
  }

  function render(model: PadModel): void {
    const next = screenOf(model);
    root.dataset.screen = next;
    root.dataset.theme = model.layout?.theme ?? 'ember';

    if (next === 'pad' && model.layout !== null && model.plan !== null) {
      if (screen !== 'pad' || pad === null || pad.layout !== model.layout || pad.plan !== model.plan) {
        // The entrance plays once, when the pad first appears: not for a new layout or a resize.
        buildPad(model, model.layout, model.plan, screen !== 'pad');
      }
      screen = next;
      if (pad !== null) updatePad(model, pad);
      return;
    }

    if (next !== screen) {
      pad = null;
      codeError = null;
      codeInput = null;
      waitParts = null;
      if (next === 'code') buildCode(model);
      else if (next === 'tap') buildTap(model);
      else buildCard(model, next === 'pad' ? 'wait' : next);
      screen = next;
    }
    if (next === 'wait' && waitParts !== null) {
      const step = waitStep(model.link, model.attempts);
      const text = step === 'heard' ? COPY.heard : step === 'again' ? COPY.knockAgain : COPY.knock;
      waitParts.loader.dataset.step = step;
      if (waitParts.line.textContent !== text) waitParts.line.textContent = text;
    }
    if (next === 'code' && codeError !== null) {
      const text = model.link === 'no-table' ? COPY.wrongCode : '';
      if (codeError.textContent !== text) {
        codeError.textContent = text;
        if (text !== '') codeInput?.focus();
      }
    }
  }

  function insets(): Insets {
    const style = getComputedStyle(probe);
    const px = (value: string): number => {
      const n = Number.parseFloat(value);
      return Number.isFinite(n) ? n : 0;
    };
    return {
      top: px(style.paddingTop),
      right: px(style.paddingRight),
      bottom: px(style.paddingBottom),
      left: px(style.paddingLeft),
    };
  }

  return { render, feel, insets };
}
