// The pairing screen for two: one column per player, each with its own phone mount and its
// own keys, and one "Start the race" button that waits for both. DOM only; flow.ts decides.

import type { Seat } from '../../race';
import { canStart, waitingFor } from './flow';
import type { Controller, DuelFlow } from './flow';

export interface PairingHandlers {
  keys(seat: Seat): void;
  summon(seat: Seat): void;
  start(): void;
}

export interface Pairing {
  readonly el: HTMLElement;
  /** Where the kit draws each seat's pairing overlay. */
  readonly mounts: readonly [HTMLElement, HTMLElement];
  update(flow: DuelFlow): void;
  focusStart(): void;
}

const KEYS: Readonly<Record<Seat, readonly [readonly string[], string]>> = {
  0: [['W', 'A', 'S', 'D'], 'Space'],
  1: [['↑', '←', '↓', '→'], 'Enter'],
};
const KEY_NAMES: Readonly<Record<Seat, string>> = {
  0: 'W, A, S and D drive. Space boosts.',
  1: 'The arrow keys drive. Enter boosts.',
};

const STATUS: Readonly<Record<Controller, string>> = {
  none: 'No wheel yet.',
  asking: 'Scan this code with your phone.',
  keys: 'Ready on the keys.',
  phone: 'Ready on the phone.',
  failed: 'No phone yet. Use the keys.',
};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(className: string, text: string, onClick: () => void): HTMLButtonElement {
  const b = el('button', className, text);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

interface Column {
  card: HTMLElement;
  status: HTMLElement;
  mount: HTMLElement;
  keys: HTMLButtonElement;
  summon: HTMLButtonElement;
  skip: HTMLButtonElement;
}

function column(seat: Seat, handlers: PairingHandlers): Column {
  const card = el('section', 'duel__seat');
  card.dataset.seat = String(seat);
  const id = `duel-seat-${seat}`;
  card.setAttribute('aria-labelledby', id);
  const head = el('h2', 'duel__seat-name', `Player ${seat + 1}`);
  head.id = id;
  const status = el('p', 'duel__status', STATUS.none);
  status.setAttribute('role', 'status');

  const [drive, boost] = KEYS[seat];
  const strip = el('p', 'duel__keys');
  strip.setAttribute('aria-label', KEY_NAMES[seat]);
  const driveGroup = el('span', 'duel__key-group');
  for (const k of drive) driveGroup.append(el('kbd', '', k));
  driveGroup.append(document.createTextNode(' drive'));
  const boostGroup = el('span', 'duel__key-group');
  boostGroup.append(el('kbd', '', boost), document.createTextNode(' boost'));
  strip.append(driveGroup, boostGroup);

  const actions = el('div', 'ride__actions ride__actions--quiet');
  const keys = button('ride__btn ride__btn--quiet', 'Use the keys', () => handlers.keys(seat));
  const summon = button('ride__btn ride__btn--quiet', 'Summon your phone', () => handlers.summon(seat));
  actions.append(keys, summon);

  // The kit covers the column with its code and QR while it waits for a phone.
  // This button sits above that layer, so the keys stay one press away.
  const mount = el('div', 'duel__mount');
  const skip = button('ride__btn duel__skip', 'Use the keys instead', () => handlers.keys(seat));
  card.append(head, status, strip, actions, mount, skip);
  return { card, status, mount, keys, summon, skip };
}

export function makePairing(parent: HTMLElement, handlers: PairingHandlers, onePlayer: string): Pairing {
  const panel = el('section', 'duel__pairing');
  panel.setAttribute('aria-labelledby', 'duel-title');
  const top = el('header', 'duel__top');
  const title = el('h1', 'ride__head duel__title', 'Two players');
  title.id = 'duel-title';
  const lead = el('p', 'ride__lead duel__lead', 'Each of you picks a wheel: your phone or your keys.');
  top.append(title, lead);

  const cols = [column(0, handlers), column(1, handlers)] as const;
  const row = el('div', 'duel__seats');
  row.append(cols[0].card, cols[1].card);

  const foot = el('footer', 'duel__foot');
  const start = button('ride__btn ride__btn--main', 'Start the race', () => handlers.start());
  const startKey = el('kbd', '', 'Enter');
  start.append(startKey);
  const wait = el('p', 'duel__wait', '');
  wait.id = 'duel-wait';
  wait.setAttribute('aria-live', 'polite');
  start.setAttribute('aria-describedby', wait.id);
  const back = el('a', 'ride__btn ride__btn--link duel__back', 'One player');
  back.href = onePlayer;
  foot.append(start, wait, back);

  panel.append(top, row, foot);
  parent.append(panel);

  return {
    el: panel,
    mounts: [cols[0].mount, cols[1].mount],
    update(flow) {
      panel.hidden = flow.screen !== 'pairing';
      cols.forEach((col, seat) => {
        const c = flow.controllers[seat as Seat];
        col.status.textContent = STATUS[c];
        col.card.dataset.state = c;
        col.summon.hidden = c === 'phone' || c === 'asking';
        col.keys.hidden = c === 'keys' || c === 'phone' || c === 'asking';
        col.mount.hidden = c !== 'asking';
        col.skip.hidden = c !== 'asking';
      });
      const ready = canStart(flow);
      start.disabled = !ready;
      start.setAttribute('aria-disabled', String(!ready));
      wait.textContent = waitingFor(flow);
    },
    focusStart() {
      if (!start.disabled) start.focus();
    },
  };
}
