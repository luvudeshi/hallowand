// The Workshop page: holds the design, draws the three columns, and runs two pads. Both
// pads come from the kit's public connect(): the preview phone's over a channel the page
// hands to the frame, the real phone's over the kit's own transport. So the code on
// screen is the code this page runs.
// Spec: .kiro/specs/kit-workshop/ (requirements 1 to 7).

import '@fontsource-variable/fraunces/index.css';
import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/500.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import '../../styles/workshop.css';

import { connect, type DisplayPatch, type Pad, type PadLayout, type PadStatus, type Transport } from '../index';
import { loopbackPair } from '../transport/loopback';
import { offerPageApi, type FrameApi } from './bridge';
import { codeForm, previewDisplay, type CodeForm } from './codegen';
import { COPY, pressHint } from './copy';
import { kitModuleUrl, starterName, writeStarter } from './starter';
import { createDesignForm, segmented } from './form';
import { createHand } from './hand';
import { SETTLED, holdChanged, settleStep, startSettle, type Settle } from './hold';
import { createMeters } from './meters';
import { presetDesign, reduceDesign, startPreset, toLayout, type Design, type DesignAction } from './model';
import { stageFit } from './stage';

/** The phone's screen in CSS px, before it is scaled to fit its column. */
const SCREEN = { portrait: { w: 360, h: 720 }, landscape: { w: 720, h: 340 } } as const;
/** The bezel round the screen, in the same px. Must match --ws-bezel in workshop.css. */
const BEZEL = 12;
/** How far the drawn phone turns at full lock, in degrees. */
const TURN_DEG = 14;
/** Wait this long after the last key in the app name before the preview phone rejoins with it. */
const RENAME_MS = 700;
/** "It moves." shows for 900 ms and the overlay lifts in 400 ms: then the box can go. */
const REAL_LIFT_MS = 1400;
/** The one-column layout. Must match the media query in workshop.css. */
const NARROW = '(max-width: 1080px), (max-height: 600px)';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function link(href: string, text: string): HTMLAnchorElement {
  const a = el('a', 'ws-nav__link', text);
  a.href = href;
  return a;
}

/** The planchette mark, drawn in code. */
function mark(): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 32 40');
  svg.setAttribute('class', 'ws-mark');
  svg.setAttribute('aria-hidden', 'true');
  const body = document.createElementNS(ns, 'path');
  body.setAttribute(
    'd',
    'M16 39.4C13.4 39.4 12.1 37.3 10.1 33.9C7.1 28.8 1.4 24.2 1.4 16C1.4 7.7 7.8 1.4 16 1.4C24.2 1.4 30.6 7.7 30.6 16C30.6 24.2 24.9 28.8 21.9 33.9C19.9 37.3 18.6 39.4 16 39.4Z',
  );
  body.setAttribute('class', 'ws-mark__body');
  const hole = document.createElementNS(ns, 'circle');
  hole.setAttribute('cx', '16');
  hole.setAttribute('cy', '16');
  hole.setAttribute('r', '7');
  hole.setAttribute('class', 'ws-mark__hole');
  svg.append(body, hole);
  return svg;
}

/** Colour the code a little: comments, strings and a few words. Text only, no HTML parsing. */
function paint(code: string, into: HTMLElement): void {
  const words = new Set(['import', 'from', 'const', 'await', 'if', 'return']);
  const token = /(\/\/[^\n]*)|('(?:[^'\\\n]|\\.)*')|([A-Za-z_$][\w$]*)|(\s+|[^\sA-Za-z_$'/]+|\/)/g;
  const out: Node[] = [];
  for (const m of code.matchAll(token)) {
    const [text, comment, string, word] = m;
    if (comment) out.push(el('span', 'tok-comment', comment));
    else if (string) out.push(el('span', 'tok-string', string));
    else if (word && words.has(word)) out.push(el('span', 'tok-word', word));
    else if (word === 'pad' || word === 'connect') out.push(el('span', 'tok-kit', word));
    else out.push(document.createTextNode(text));
  }
  into.replaceChildren(...out);
}

/** A small slide picture in the page's colours, for picture read-outs on the preview phone. */
function samplePicture(): string {
  const css = getComputedStyle(document.documentElement);
  const token = (name: string): string => css.getPropertyValue(name).trim();
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 90"><rect width="160" height="90" fill="${token('--ink-3')}"/>` +
    `<rect x="14" y="16" width="70" height="8" rx="4" fill="${token('--bone')}"/>` +
    `<rect x="14" y="34" width="110" height="5" rx="2.5" fill="${token('--bone-dim')}"/>` +
    `<rect x="14" y="46" width="92" height="5" rx="2.5" fill="${token('--bone-dim')}"/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

const typing = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName));

export function startPage(root: HTMLElement): void {
  const start = startPreset(window.location.search);
  let design: Design = presetDesign(start);
  let layout: PadLayout = toLayout(design);
  // The kit's address on this site: the starter page and the Any page code both use it.
  const kitUrl = kitModuleUrl(window.location.origin, import.meta.env.DEV);
  let codeFor: CodeForm = 'any';
  let code = codeForm(codeFor, design, kitUrl).code;

  // --- frame bridge ----------------------------------------------------------

  let frameApi: FrameApi | null = null;
  let frameWaiters: Array<(api: FrameApi) => void> = [];
  const whenFrame = (fn: (api: FrameApi) => void): void => {
    if (frameApi) fn(frameApi);
    else frameWaiters.push(fn);
  };

  // --- skeleton --------------------------------------------------------------

  const page = el('div', 'ws');
  page.dataset.tab = 'live';

  const top = el('header', 'ws-top');
  const brand = el('div', 'ws-brand');
  const titles = el('div', 'ws-titles');
  titles.append(el('h1', 'ws-title', COPY.heading), el('p', 'ws-lede', COPY.lede));
  brand.append(mark(), titles);
  const nav = el('nav', 'ws-nav');
  nav.setAttribute('aria-label', 'Hallowand');
  nav.append(link('/', COPY.home), link('/apps/last-ride/', COPY.lastRide), link('/apps/clicker/', COPY.clicker));
  top.append(brand, nav);

  const bench = el('main', 'ws-bench');

  // Design
  const designCol = el('section', 'ws-col ws-col--design');
  designCol.setAttribute('aria-labelledby', 'ws-design-title');
  const designTitle = el('h2', 'ws-col__title', COPY.designTitle);
  designTitle.id = 'ws-design-title';
  const form = createDesignForm((action) => apply(action), start);
  designCol.append(designTitle, form.element);

  // Phone
  const phoneCol = el('section', 'ws-col ws-col--phone');
  phoneCol.setAttribute('aria-labelledby', 'ws-phone-title');
  const phoneHead = el('div', 'ws-col__head');
  const phoneTitle = el('h2', 'ws-col__title', COPY.phoneTitle);
  phoneTitle.id = 'ws-phone-title';
  const realButton = el('button', 'ws-btn ws-btn--real', COPY.realPhone);
  realButton.type = 'button';
  phoneHead.append(phoneTitle, realButton);

  const stage = el('div', 'ws-stage');
  const phone = el('div', 'ws-phone');
  const body = el('div', 'ws-phone__body');
  const frame = el('iframe', 'ws-phone__screen');
  frame.title = COPY.phoneLabel;
  frame.src = '/kit/workshop/?frame=phone';
  body.append(frame);
  phone.append(body);
  stage.append(phone);

  const press = el('p', 'ws-hint');
  const realLine = el('p', 'ws-real-line');
  realLine.setAttribute('role', 'status');
  realLine.hidden = true;
  const realText = el('span', 'ws-real-line__text');
  const letGo = el('button', 'ws-btn ws-btn--quiet', COPY.realLetGo);
  letGo.type = 'button';
  realLine.append(realText, letGo);

  const hand = createHand(
    (motion) => frameApi?.frame(motion),
    (steer) => {
      turn = steer;
      placePhone();
    },
  );
  phoneCol.append(phoneHead, stage, realLine, press, hand.element);

  // What your page gets / Your code
  const getsCol = el('section', 'ws-col ws-col--gets');
  const tabs = el('div', 'ws-tabs');
  tabs.setAttribute('role', 'tablist');
  const liveTab = el('button', 'ws-tab', COPY.getsTitle);
  const codeTab = el('button', 'ws-tab', COPY.codeTitle);
  const livePanel = el('div', 'ws-panel ws-panel--live');
  const codePanel = el('div', 'ws-panel ws-panel--code');
  [
    [liveTab, livePanel, 'live'],
    [codeTab, codePanel, 'code'],
  ].forEach(([tab, panel, name]) => {
    const t = tab as HTMLButtonElement;
    const p = panel as HTMLElement;
    t.type = 'button';
    t.id = `ws-tab-${String(name)}`;
    t.setAttribute('role', 'tab');
    t.setAttribute('aria-controls', `ws-panel-${String(name)}`);
    p.id = `ws-panel-${String(name)}`;
    p.setAttribute('role', 'tabpanel');
    p.setAttribute('aria-labelledby', t.id);
    t.addEventListener('click', () => showTab(name as 'live' | 'code'));
    tabs.append(t);
  });
  tabs.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const next = page.dataset.tab === 'live' ? 'code' : 'live';
    showTab(next);
    (next === 'live' ? liveTab : codeTab).focus();
  });

  /** Read-out values sent with "Talk back". They win over the examples from the code. */
  let told: DisplayPatch = {};
  let picture = '';
  /** What each read-out shows: the example from the code, or what was sent by hand. */
  const shownValues = (): DisplayPatch => {
    const out: DisplayPatch = previewDisplay(design, (picture ||= samplePicture()));
    for (const id of Object.keys(out)) {
      const mine = told[id];
      if (mine !== undefined) out[id] = mine;
    }
    return out;
  };

  const meters = createMeters({
    display: (patch: DisplayPatch) => {
      told = { ...told, ...patch };
      previewPad?.display(patch);
      realPad?.display(patch);
    },
    vibrate: (pattern) => {
      previewPad?.vibrate(pattern);
      realPad?.vibrate(pattern);
    },
  });
  livePanel.append(meters.element);

  const codeBar = el('div', 'ws-code__bar');
  const codeName = el('span', 'ws-code__name');
  const codeChoice = segmented(COPY.codeFormName, ['any', 'repo'] as const, COPY.codeForms, (value) => {
    codeFor = value;
    showCode();
  });
  codeChoice.element.classList.add('ws-seg--code');
  const copyButton = el('button', 'ws-btn ws-btn--copy', COPY.copy);
  copyButton.type = 'button';
  const codeLeft = el('div', 'ws-code__left');
  codeLeft.append(codeChoice.element, codeName);
  codeBar.append(codeLeft, copyButton);
  const pre = el('pre', 'ws-code');
  pre.tabIndex = 0;
  pre.setAttribute('aria-label', COPY.codeTitle);
  const codeText = el('code', 'ws-code__text');
  pre.append(codeText);
  const where = el('section', 'ws-where');
  const whereList = el('ol', 'ws-where__list');
  where.append(el('h3', 'ws-where__title', COPY.whereTitle), whereList);
  const starter = el('section', 'ws-where ws-starter');
  const downloadButton = el('button', 'ws-btn ws-btn--download', COPY.download);
  downloadButton.type = 'button';
  starter.append(el('h3', 'ws-where__title', COPY.starterTitle), el('p', 'ws-where__line', COPY.starter), downloadButton);
  codePanel.append(codeBar, pre, where, starter);

  getsCol.append(tabs, livePanel, codePanel);

  // The real phone's pairing overlay is drawn in here, over the phone and the meters.
  const realBox = el('div', 'ws-real');
  realBox.hidden = true;
  const realMount = el('div', 'ws-real__mount');
  const realCancel = el('button', 'ws-btn ws-real__cancel', COPY.realCancel);
  realCancel.type = 'button';
  realBox.append(realMount, realCancel);

  bench.append(designCol, phoneCol, getsCol, realBox);

  // The preview pad's own overlay is never seen: the preview phone joins at once.
  const quietMount = el('div', 'ws-quiet');
  quietMount.setAttribute('aria-hidden', 'true');

  page.append(top, bench, quietMount);
  root.replaceChildren(page);

  // --- the drawn phone -------------------------------------------------------

  let turn = 0;
  let fit = 1;

  function placePhone(): void {
    const tilt = layout.gestures.includes('tilt') ? turn * TURN_DEG : 0;
    phone.style.transform = `translate(-50%, -50%) scale(${fit.toFixed(4)}) rotate(${tilt.toFixed(2)}deg)`;
  }

  function sizePhone(): void {
    const screen = SCREEN[layout.orientation];
    const w = screen.w + BEZEL * 2;
    const h = screen.h + BEZEL * 2;
    phone.style.width = `${w}px`;
    phone.style.height = `${h}px`;
    frame.style.width = `${screen.w}px`;
    frame.style.height = `${screen.h}px`;
    phone.dataset.orientation = layout.orientation;
    const box = stage.getBoundingClientRect();
    const sized = stageFit(box, w, h, layout.gestures.includes('tilt') ? TURN_DEG : 0, window.matchMedia(NARROW).matches);
    fit = sized.fit;
    stage.style.height = sized.height === null ? '' : `${sized.height}px`;
    placePhone();
  }
  new ResizeObserver(sizePhone).observe(stage);

  // --- the preview pad -------------------------------------------------------

  let previewPad: Pad | null = null;
  let previewOff: (() => void) | null = null;
  let previewApp = '';
  let previewRun = 0;
  let renameTimer = 0;
  /** The wait after the ghost hand changes its hold. When it ends, the preview re-centres. */
  let settle: Settle = SETTLED;

  /** The Workshop's transport for the preview: hosting hands the other end to the frame. */
  function previewTransport(): Transport {
    return {
      host(room) {
        const [screenEnd, phoneEnd] = loopbackPair();
        whenFrame((api) => api.attach(phoneEnd, room));
        return Promise.resolve(screenEnd);
      },
      join() {
        return Promise.reject(new Error('[planchette] the workshop preview only hosts'));
      },
    };
  }

  function startPreview(): void {
    const run = ++previewRun;
    previewOff?.();
    previewOff = null;
    previewPad?.close();
    previewPad = null;
    previewApp = design.app;
    connect({ app: design.app, layout, mount: quietMount, virtual: false, transport: previewTransport() }).then(
      (pad) => {
        if (run !== previewRun) {
          pad.close();
          return;
        }
        previewPad = pad;
        const offMeters = meters.listen(pad);
        // After the hand changes its hold, take the neutral pose again from the new hold.
        const offRaw = pad.on('raw', () => {
          const [next, recenter] = settleStep(settle);
          settle = next;
          if (recenter) pad.recenter();
        });
        previewOff = () => {
          offMeters();
          offRaw();
        };
        // The design may have moved on while the phone woke.
        pad.layout(layout);
        pad.display(shownValues());
        showHint();
      },
      () => {
        if (run !== previewRun) return;
        press.textContent = COPY.wakeFailed;
        press.hidden = false;
      },
    );
  }

  // --- the real pad ----------------------------------------------------------

  let realPad: Pad | null = null;
  let realOff: (() => void) | null = null;
  let realWaiting = false;
  let realHideTimer = 0;

  function realStatus(status: PadStatus): void {
    realLine.hidden = false;
    realLine.dataset.status = status;
    if (status === 'connected') realText.textContent = COPY.realJoined;
    else if (status === 'reconnecting') realText.textContent = COPY.realAway;
    else {
      // The kit's overlay now says what happened and offers "Scan again".
      realText.textContent = COPY.realAway;
      realBox.hidden = false;
    }
    realButton.hidden = true;
  }

  function showReal(): void {
    window.clearTimeout(realHideTimer);
    realBox.hidden = false;
    if (realPad || realWaiting) return;
    realWaiting = true;
    // No transport given: the kit picks PeerJS, or two tabs with ?dev=tabs, as for any app.
    connect({ app: design.app, layout, mount: realMount, virtual: false }).then(
      (pad) => {
        realWaiting = false;
        realPad = pad;
        realOff = meters.listen(pad);
        pad.on('status', realStatus);
        pad.layout(layout);
        pad.display(shownValues());
        realStatus(pad.status);
        realHideTimer = window.setTimeout(() => {
          if (realPad?.status === 'connected') realBox.hidden = true;
        }, REAL_LIFT_MS);
      },
      () => {
        realWaiting = false;
        realBox.hidden = true;
      },
    );
  }

  realButton.addEventListener('click', showReal);
  // Pairing keeps waiting behind the scenes: pressing the button again shows the same code.
  realCancel.addEventListener('click', () => {
    realBox.hidden = true;
    realButton.focus();
  });
  letGo.addEventListener('click', () => {
    realOff?.();
    realOff = null;
    realPad?.close();
    realPad = null;
    realLine.hidden = true;
    realBox.hidden = true;
    realButton.hidden = false;
    realButton.focus();
  });

  // --- the design ------------------------------------------------------------

  function showTab(name: 'live' | 'code'): void {
    page.dataset.tab = name;
    liveTab.setAttribute('aria-selected', String(name === 'live'));
    codeTab.setAttribute('aria-selected', String(name === 'code'));
    liveTab.tabIndex = name === 'live' ? 0 : -1;
    codeTab.tabIndex = name === 'code' ? 0 : -1;
    livePanel.hidden = name !== 'live';
    codePanel.hidden = name !== 'code';
  }

  function draw(): void {
    form.render(design);
    meters.setLayout(layout);
    hand.setLayout(layout);
    page.dataset.theme = design.theme;
    sizePhone();
    showCode();
    showHint();
  }

  /** The key hint follows the number of buttons. None: no hint. */
  function showHint(): void {
    press.textContent = pressHint(layout.zones.length);
    press.hidden = press.textContent === '';
  }

  /** Paint the code, label and steps for the chosen form. Copy copies `code`. */
  function showCode(): void {
    const shown = codeForm(codeFor, design, kitUrl);
    code = shown.code;
    codeChoice.set(codeFor);
    codeName.textContent = shown.file;
    whereList.replaceChildren(...shown.where.map((line) => el('li', 'ws-where__line', line)));
    paint(code, codeText);
  }

  function apply(action: DesignAction): void {
    const next = reduceDesign(design, action);
    if (next === design) return;
    const before = layout;
    design = next;
    layout = toLayout(design);
    if (holdChanged(before, layout)) settle = startSettle();
    draw();
    if (JSON.stringify(before) !== JSON.stringify(layout)) {
      for (const pad of [previewPad, realPad]) {
        pad?.layout(layout);
        pad?.display(shownValues());
      }
    }
    // The app name only travels in the first hello, so the preview joins again to show a new one.
    window.clearTimeout(renameTimer);
    if (design.app !== previewApp) renameTimer = window.setTimeout(startPreview, RENAME_MS);
  }

  // --- copy ------------------------------------------------------------------

  let copyTimer = 0;
  function copied(text: string): void {
    copyButton.textContent = text;
    copyButton.dataset.done = '';
    window.clearTimeout(copyTimer);
    copyTimer = window.setTimeout(() => {
      copyButton.textContent = COPY.copy;
      delete copyButton.dataset.done;
    }, 1600);
  }
  copyButton.addEventListener('click', () => {
    const selectAll = (): void => {
      const range = document.createRange();
      range.selectNodeContents(codeText);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      copied(COPY.copyFailed);
    };
    if (!navigator.clipboard?.writeText) {
      selectAll();
      return;
    }
    navigator.clipboard.writeText(code).then(() => copied(COPY.copied), selectAll);
  });

  // --- starter page -----------------------------------------------------------

  downloadButton.addEventListener('click', () => {
    const blob = new Blob([writeStarter(design, kitUrl)], { type: 'text/html' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = starterName(design);
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  });

  // --- keys ------------------------------------------------------------------

  /** Digits held down, so a key repeat does not press again. */
  const held = new Set<string>();

  function key(name: string, down: boolean, repeat: boolean, target: EventTarget | null): boolean {
    if (typing(target)) return false;
    if (/^[1-9]$/.test(name)) {
      const index = Number(name) - 1;
      if (index >= layout.zones.length) return false;
      if (down && (repeat || held.has(name))) return true;
      if (down) held.add(name);
      else if (!held.delete(name)) return true;
      frameApi?.press(index, down);
      return true;
    }
    // Space and Enter belong to a focused button; arrows belong to the tab list.
    const onControl = target instanceof HTMLElement && (target.tagName === 'BUTTON' || target.getAttribute('role') === 'tab');
    if (name === ' ' && onControl) return false;
    if ((name === 'ArrowLeft' || name === 'ArrowRight') && target instanceof HTMLElement && target.getAttribute('role') === 'tab') {
      return false;
    }
    return hand.key(name, down, repeat);
  }

  window.addEventListener('keydown', (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (key(event.key, true, event.repeat, event.target)) event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (key(event.key, false, false, event.target)) event.preventDefault();
  });
  window.addEventListener('blur', () => {
    for (const name of held) frameApi?.press(Number(name) - 1, false);
    held.clear();
    hand.key('ArrowLeft', false, false);
    hand.key('ArrowRight', false, false);
  });

  // --- go --------------------------------------------------------------------

  offerPageApi(window, {
    ready(api) {
      frameApi = api;
      const waiting = frameWaiters;
      frameWaiters = [];
      for (const fn of waiting) fn(api);
    },
    key: (name, down, repeat) => key(name, down, repeat, null),
    vibrate() {
      body.classList.remove('ws-phone__body--buzz');
      void body.offsetWidth;
      body.classList.add('ws-phone__body--buzz');
    },
  });

  document.title = COPY.pageTitle;
  showTab('live');
  draw();
  startPreview();
}
