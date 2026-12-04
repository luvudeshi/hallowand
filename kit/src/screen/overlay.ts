// The pairing overlay: a planchette with the QR code in its window, the room code it
// points at, and the ghost phone button. DOM only; every decision is made in connect.ts.
// Look and copy: .kiro/steering/design.md. Spec: .kiro/specs/kit-screen/ (requirements 3, 4).

import '../../styles/kit.css';
import type { Pad } from '../types';
import { COPY, typedAddress } from './copy';
import type { PairingView, ScreenActions, ScreenUi } from './connect';
import { QR_QUIET, matrixFromBytes, qrPath, qrSpan, squareInCircle } from './qr';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** The lift in design.md. Must match --pl-lift in kit.css. */
const LIFT_MS = 400;
/** How long "It moves." stays before the lift. The ghost phone was asked for, so it is quicker. */
const HOLD_MS: Record<Pad['kind'], number> = { phone: 900, virtual: 350 };

// The planchette, in a 320 x 400 box. The window's centre is also the centre of the round
// top, so the body can turn about it while the QR code stays upright.
const BODY =
  'M160 394C134 394 121 373 101 339C71 288 14 242 14 160C14 77 78 14 160 14' +
  'C242 14 306 77 306 160C306 242 249 288 219 339C199 373 186 394 160 394Z';
const INLAY =
  'M160 374C143 374 133 357 116 328C87 279 32 236 32 160C32 88 88 32 160 32' +
  'C232 32 288 88 288 160C288 236 233 279 204 328C187 357 177 374 160 374Z';
const CENTRE = 160;
const WINDOW_R = 118;

let overlayCount = 0;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function svg(tag: string, attrs: Record<string, string | number>): SVGElement {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, String(value));
  return node;
}

/**
 * Make `mount` able to hold a layer that covers it. The page body gets a fixed layer;
 * any other element gets an absolute one and, if it is not positioned, becomes relative.
 */
export function layerClass(mount: HTMLElement): string {
  if (mount === document.body) return 'pl-layer pl-layer--page';
  if (getComputedStyle(mount).position === 'static') mount.classList.add('pl-mount');
  return 'pl-layer';
}

type QrModule = typeof import('qrcode');
type QrLoaded = QrModule & { default?: QrModule };

let qrLoading: Promise<QrLoaded> | null = null;

/** Fetch the QR drawing code once. Asked for as soon as an overlay is built. */
function loadQr(): Promise<QrLoaded> {
  if (!qrLoading) {
    qrLoading = import('qrcode');
    qrLoading.catch(() => {
      qrLoading = null; // try again with the next room
    });
  }
  return qrLoading;
}

async function qrFor(url: string): Promise<{ d: string; span: number } | null> {
  try {
    const mod = await loadQr();
    const create = mod.create ?? mod.default?.create;
    if (!create) return null;
    const code = create(url, { errorCorrectionLevel: 'M' });
    const matrix = matrixFromBytes(code.modules.size, code.modules.data);
    return { d: qrPath(matrix, QR_QUIET), span: qrSpan(matrix.size, QR_QUIET) };
  } catch {
    return null;
  }
}

export function createOverlay(mount: HTMLElement): ScreenUi {
  const id = ++overlayCount;
  let actions: ScreenActions = { onVirtual: () => {}, onRescan: () => {} };
  let timers: number[] = [];
  /** Rises with every pairing view, so a slow QR never lands on a newer room. */
  let drawing = 0;

  // --- build -----------------------------------------------------------------

  const root = el('div', `pl-overlay ${layerClass(mount)}`);
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', COPY.overlayLabel);
  root.dataset.plState = 'pairing';
  root.hidden = true;

  const pair = el('div', 'pl-pair');

  const art = svg('svg', { class: 'pl-planchette', viewBox: '0 0 320 400', role: 'img', 'aria-label': COPY.qrLabel });
  const defs = svg('defs', {});
  const glowId = `pl-glow-${id}`;
  const gradient = svg('radialGradient', { id: glowId });
  gradient.append(
    svg('stop', { class: 'pl-planchette__glow-stop', offset: '62%', 'stop-opacity': 0.5 }),
    svg('stop', { class: 'pl-planchette__glow-stop', offset: '100%', 'stop-opacity': 0 }),
  );
  defs.append(gradient);
  const body = svg('g', { class: 'pl-planchette__body' });
  body.append(
    svg('path', { class: 'pl-planchette__wood', d: BODY }),
    svg('path', { class: 'pl-planchette__inlay', d: INLAY }),
    svg('circle', { class: 'pl-planchette__peg', cx: CENTRE, cy: 352, r: 5 }),
    svg('circle', { class: 'pl-planchette__peg', cx: 78, cy: 268, r: 3 }),
    svg('circle', { class: 'pl-planchette__peg', cx: 242, cy: 268, r: 3 }),
  );
  const glow = svg('circle', { class: 'pl-planchette__glow', cx: CENTRE, cy: CENTRE, r: 190, fill: `url(#${glowId})` });
  const rim = svg('circle', { class: 'pl-planchette__rim', cx: CENTRE, cy: CENTRE, r: WINDOW_R + 7 });
  const glass = svg('circle', { class: 'pl-planchette__glass', cx: CENTRE, cy: CENTRE, r: WINDOW_R });
  const spirit = svg('circle', { class: 'pl-planchette__spirit', cx: CENTRE, cy: CENTRE, r: WINDOW_R });
  const side = Math.floor(squareInCircle(2 * WINDOW_R)) - 2;
  const qr = svg('svg', { class: 'pl-qr', x: CENTRE - side / 2, y: CENTRE - side / 2, width: side, height: side });
  const qrDark = svg('path', { class: 'pl-qr__dark', 'shape-rendering': 'crispEdges' });
  qr.append(qrDark);
  const says = svg('text', { class: 'pl-planchette__says', x: CENTRE, y: CENTRE + 12, 'text-anchor': 'middle' });
  says.textContent = COPY.connected;
  art.append(defs, glow, body, rim, glass, qr, spirit, says);

  const words = el('div', 'pl-pair__words');
  const say = el('h2', 'pl-pair__say', COPY.scan);
  const code = el('p', 'pl-pair__code');
  const hint = el('p', 'pl-pair__hint');
  const tabs = el('a', 'pl-pair__tabs', COPY.tabsLink);
  tabs.target = '_blank';
  tabs.rel = 'noopener';
  const buttons = el('div', 'pl-pair__actions');
  const rescan = el('button', 'pl-btn pl-btn--main', COPY.rescan);
  rescan.type = 'button';
  rescan.dataset.plAction = 'rescan';
  rescan.addEventListener('click', () => actions.onRescan());
  const borrow = el('button', 'pl-btn', COPY.ghostButton);
  borrow.type = 'button';
  borrow.dataset.plAction = 'virtual';
  borrow.addEventListener('click', () => actions.onVirtual());
  buttons.append(rescan, borrow);
  words.append(say, code, hint, tabs, buttons);

  pair.append(art, words);
  root.append(el('div', 'pl-overlay__grain'), pair);

  const toast = el('div', `pl-toast ${mount === document.body ? 'pl-toast--page' : ''}`.trim(), COPY.dropped);
  toast.setAttribute('role', 'status');
  toast.dataset.plToast = 'reconnecting';
  toast.hidden = true;

  mount.append(root, toast);
  // The words and the room code never wait for this. The QR code fills in when it is ready.
  void loadQr().catch(() => {});

  // --- states ----------------------------------------------------------------

  function clearTimers(): void {
    for (const timer of timers) window.clearTimeout(timer);
    timers = [];
  }

  function later(fn: () => void, ms: number): void {
    timers.push(window.setTimeout(fn, ms));
  }

  function show(state: 'pairing' | 'linked' | 'lost'): void {
    clearTimers();
    root.dataset.plState = state;
    delete root.dataset.plLeaving;
    root.inert = false;
    root.hidden = false;
  }

  function setRoom(view: PairingView): void {
    code.replaceChildren(...[...view.room].map((letter) => el('span', 'pl-pair__letter', letter)));
    code.setAttribute('aria-label', `${COPY.roomLabel} ${[...view.room].join(' ')}`);
    code.dataset.plRoom = view.room;
    const address = el('span', 'pl-pair__address', typedAddress(view.url.split('/kit/pad/')[0] ?? ''));
    hint.replaceChildren(`${COPY.noCameraBefore} `, address, ` ${COPY.noCameraAfter}`);
    tabs.hidden = view.tabsUrl === null;
    if (view.tabsUrl !== null) tabs.href = view.tabsUrl;
    art.dataset.plPairUrl = view.url;
  }

  return {
    bind(next) {
      actions = next;
    },

    pairing(view) {
      show('pairing');
      toast.hidden = true;
      say.textContent = COPY.scan;
      borrow.hidden = !view.virtual;
      setRoom(view);
      qrDark.setAttribute('d', '');
      const mine = ++drawing;
      void qrFor(view.url).then((drawn) => {
        if (mine !== drawing) return;
        if (!drawn) {
          console.warn('[planchette] could not draw the QR code; type the room code on the phone');
          return;
        }
        qr.setAttribute('viewBox', `0 0 ${drawn.span} ${drawn.span}`);
        qrDark.setAttribute('d', drawn.d);
      });
    },

    connected(kind) {
      toast.hidden = true;
      if (root.hidden) return;
      show('linked');
      root.inert = true;
      later(() => {
        root.dataset.plLeaving = '';
        later(() => {
          root.hidden = true;
        }, LIFT_MS);
      }, HOLD_MS[kind]);
    },

    reconnecting() {
      toast.hidden = false;
    },

    gaveUp(view) {
      drawing++;
      show('lost');
      toast.hidden = true;
      say.textContent = COPY.gaveUp;
      borrow.hidden = !view.virtual;
      rescan.focus({ preventScroll: true });
    },

    remove() {
      drawing++;
      clearTimers();
      root.remove();
      toast.remove();
    },
  };
}
