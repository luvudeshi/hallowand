// The pairing overlay: a planchette with the QR code in its window, the room code it
// points at, three short steps and the ghost phone button. DOM only; every decision is
// made in connect.ts. Look and copy: .kiro/steering/design.md.
// Spec: .kiro/specs/kit-screen/ (requirements 3, 4 and 11).

import '../../styles/kit.css';
import type { Pad } from '../types';
import { COPY, typedAddress } from './copy';
import type { PairingView, ScreenActions, ScreenUi } from './connect';
import { QR_QUIET, matrixFromBytes, qrPath, qrSpan, squareInCircle } from './qr';
import { motionStep, stepMark, stepStates, type OverlayState } from './steps';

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
 * The planchette as a small mark: the same outline, with a ring round its window. Where
 * motion is allowed an arc of the ring turns. It is the kit's sign for "working on it".
 */
export function planchetteMark(className: string): SVGElement {
  const mark = svg('svg', { class: `pl-mark ${className}`.trim(), viewBox: '0 0 32 40', 'aria-hidden': 'true' });
  const body = svg('path', { class: 'pl-mark__body', d: BODY, transform: 'scale(0.1)' });
  const track = svg('circle', { class: 'pl-mark__track', cx: 16, cy: 16, r: 8 });
  const arc = svg('circle', { class: 'pl-mark__arc', cx: 16, cy: 16, r: 8, pathLength: 100 });
  mark.append(body, track, arc);
  return mark;
}

/** The mark again, drawn small inside the big window: for the loader and the dark window. */
function windowMark(className: string): SVGElement {
  const group = svg('g', { class: className, transform: `translate(${CENTRE} 132) rotate(-22) scale(0.2) translate(-160 -160)` });
  group.append(svg('path', { class: 'pl-glyph__body', d: BODY }), svg('circle', { class: 'pl-glyph__window', cx: 160, cy: 160, r: 62 }));
  return group;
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
  root.dataset.plQr = 'loading';
  root.hidden = true;

  // Depth: three slow wisps of fog behind everything, then the grain.
  const fog = el('div', 'pl-overlay__fog');
  fog.setAttribute('aria-hidden', 'true');
  fog.append(el('span', 'pl-overlay__wisp'), el('span', 'pl-overlay__wisp'), el('span', 'pl-overlay__wisp'));

  const pair = el('div', 'pl-pair');

  const art = svg('svg', { class: 'pl-planchette', viewBox: '0 0 320 400', role: 'img', 'aria-label': COPY.qrLabel });
  const defs = svg('defs', {});
  const glowId = `pl-glow-${id}`;
  const gradient = svg('radialGradient', { id: glowId });
  gradient.append(
    svg('stop', { class: 'pl-planchette__glow-stop', offset: '62%', 'stop-opacity': 0.5 }),
    svg('stop', { class: 'pl-planchette__glow-stop', offset: '100%', 'stop-opacity': 0 }),
  );
  const haloId = `pl-halo-${id}`;
  const haloGradient = svg('radialGradient', { id: haloId });
  haloGradient.append(
    svg('stop', { class: 'pl-planchette__halo-stop', offset: '30%', 'stop-opacity': 0.3 }),
    svg('stop', { class: 'pl-planchette__halo-stop', offset: '100%', 'stop-opacity': 0 }),
  );
  const woodId = `pl-wood-${id}`;
  const woodGradient = svg('linearGradient', { id: woodId, x1: 0.15, y1: 0, x2: 0.85, y2: 1 });
  woodGradient.append(
    svg('stop', { class: 'pl-planchette__wood-a', offset: '0%' }),
    svg('stop', { class: 'pl-planchette__wood-b', offset: '100%' }),
  );
  defs.append(gradient, haloGradient, woodGradient);

  // The warm light the planchette lies in, and the shadow it throws on the table.
  const halo = svg('circle', { class: 'pl-planchette__halo', cx: CENTRE, cy: 180, r: 280, fill: `url(#${haloId})` });
  const body = svg('g', { class: 'pl-planchette__body' });
  body.append(
    svg('path', { class: 'pl-planchette__shadow', d: BODY, transform: 'translate(10 16)' }),
    svg('path', { class: 'pl-planchette__wood', d: BODY, fill: `url(#${woodId})` }),
    svg('path', { class: 'pl-planchette__inlay', d: INLAY }),
    svg('circle', { class: 'pl-planchette__peg', cx: CENTRE, cy: 352, r: 5 }),
    svg('circle', { class: 'pl-planchette__peg', cx: 78, cy: 268, r: 3 }),
    svg('circle', { class: 'pl-planchette__peg', cx: 242, cy: 268, r: 3 }),
  );
  const glow = svg('circle', { class: 'pl-planchette__glow', cx: CENTRE, cy: CENTRE, r: 190, fill: `url(#${glowId})` });
  // One ring leaves the window when the phone joins.
  const ripple = svg('circle', { class: 'pl-planchette__ripple', cx: CENTRE, cy: CENTRE, r: WINDOW_R + 7 });
  const rim = svg('circle', { class: 'pl-planchette__rim', cx: CENTRE, cy: CENTRE, r: WINDOW_R + 7 });
  const glass = svg('circle', { class: 'pl-planchette__glass', cx: CENTRE, cy: CENTRE, r: WINDOW_R });

  // The loader: the mark in the window, an arc that runs round the rim, one line.
  const loader = svg('g', { class: 'pl-loader' });
  const loaderSays = svg('text', { class: 'pl-loader__says', x: CENTRE, y: CENTRE + 62, 'text-anchor': 'middle' });
  loaderSays.textContent = COPY.loading;
  loader.append(
    windowMark('pl-loader__mark'),
    svg('circle', { class: 'pl-loader__arc', cx: CENTRE, cy: CENTRE, r: WINDOW_R + 7, pathLength: 100 }),
    loaderSays,
  );

  const side = Math.floor(squareInCircle(2 * WINDOW_R)) - 2;
  const qr = svg('svg', { class: 'pl-qr', x: CENTRE - side / 2, y: CENTRE - side / 2, width: side, height: side });
  const qrDark = svg('path', { class: 'pl-qr__dark', 'shape-rendering': 'crispEdges' });
  qr.append(qrDark);

  // Shown when the QR code could not be drawn.
  const fail = svg('text', { class: 'pl-planchette__fail', x: CENTRE, y: CENTRE - 6, 'text-anchor': 'middle' });
  COPY.qrFailed.forEach((line, index) => {
    const span = svg('tspan', { x: CENTRE, dy: index === 0 ? 0 : 28 });
    span.textContent = line;
    fail.append(span);
  });

  // The dark window of the gave-up state keeps the mark, faint.
  const rest = windowMark('pl-planchette__rest');

  const spirit = svg('circle', { class: 'pl-planchette__spirit', cx: CENTRE, cy: CENTRE, r: WINDOW_R });
  const says = svg('text', { class: 'pl-planchette__says', x: CENTRE, y: CENTRE + 13, 'text-anchor': 'middle' });
  says.textContent = COPY.connected;
  art.append(defs, halo, glow, body, ripple, rim, glass, loader, qr, fail, rest, spirit, says);

  const words = el('div', 'pl-pair__words');
  const say = el('h2', 'pl-pair__say', COPY.scan);

  // Scan, tilt, done.
  const steps = el('ol', 'pl-steps');
  steps.setAttribute('aria-label', COPY.stepsLabel);
  const stepNodes = COPY.steps.map((step) => {
    const item = el('li', 'pl-step');
    const mark = el('span', 'pl-step__mark');
    mark.setAttribute('aria-hidden', 'true');
    item.append(mark, el('span', 'pl-step__name', step.name), el('span', 'pl-step__does', step.does));
    steps.append(item);
    return { item, mark, name: item.children[1], does: item.children[2] };
  });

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
  // Read out by a screen reader when the phone joins. Not drawn.
  const heard = el('span', 'pl-sr');
  heard.setAttribute('role', 'status');
  words.append(say, steps, code, hint, tabs, buttons, heard);

  pair.append(art, words);
  root.append(fog, el('div', 'pl-overlay__grain'), pair);

  // The reconnecting notice: a solid plaque with the mark, the line and what to do.
  const toast = el('div', `pl-toast ${mount === document.body ? 'pl-toast--page' : ''}`.trim());
  toast.setAttribute('role', 'status');
  toast.dataset.plToast = 'reconnecting';
  toast.append(planchetteMark('pl-toast__mark'), el('span', 'pl-toast__say', COPY.dropped), el('span', 'pl-toast__next', COPY.droppedNext));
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

  function show(state: OverlayState): void {
    clearTimers();
    root.dataset.plState = state;
    delete root.dataset.plLeaving;
    root.inert = false;
    root.hidden = false;
    stepStates(state).forEach((stepState, index) => {
      const node = stepNodes[index];
      if (!node) return;
      node.item.dataset.plStep = stepState;
      node.mark.textContent = stepMark(stepState, index);
      if (stepState === 'now') node.item.setAttribute('aria-current', 'step');
      else node.item.removeAttribute('aria-current');
    });
    heard.textContent = state === 'linked' ? COPY.connected : '';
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
      const motion = motionStep(view.motions);
      const second = stepNodes[1];
      if (second?.name && second.does) {
        second.name.textContent = motion.name;
        second.does.textContent = motion.does;
      }
      setRoom(view);
      qrDark.setAttribute('d', '');
      root.dataset.plQr = 'loading';
      const mine = ++drawing;
      void qrFor(view.url).then((drawn) => {
        if (mine !== drawing) return;
        if (!drawn) {
          root.dataset.plQr = 'failed';
          console.warn('[planchette] could not draw the QR code; type the room code on the phone');
          return;
        }
        qr.setAttribute('viewBox', `0 0 ${drawn.span} ${drawn.span}`);
        qrDark.setAttribute('d', drawn.d);
        root.dataset.plQr = 'ready';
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
