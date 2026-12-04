// Draws the model. No decisions here: which screen, where each zone sits and what is lit
// all come from the reducer and the plan. Looks live in kit/styles/pad.css.
// Spec: .kiro/specs/kit-pad/design.md → "view.ts".

import type { DisplaySpec, PadLayout } from '../types';
import { COPY } from './copy';
import type { DisplayValues } from './display';
import { displayLabel, meterFraction, readoutText, safeImageSrc, valueOf } from './display';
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
  /** Safe-area insets of the viewport, in px. */
  insets(): Insets;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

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

/** A candle for the tap screen. The flame is its own shape so it can flicker. */
function candle(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'pad-candle');
  svg.setAttribute('viewBox', '0 0 40 100');
  svg.setAttribute('aria-hidden', 'true');
  svg.append(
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
  /** The node whose text, picture or fill shows the value. */
  node: HTMLElement;
}

interface PadParts {
  layout: PadLayout;
  plan: PadPlan;
  state: HTMLElement;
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
    card.append(mark(), el('h1', 'pad-card__title', COPY.codeTitle), form);
    host.replaceChildren(card);
    codeError = error;
    codeInput = input;
  }

  function buildTap(model: PadModel): void {
    const button = el('button', 'pad-start');
    button.type = 'button';
    const altar = el('span', 'pad-start__altar');
    altar.append(candle(), mark(), candle());
    button.append(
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
    if (which === 'wait') {
      card.append(mark(), el('h1', 'pad-card__title', COPY.waiting), tableLine(model.room));
    } else if (which === 'lost') {
      const retry = el('button', 'pad-button', COPY.retry);
      retry.type = 'button';
      retry.addEventListener('click', () => handlers.onRetry());
      card.append(mark(), el('p', 'pad-card__text', COPY.gaveUp), retry);
    } else {
      card.append(mark(), el('p', 'pad-card__text', COPY.ended));
    }
    host.replaceChildren(card);
  }

  function buildReadout(spec: DisplaySpec): [HTMLElement, Readout] {
    const box = el('div', 'pad-readout');
    box.dataset.kind = spec.kind;
    box.dataset.display = spec.id;
    const label = el('span', 'pad-readout__label', displayLabel(spec));
    let node: HTMLElement;
    if (spec.kind === 'meter') {
      const track = el('div', 'pad-meter');
      track.setAttribute('role', 'meter');
      track.setAttribute('aria-label', displayLabel(spec));
      track.setAttribute('aria-valuemin', '0');
      track.setAttribute('aria-valuemax', '1');
      track.append(el('div', 'pad-meter__fill'));
      node = track;
    } else if (spec.kind === 'image') {
      const image = el('img', 'pad-readout__image');
      image.alt = displayLabel(spec);
      image.draggable = false;
      image.hidden = true;
      node = image;
    } else if (spec.kind === 'notes') {
      node = el('div', 'pad-notes');
      node.tabIndex = 0;
    } else {
      node = el('span', 'pad-readout__value');
    }
    box.append(label, node);
    return [box, { spec, node }];
  }

  function buildPad(model: PadModel, layout: PadLayout, plan: PadPlan): void {
    const stage = el('div', 'pad-stage');
    stage.dataset.rotation = String(plan.rotation);
    stage.dataset.shape = plan.shape;
    stage.style.width = `${plan.stage.w}px`;
    stage.style.height = `${plan.stage.h}px`;

    const strip = el('header', 'pad-strip');
    strip.setAttribute('role', 'status');
    place(strip, plan.strip);
    const names = [model.app, layout.title].filter((name): name is string => typeof name === 'string' && name.trim() !== '');
    const title = el('span', 'pad-strip__title', [...new Set(names)].join(' · '));
    const state = el('span', 'pad-strip__state');
    strip.append(title, state);
    stage.append(strip);

    const readouts: Readout[] = [];
    if (plan.panel !== null) {
      const panel = el('section', 'pad-panel');
      place(panel, plan.panel);
      const small = el('div', 'pad-readouts');
      const body = el('div', 'pad-panel__body');
      for (const spec of layout.display ?? []) {
        const [box, readout] = buildReadout(spec);
        (spec.kind === 'image' || spec.kind === 'notes' ? body : small).append(box);
        readouts.push(readout);
      }
      panel.append(mark(), small, body);
      stage.append(panel);
    }

    const zones: HTMLElement[] = [];
    for (const placed of plan.zones) {
      const zone = el('div', 'pad-zone');
      zone.dataset.zone = placed.spec.id;
      zone.dataset.mode = placed.spec.mode;
      const mode = placed.spec.mode === 'hold' ? COPY.hold : COPY.tapMode;
      zone.setAttribute('role', 'button');
      zone.setAttribute('aria-label', `${placed.spec.label}, ${mode}`);
      place(zone, placed.rect);
      // Padding keeps the label inside the safe part of a zone that reaches the glass edge.
      zone.style.paddingLeft = `${placed.inner.x - placed.rect.x}px`;
      zone.style.paddingTop = `${placed.inner.y - placed.rect.y}px`;
      zone.style.paddingRight = `${placed.rect.x + placed.rect.w - placed.inner.x - placed.inner.w}px`;
      zone.style.paddingBottom = `${placed.rect.y + placed.rect.h - placed.inner.y - placed.inner.h}px`;
      zone.style.setProperty('--zw', `${placed.inner.w}px`);
      const label = el('span', 'pad-zone__label');
      label.append(el('span', 'pad-zone__name', placed.spec.label), el('span', 'pad-zone__mode', mode));
      zone.append(label);
      zones[placed.index] = zone;
      stage.append(zone);
    }

    const top = plan.strip.y + plan.strip.h + (plan.notice?.h ?? 0);
    const content: Rect = { x: plan.safe.x, y: top, w: plan.safe.w, h: Math.max(0, plan.safe.y + plan.safe.h - top) };
    const veil = el('div', 'pad-veil');
    const dropped = el('div', 'pad-notice');
    dropped.dataset.kind = 'dropped';
    dropped.setAttribute('role', 'alert');
    place(dropped, content);
    dropped.append(el('p', 'pad-notice__text', COPY.dropped));
    veil.hidden = true;
    dropped.hidden = true;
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
    pad = { layout, plan, state, readouts, zones, veil, dropped, values: null };
  }

  function showValue(readout: Readout, values: DisplayValues): void {
    const value = valueOf(values, readout.spec.id);
    const { node, spec } = readout;
    if (spec.kind === 'meter') {
      const fraction = meterFraction(value);
      node.setAttribute('aria-valuenow', String(fraction));
      const box = node.parentElement;
      if (box !== null) box.dataset.full = fraction >= 1 ? 'true' : 'false';
      const fill = node.firstElementChild;
      if (fill instanceof HTMLElement) fill.style.setProperty('--fill', String(fraction));
    } else if (spec.kind === 'image') {
      const src = safeImageSrc(value);
      if (node instanceof HTMLImageElement) {
        node.hidden = src === null;
        if (src === null) node.removeAttribute('src');
        else if (node.getAttribute('src') !== src) node.src = src;
      }
    } else {
      const text = readoutText(value);
      if (node.textContent !== text) node.textContent = text;
    }
  }

  function updatePad(model: PadModel, parts: PadParts): void {
    const moving = model.link === 'open' && model.welcomed;
    parts.state.dataset.state = moving ? 'moving' : 'calling';
    const stateText = moving ? COPY.connected : '';
    if (parts.state.textContent !== stateText) parts.state.textContent = stateText;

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
        buildPad(model, model.layout, model.plan);
      }
      screen = next;
      if (pad !== null) updatePad(model, pad);
      return;
    }

    if (next !== screen) {
      pad = null;
      codeError = null;
      codeInput = null;
      if (next === 'code') buildCode(model);
      else if (next === 'tap') buildTap(model);
      else buildCard(model, next === 'pad' ? 'wait' : next);
      screen = next;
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

  return { render, insets };
}
