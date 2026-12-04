// "What your page gets": meters fed only by pad.on(...), the last few events, and two
// senders that talk back through pad.display() and pad.vibrate(). DOM only.
// Spec: .kiro/specs/kit-workshop/ (requirement 5).

import type { DisplayPatch, Pad, PadEvents, PadLayout } from '../types';
import { COPY } from './copy';
import { EMPTY_LOG, logEvent, logForLayout, num, type EventLog, type LoggedEvent } from './log';

export interface Meters {
  readonly element: HTMLElement;
  setLayout(layout: PadLayout): void;
  /** Listen to a pad. Returns a function that stops listening. */
  listen(pad: Pad): () => void;
}

export interface Senders {
  display(patch: DisplayPatch): void;
  vibrate(pattern: number[]): void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const clamp = (v: number, lo: number, hi: number): number => (Number.isFinite(v) ? (v < lo ? lo : v > hi ? hi : v) : 0);

/** A bar that fills from the middle: -1..1. */
function bar(name: string): { element: HTMLElement; set(value: number): void } {
  const row = el('div', 'ws-bar');
  const label = el('span', 'ws-meter__name', name);
  const track = el('span', 'ws-bar__track');
  const left = el('span', 'ws-bar__fill ws-bar__fill--left');
  const right = el('span', 'ws-bar__fill ws-bar__fill--right');
  track.append(left, right, el('span', 'ws-bar__mid'));
  const value = el('span', 'ws-meter__value', '0.00');
  row.append(label, track, value);
  return {
    element: row,
    set(v) {
      const x = clamp(v, -1, 1);
      left.style.transform = `scaleX(${Math.max(0, -x)})`;
      right.style.transform = `scaleX(${Math.max(0, x)})`;
      value.textContent = num(x);
    },
  };
}

export function createMeters(send: Senders): Meters {
  let layout: PadLayout | null = null;
  let log: EventLog = EMPTY_LOG;
  const lit = new Map<string, number>();

  const element = el('div', 'ws-gets');

  // Tilt
  const tiltBox = el('section', 'ws-meter ws-meter--tilt');
  tiltBox.setAttribute('aria-label', 'tilt');
  const steer = bar(COPY.steer);
  const pitch = bar(COPY.pitch);
  tiltBox.append(el('h3', 'ws-meter__event', "on('tilt')"), steer.element, pitch.element);

  // Point
  const pointBox = el('section', 'ws-meter ws-meter--point');
  pointBox.setAttribute('aria-label', 'point');
  const screen = el('div', 'ws-screen');
  // The layer is the size of the screen, so a translate in % of itself is a place on the screen.
  const lane = el('span', 'ws-screen__lane');
  const dot = el('span', 'ws-screen__dot');
  lane.append(dot);
  screen.append(lane);
  const pointValue = el('span', 'ws-meter__value', 'x 0.50  y 0.50');
  const pointHead = el('div', 'ws-meter__row');
  pointHead.append(el('h3', 'ws-meter__event', "on('point')"), pointValue);
  pointBox.append(pointHead, screen);

  // Shake
  const shakeBox = el('section', 'ws-meter ws-meter--shake');
  shakeBox.setAttribute('aria-label', 'shake');
  const pulse = el('span', 'ws-pulse');
  const shakeValue = el('span', 'ws-meter__value', '0.00');
  const shakeRow = el('div', 'ws-meter__row');
  shakeRow.append(el('h3', 'ws-meter__event', "on('shake')"), pulse, shakeValue);
  shakeBox.append(shakeRow);

  // Buttons
  const zoneBox = el('section', 'ws-meter ws-meter--zones');
  const lamps = el('div', 'ws-lamps');
  zoneBox.append(el('h3', 'ws-meter__event', "on('zone')"), lamps);

  // Last events
  const logBox = el('section', 'ws-meter ws-meter--log');
  const list = el('ol', 'ws-log');
  list.setAttribute('aria-live', 'off');
  const empty = el('p', 'ws-note', COPY.noEvents);
  logBox.append(el('h3', 'ws-meter__title', COPY.events), list, empty);

  // Talk back
  const backBox = el('section', 'ws-meter ws-meter--back');
  const form = el('form', 'ws-back');
  const pickId = 'ws-back-pick';
  const valueId = 'ws-back-value';
  const pick = el('select', 'ws-select');
  pick.id = pickId;
  pick.setAttribute('aria-label', COPY.readoutPick);
  const value = el('input', 'ws-input ws-input--value');
  value.id = valueId;
  value.type = 'text';
  value.autocomplete = 'off';
  value.setAttribute('aria-label', COPY.readoutValue);
  value.value = '1st';
  const set = el('button', 'ws-btn', COPY.setReadout);
  set.type = 'submit';
  form.append(pick, value, set);
  const noReadout = el('p', 'ws-note', COPY.noReadoutToSet);
  const buzz = el('button', 'ws-btn ws-btn--quiet', COPY.vibrate);
  buzz.type = 'button';
  const buzzRow = el('div', 'ws-meter__row');
  buzzRow.append(buzz, el('span', 'ws-note ws-note--inline', COPY.vibrateNote));
  backBox.append(el('h3', 'ws-meter__title', COPY.sendTitle), form, noReadout, buzzRow);

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const spec = layout?.display?.find((d) => d.id === pick.value);
    if (!spec) return;
    const raw = value.value;
    const asNumber = Number(raw);
    const v = (spec.kind === 'meter' || spec.kind === 'number') && raw.trim() !== '' && Number.isFinite(asNumber) ? asNumber : raw;
    send.display({ [spec.id]: v });
  });
  buzz.addEventListener('click', () => send.vibrate([40, 30, 40]));

  element.append(tiltBox, pointBox, shakeBox, zoneBox, logBox, backBox);

  // --- events ----------------------------------------------------------------

  function drawLog(): void {
    list.replaceChildren(...log.lines.map((line) => el('li', 'ws-log__line', line.text)));
    empty.hidden = log.lines.length > 0;
  }

  function note(e: LoggedEvent): void {
    const before = log;
    log = logEvent(log, e, performance.now());
    if (log !== before) drawLog();
  }

  function lamp(id: string): HTMLElement | null {
    return lamps.querySelector<HTMLElement>(`[data-zone="${CSS.escape(id)}"]`);
  }

  function onZone(z: PadEvents['zone']): void {
    note({ event: 'zone', payload: z });
    const node = lamp(z.id);
    if (!node) return;
    if (z.phase === 'down') node.dataset.lit = '';
    else if (z.phase === 'up') delete node.dataset.lit;
    else {
      node.dataset.lit = '';
      window.clearTimeout(lit.get(z.id));
      lit.set(
        z.id,
        window.setTimeout(() => delete node.dataset.lit, 260),
      );
    }
  }

  let pulseTimer = 0;
  function onShake(s: PadEvents['shake']): void {
    note({ event: 'shake', payload: s });
    shakeValue.textContent = num(s.strength);
    pulse.style.setProperty('--strength', String(clamp(s.strength, 0, 1)));
    pulse.dataset.on = '';
    // Restart the pulse even when shakes come close together.
    pulse.classList.remove('ws-pulse--go');
    void pulse.offsetWidth;
    pulse.classList.add('ws-pulse--go');
    window.clearTimeout(pulseTimer);
    pulseTimer = window.setTimeout(() => delete pulse.dataset.on, 700);
  }

  drawLog();

  return {
    element,
    setLayout(next) {
      layout = next;
      const before = log;
      log = logForLayout(log, next);
      if (log !== before) drawLog();
      tiltBox.hidden = !next.gestures.includes('tilt');
      pointBox.hidden = !next.gestures.includes('point');
      shakeBox.hidden = !next.gestures.includes('shake');
      zoneBox.hidden = next.zones.length === 0;
      lamps.replaceChildren(
        ...next.zones.map((zone) => {
          const node = el('span', 'ws-lamp');
          node.dataset.zone = zone.id;
          node.append(el('span', 'ws-lamp__light'), el('span', 'ws-lamp__name', zone.id));
          return node;
        }),
      );
      const readouts = next.display ?? [];
      const was = pick.value;
      pick.replaceChildren(
        ...readouts.map((spec) => {
          const o = document.createElement('option');
          o.value = spec.id;
          o.textContent = spec.id;
          return o;
        }),
      );
      if (readouts.some((d) => d.id === was)) pick.value = was;
      form.hidden = readouts.length === 0;
      noReadout.hidden = readouts.length > 0;
    },
    listen(pad) {
      const offs = [
        pad.on('tilt', (t) => {
          steer.set(t.steer);
          pitch.set(t.pitch);
          note({ event: 'tilt', payload: t });
        }),
        pad.on('point', (p) => {
          const x = clamp(p.x, 0, 1);
          const y = clamp(p.y, 0, 1);
          lane.style.transform = `translate(${(x * 100).toFixed(2)}%, ${(y * 100).toFixed(2)}%)`;
          dot.dataset.off = p.onScreen ? 'false' : 'true';
          pointValue.textContent = `x ${num(x)}  y ${num(y)}`;
          note({ event: 'point', payload: p });
        }),
        pad.on('shake', onShake),
        pad.on('zone', onZone),
        pad.on('status', (s) => note({ event: 'status', payload: s })),
      ];
      return () => offs.forEach((off) => off());
    },
  };
}
