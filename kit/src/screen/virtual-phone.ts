// The ghost phone you can see: a small phone in the corner, driven by the keyboard and
// the mouse. DOM only. The pose maths is in virtual-model.ts and the protocol end is in
// virtual-client.ts, so what it sends takes the same path as a real phone.
// Its keys are taught twice: always on its own screen, and on a card under it that
// drops each hint once that control has been used.
// Spec: .kiro/specs/kit-screen/ (requirements 9 and 11.10 to 11.13).

import '../../styles/kit.css';
import type { DisplayPatch, DisplaySpec, PadLayout, ZoneSpec } from '../types';
import { COPY } from './copy';
import type { GhostHandle, GhostStart } from './connect';
import { layerClass } from './overlay';
import { joinGhost, type GhostClient } from './virtual-client';
import {
  NO_GHOST_INPUT,
  freshGhost,
  ghostFrame,
  ghostHints,
  ghostSent,
  ghostStep,
  hintsLeft,
  keyForZone,
  longestPiece,
  neutralGhostFrame,
  zoneForKey,
  type GhostControl,
  type GhostInput,
  type GhostState,
} from './virtual-model';

/** The protocol caps motion at 60 frames a second. A 120 Hz screen must not double it. */
const MIN_FRAME_GAP_MS = 15;
const TAP_FLASH_MS = 160;
const MAX_BUZZ_MS = 600;
/**
 * How far the drawing leans for a degree of steer. At full lock that is about 6 degrees:
 * enough to see, and the corners of the wide phone stay inside its 20 px margin.
 */
const LEAN = 0.14;
/** The mouse moves all the time, so its hint stays this long after the first move. */
const AIM_HINT_MS = 5000;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement;
}

/** '1'..'9' from the physical key, so Shift cannot change which key came up. */
function digitOf(event: KeyboardEvent): string | null {
  return /^(?:Digit|Numpad)([1-9])$/.exec(event.code)?.[1] ?? (/^[1-9]$/.test(event.key) ? event.key : null);
}

function meterShare(value: string | number | undefined): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0;
}

export function startGhostPhone(start: GhostStart, mount: HTMLElement): GhostHandle {
  const { tuning } = start;
  let layout: PadLayout = start.layout;
  let client: GhostClient | null = null;
  let stopped = false;

  let state: GhostState = freshGhost();
  const input: GhostInput = { ...NO_GHOST_INPUT };
  let shakeQueued = false;
  /** The next frame must be the neutral pose: the screen calibrates on it. */
  let needNeutral = true;
  let lastTick: number | null = null;
  let lastSent = -Infinity;
  let raf = 0;
  let shownLean = 0;

  /** Which zone each held number key pressed. */
  const keyZones = new Map<string, string>();
  /** How many keys or pointers hold each zone. */
  const holds = new Map<string, number>();
  const zoneNodes = new Map<string, HTMLElement>();
  const readNodes = new Map<string, HTMLElement>();
  /** The steer key caps drawn on the phone's screen. They light while a key is held. */
  const steerCaps = new Map<'left' | 'right', HTMLElement>();
  /** Controls the person has used once. Their hints leave the card. */
  const used = new Set<GhostControl>();
  let aimTimerSet = false;
  let timers: number[] = [];

  // --- drawing ---------------------------------------------------------------

  const root = el('div', `pl-ghost ${layerClass(mount) === 'pl-layer' ? '' : 'pl-ghost--page'}`.trim());
  root.setAttribute('role', 'group');
  root.setAttribute('aria-label', COPY.ghostTitle);
  // The button says what it does. With the phone hidden it is the tab that brings it back.
  const title = el('button', 'pl-ghost__title', COPY.ghostHide);
  title.type = 'button';
  title.dataset.plAction = 'ghost-toggle';
  title.setAttribute('aria-expanded', 'true');
  const phone = el('div', 'pl-ghost__phone');
  const screen = el('div', 'pl-ghost__screen');
  phone.append(screen);
  const hints = el('ul', 'pl-ghost__hints');
  // The card sits above the phone, so the phone does not jump when the card goes.
  root.append(title, hints, phone);
  mount.append(root);

  title.addEventListener('click', () => {
    const hide = root.dataset.plMin === undefined;
    if (hide) root.dataset.plMin = '';
    else delete root.dataset.plMin;
    title.setAttribute('aria-expanded', String(!hide));
    title.textContent = hide ? COPY.ghostShow : COPY.ghostHide;
  });

  function zoneNode(zone: ZoneSpec, index: number): HTMLElement {
    const node = el('div', 'pl-ghost__zone');
    node.dataset.plZone = zone.id;
    node.dataset.plMode = zone.mode;
    const key = keyForZone(layout, index);
    if (key !== null) {
      const cap = el('kbd', 'pl-kbd', key);
      cap.dataset.plKey = key;
      node.append(cap);
    }
    const label = el('span', 'pl-ghost__label', zone.label);
    // kit.css sizes the label from its longest piece and never goes under 12 px.
    label.style.setProperty('--pl-chars', String(longestPiece(zone.label)));
    node.append(label);
    node.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      node.setPointerCapture?.(event.pointerId);
      press(zone);
    });
    const lift = (): void => {
      if (zone.mode === 'hold') release(zone.id);
    };
    node.addEventListener('pointerup', lift);
    node.addEventListener('pointercancel', lift);
    zoneNodes.set(zone.id, node);
    return node;
  }

  function readNode(spec: DisplaySpec): HTMLElement {
    const node = el('div', 'pl-ghost__read');
    node.dataset.plRead = spec.kind;
    if (spec.label) node.append(el('span', 'pl-ghost__read-label', spec.label));
    const value = el(spec.kind === 'image' ? 'img' : 'span', 'pl-ghost__read-value');
    if (value instanceof HTMLImageElement) {
      value.alt = spec.label ?? '';
      value.hidden = true;
    }
    node.append(value);
    readNodes.set(spec.id, value);
    return node;
  }

  /** The keys besides the zone numbers, drawn on the phone's own screen. */
  function teachStrip(): HTMLElement {
    const strip = el('div', 'pl-ghost__teach');
    steerCaps.clear();
    for (const hint of ghostHints(layout)) {
      const item = el('span', 'pl-ghost__teach-item');
      item.dataset.plTeach = hint.id;
      const does = el('span', 'pl-ghost__teach-does', hint.does);
      if (hint.id === 'steer') {
        const left = el('kbd', 'pl-kbd pl-kbd--small', hint.keys[0] ?? '');
        const right = el('kbd', 'pl-kbd pl-kbd--small', hint.keys[1] ?? '');
        left.dataset.plSteer = 'left';
        right.dataset.plSteer = 'right';
        steerCaps.set('left', left);
        steerCaps.set('right', right);
        item.append(left, does, right);
      } else {
        item.append(...hint.keys.map((key) => el('kbd', 'pl-kbd pl-kbd--small', key)), does);
      }
      strip.append(item);
    }
    return strip;
  }

  function lightSteer(): void {
    for (const [name, cap] of steerCaps) {
      if (input[name]) cap.dataset.plDown = '';
      else delete cap.dataset.plDown;
    }
  }

  function drawHints(): void {
    hints.replaceChildren(
      ...hintsLeft(ghostHints(layout), used).map((hint) => {
        const item = el('li', 'pl-ghost__hint');
        item.dataset.plHint = hint.id;
        item.append(...hint.keys.map((key) => el('kbd', 'pl-kbd', key)), el('span', 'pl-ghost__does', hint.does));
        return item;
      }),
    );
  }

  function markUsed(control: GhostControl): void {
    if (used.has(control)) return;
    used.add(control);
    drawHints();
  }

  function column(name: string, zones: Array<[ZoneSpec, number]>): HTMLElement {
    const col = el('div', `pl-ghost__col pl-ghost__col--${name}`);
    col.append(...zones.map(([zone, index]) => zoneNode(zone, index)));
    return col;
  }

  function draw(): void {
    zoneNodes.clear();
    readNodes.clear();
    root.dataset.plOrientation = layout.orientation;
    root.dataset.plTheme = layout.theme ?? 'ember';

    const indexed = layout.zones.map((zone, index): [ZoneSpec, number] => [zone, index]);
    const inArea = (...areas: ZoneSpec['area'][]): Array<[ZoneSpec, number]> =>
      areas.flatMap((area) => indexed.filter(([zone]) => zone.area === area));
    const left = inArea('left');
    const right = inArea('right');
    const middle = inArea('top', 'center', 'full', 'bottom');

    const bar = el('div', 'pl-ghost__bar', layout.title ?? client?.app ?? '');
    const panel = el('div', 'pl-ghost__panel');
    panel.append(...(layout.display ?? []).map(readNode));
    const mid = column('mid', middle);
    const cols = el('div', 'pl-ghost__cols');
    const teach = teachStrip();

    // Same plan as the real phone page: left and right columns for the thumbs, read-outs
    // on top when the phone is tall and between the thumbs when it is wide.
    if (layout.orientation === 'landscape') {
      const centre = el('div', 'pl-ghost__centre');
      centre.append(bar, panel, mid, teach);
      if (left.length > 0) cols.append(column('left', left));
      cols.append(centre);
      if (right.length > 0) cols.append(column('right', right));
      screen.replaceChildren(cols);
    } else {
      if (left.length > 0) cols.append(column('left', left));
      if (middle.length > 0) cols.append(mid);
      if (right.length > 0) cols.append(column('right', right));
      screen.replaceChildren(bar, panel, cols, teach);
    }

    lightSteer();
    drawHints();
    showValues(client?.shown ?? {});
  }

  function showValues(shown: DisplayPatch): void {
    for (const spec of layout.display ?? []) {
      const node = readNodes.get(spec.id);
      if (!node) continue;
      const value = shown[spec.id];
      if (node instanceof HTMLImageElement) {
        const ok = typeof value === 'string' && value.startsWith('data:image/');
        node.hidden = !ok;
        if (ok) node.src = value;
        else node.removeAttribute('src');
      } else if (spec.kind === 'meter') {
        node.style.setProperty('--pl-share', String(meterShare(value)));
        node.textContent = '';
      } else {
        node.textContent = value === undefined ? '' : String(value);
      }
    }
  }

  // --- zones -----------------------------------------------------------------

  function press(zone: ZoneSpec): void {
    if (!client) return;
    const node = zoneNodes.get(zone.id);
    if (zone.mode === 'tap') {
      client.sendZone(zone.id, 'tap', performance.now());
      if (node) {
        node.dataset.plDown = '';
        timers.push(window.setTimeout(() => delete node.dataset.plDown, TAP_FLASH_MS));
      }
      return;
    }
    const count = holds.get(zone.id) ?? 0;
    holds.set(zone.id, count + 1);
    if (count === 0) {
      client.sendZone(zone.id, 'down', performance.now());
      if (node) node.dataset.plDown = '';
    }
  }

  function release(id: string): void {
    const count = holds.get(id) ?? 0;
    if (count === 0) return;
    if (count > 1) {
      holds.set(id, count - 1);
      return;
    }
    holds.delete(id);
    client?.sendZone(id, 'up', performance.now());
    const node = zoneNodes.get(id);
    if (node) delete node.dataset.plDown;
  }

  function releaseEverything(): void {
    input.left = false;
    input.right = false;
    lightSteer();
    keyZones.clear();
    for (const id of [...holds.keys()]) {
      holds.set(id, 1);
      release(id);
    }
  }

  // --- keys and mouse --------------------------------------------------------

  function onKeyDown(event: KeyboardEvent): void {
    if (!client || isTyping(event.target) || event.ctrlKey || event.metaKey || event.altKey) return;
    if (layout.gestures.includes('tilt')) {
      const left = event.key === 'ArrowLeft' || event.code === 'KeyA';
      const right = event.key === 'ArrowRight' || event.code === 'KeyD';
      if (left || right) {
        if (left) input.left = true;
        else input.right = true;
        lightSteer();
        markUsed('steer');
        event.preventDefault();
        return;
      }
    }
    if (layout.gestures.includes('shake') && event.code === 'Space') {
      if (!event.repeat) shakeQueued = true;
      markUsed('shake');
      event.preventDefault();
      return;
    }
    const digit = digitOf(event);
    const zone = digit === null ? null : zoneForKey(layout, digit);
    if (digit === null || !zone) return;
    event.preventDefault();
    if (event.repeat || keyZones.has(digit)) return;
    keyZones.set(digit, zone.id);
    press(zone);
  }

  function onKeyUp(event: KeyboardEvent): void {
    if (event.key === 'ArrowLeft' || event.code === 'KeyA') input.left = false;
    if (event.key === 'ArrowRight' || event.code === 'KeyD') input.right = false;
    lightSteer();
    const digit = digitOf(event);
    if (digit === null) return;
    const id = keyZones.get(digit);
    if (id === undefined) return;
    keyZones.delete(digit);
    release(id);
  }

  function onPointerMove(event: PointerEvent): void {
    const page = mount === document.body;
    const rect = page ? { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight } : mount.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    input.aim = { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height };
    if (!aimTimerSet && client && layout.gestures.includes('point')) {
      aimTimerSet = true;
      timers.push(window.setTimeout(() => markUsed('aim'), AIM_HINT_MS));
    }
  }

  function onHidden(): void {
    if (document.hidden) releaseEverything();
  }

  // --- the frame loop --------------------------------------------------------

  function tick(now: number): void {
    raf = window.requestAnimationFrame(tick);
    const dt = lastTick === null ? 0 : now - lastTick;
    lastTick = now;
    if (!client || client.closed) return;
    state = ghostStep(state, input, dt, tuning);
    if (state.steerDeg !== shownLean) {
      shownLean = state.steerDeg;
      phone.style.setProperty('--pl-lean', `${(shownLean * LEAN).toFixed(2)}deg`);
    }
    if (layout.gestures.length === 0 || now - lastSent < MIN_FRAME_GAP_MS) return;
    lastSent = now;
    if (needNeutral) {
      needNeutral = false;
      client.sendFrame(neutralGhostFrame(layout, tuning, state.seq, now));
    } else {
      client.sendFrame(ghostFrame(state, { ...input, shake: shakeQueued }, layout, tuning, now));
      shakeQueued = false;
    }
    state = ghostSent(state);
  }

  function buzz(pattern: number | number[]): void {
    const total = Array.isArray(pattern) ? pattern.reduce((sum, n) => sum + n, 0) : pattern;
    if (!(total > 0)) return;
    phone.dataset.plBuzz = '';
    timers.push(window.setTimeout(() => delete phone.dataset.plBuzz, Math.min(MAX_BUZZ_MS, Math.max(120, total))));
  }

  // --- start -----------------------------------------------------------------

  draw();
  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('keyup', onKeyUp, true);
  window.addEventListener('blur', releaseEverything);
  window.addEventListener('pointermove', onPointerMove);
  document.addEventListener('visibilitychange', onHidden);
  raf = window.requestAnimationFrame(tick);

  joinGhost(start.transport, start.room, {
    onLayout(next) {
      releaseEverything();
      layout = next;
      needNeutral = true;
      draw();
    },
    onDisplay: showValues,
    onVibrate: buzz,
  }).then(
    (joined) => {
      if (stopped) joined.close();
      else client = joined;
    },
    () => console.warn('[planchette] the ghost phone could not join'),
  );

  return {
    neutralFrame: () => neutralGhostFrame(layout, tuning, state.seq, performance.now()),
    stop() {
      if (stopped) return;
      stopped = true;
      window.cancelAnimationFrame(raf);
      for (const timer of timers) window.clearTimeout(timer);
      timers = [];
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('blur', releaseEverything);
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('visibilitychange', onHidden);
      client?.close();
      client = null;
      root.remove();
    },
  };
}
