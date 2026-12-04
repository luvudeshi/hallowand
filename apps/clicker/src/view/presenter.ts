// The presenter view: the stage, the chrome, the keyboard and mouse, the notes
// panel, the timer and the first-time hint. It keeps the state and turns every
// input (key, button, mouse, phone) into the same actions.

import { keyAction, type Action } from './actions';
import { NOTES_KEY_PREFIX, builtInNotes, logic, phoneThumbnail, startingNotes, type Deck, type LoadedDeck } from './adapter';
import { el, keyCap, prefersReducedMotion, safeLocalStorage } from './dom';
import { forgetNotes } from './forget';
import { fitRect, stageUnitToSlideUnit, type Size, type UnitPoint } from './geometry';
import { markHintDone, shouldShowHint } from './hint';
import { NO_HOLDS, applyHold, isInking, isSpotlight, type HoldEvent, type Holds } from './holds';
import { createOverlay } from './overlay';
import { slideLabel, slidePatch } from './pad-layout';
import { createPhone, type PhoneStatus } from './phone';
import { chromeVisible } from './presence';
import { createSlideLayer, type StageBox } from './slides';
import { stepSpotlightScale } from './spotlight';
import { readTokens } from './tokens';

export interface PresenterOptions {
  readonly root: HTMLElement;
  readonly deck: LoadedDeck;
  readonly onClose: () => void;
}

interface WebkitDocument extends Document {
  readonly webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => void;
}
interface WebkitElement extends HTMLElement {
  webkitRequestFullscreen?: () => void;
}

const RESIZE_SETTLE_MS = 120;
const TICK_MS = 250;
const CENTRE: UnitPoint = { x: 0.5, y: 0.5 };
/** Sharper than this costs drawing time on big screens and shows nothing more from the back of a room. */
const MAX_PIXEL_RATIO = 2;

const NOTES_NOT_STORED = 'This browser will not store notes. They last until you close this deck.';
const NOTES_NOT_SAVED = 'These notes could not be saved in this browser. They last until you close this deck.';
const NOTES_FORGOTTEN = 'Notes forgotten.';
const NOTES_NOT_FORGOTTEN = 'The browser would not clear the notes. Remove the data for this site in the browser settings to be sure.';

const PHONE_TEXT: Readonly<Record<PhoneStatus, string>> = {
  none: '',
  pairing: 'Waiting for a phone',
  waiting: '',
  failed: 'No phone found',
  connected: 'Phone connected',
  reconnecting: 'Calling the phone back',
  closed: '',
};

interface ChromeButton {
  readonly button: HTMLButtonElement;
  readonly label: HTMLElement;
}

function chromeButton(label: string, key: string | null, className = ''): ChromeButton {
  const text = el('span', { class: 'ck-button-label', text: label });
  const button = el('button', { class: `ck-chrome-button ${className}`.trim(), attrs: { type: 'button' } }, [text]);
  if (key !== null) {
    button.append(keyCap(key));
    button.setAttribute('aria-keyshortcuts', key);
  }
  return { button, label: text };
}

export function openPresenter(options: PresenterOptions): { close(): void } {
  const { root, deck, onClose } = options;
  const tokens = readTokens();
  const storage = safeLocalStorage();
  const reduced = prefersReducedMotion;

  // --- state -----------------------------------------------------------------------
  let deckState: Deck = logic.createDeck(deck.pageCount);
  let ink = logic.createInk(deck.pageCount);
  const savedNotes = storage !== null ? logic.loadNotes(storage, deck.hash, deck.pageCount) : logic.createNotes(deck.pageCount);
  // The sample deck brings notes of its own, so the phone has something to show on the first try.
  let notes = startingNotes(savedNotes, builtInNotes(deck));
  let timer = logic.startTimer(logic.createTimer(), Date.now());
  let holds: Holds = NO_HOLDS;
  let laser: UnitPoint | null = null;
  let spotlightScale = 1;
  let lastWakeAt = performance.now();
  let pointerY: number | null = null;
  let notesOpen = false;
  /** The hint is still owed to this browser. It is only shown while a phone is connected. */
  let hintOwed = shouldShowHint(storage);
  let clockText = '';
  let closed = false;
  let resizeTimer = 0;
  let drawnBox: StageBox = { width: 0, height: 0, pixelRatio: 0 };
  const thumbnails = new Map<number, Promise<string>>();

  // --- stage -----------------------------------------------------------------------
  const stage = el('div', { class: 'ck-stage', attrs: { tabindex: '-1', role: 'region', 'aria-label': 'Presentation' } });

  function stageBox(): StageBox {
    return {
      width: Math.max(1, stage.clientWidth),
      height: Math.max(1, stage.clientHeight),
      pixelRatio: Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO),
    };
  }
  function stageSize(): Size {
    const box = stageBox();
    return { width: box.width, height: box.height };
  }

  const slides = createSlideLayer(deck, stageBox, reduced);
  const overlay = createOverlay(tokens, reduced);

  // --- hint ------------------------------------------------------------------------
  const target = el('div', { class: 'ck-target', attrs: { 'aria-hidden': 'true' } });
  const hintDismiss = el('button', { class: 'ck-button ck-button-small', text: 'Got it', attrs: { type: 'button' } });
  const hint = el('div', { class: 'ck-hint', attrs: { role: 'note' } }, [
    el('p', { class: 'ck-hint-text', text: 'Aim at the centre and tap re-centre.' }),
    el('p', { class: 'ck-hint-small', text: '(this tells the spirits which way is straight ahead)' }),
    hintDismiss,
  ]);
  target.hidden = true;
  hint.hidden = true;

  // --- chrome ----------------------------------------------------------------------
  const prevButton = el('button', { class: 'ck-chrome-button ck-step', text: '←', attrs: { type: 'button', 'aria-label': 'Previous slide' } });
  const nextButton = el('button', { class: 'ck-chrome-button ck-step', text: '→', attrs: { type: 'button', 'aria-label': 'Next slide' } });
  const counter = el('span', { class: 'ck-counter', attrs: { 'aria-hidden': 'true' } });
  const timerButton = chromeButton('00:00', 'T', 'ck-timer');
  const spotlightButton = chromeButton('Spotlight', 'S');
  const clearButton = chromeButton('Clear ink', 'C');
  const notesButton = chromeButton('Notes', 'N');
  const recentreButton = chromeButton('Re-centre', 'R');
  const fullscreenButton = chromeButton('Full screen', 'F');
  const summonButton = chromeButton('Summon a phone', null);
  const closeButton = chromeButton('Close', null);
  closeButton.button.setAttribute('aria-label', 'Close deck');
  const phoneText = el('span', { class: 'ck-phone-text', attrs: { role: 'status' } });
  spotlightButton.button.setAttribute('aria-pressed', 'false');
  notesButton.button.setAttribute('aria-expanded', 'false');
  fullscreenButton.button.setAttribute('aria-pressed', 'false');

  const chrome = el('div', { class: 'ck-chrome', attrs: { role: 'toolbar', 'aria-label': 'Presenter controls' } }, [
    el('div', { class: 'ck-chrome-group' }, [prevButton, counter, nextButton, timerButton.button]),
    el('div', { class: 'ck-chrome-group ck-chrome-tools' }, [
      spotlightButton.button,
      clearButton.button,
      notesButton.button,
      recentreButton.button,
    ]),
    el('div', { class: 'ck-chrome-group' }, [phoneText, summonButton.button, fullscreenButton.button, closeButton.button]),
  ]);

  // --- notes panel -----------------------------------------------------------------
  const notesTitle = el('h2', { class: 'ck-notes-title', attrs: { id: 'ck-notes-title' } });
  const notesPrev = el('button', { class: 'ck-chrome-button ck-step', text: '←', attrs: { type: 'button', 'aria-label': 'Previous slide' } });
  const notesNext = el('button', { class: 'ck-chrome-button ck-step', text: '→', attrs: { type: 'button', 'aria-label': 'Next slide' } });
  const notesArea = el('textarea', {
    class: 'ck-notes-area',
    attrs: { 'aria-labelledby': 'ck-notes-title', rows: '10', placeholder: 'Type or paste what you want to say on this slide.' },
  });
  const notesStatus = el('p', { class: 'ck-notes-status', attrs: { role: 'status' } });
  const notesClose = el('button', { class: 'ck-button ck-button-small', text: 'Done', attrs: { type: 'button' } });
  const forgetButton = el('button', { class: 'ck-button ck-button-small', text: 'Forget my notes', attrs: { type: 'button' } });
  const forgetYes = el('button', { class: 'ck-button ck-button-small', text: 'Forget them', attrs: { type: 'button' } });
  const forgetNo = el('button', { class: 'ck-button ck-button-small', text: 'Keep them', attrs: { type: 'button' } });
  const notesActions = el('div', { class: 'ck-notes-actions' }, [notesClose, forgetButton]);
  const forgetConfirm = el('div', { class: 'ck-notes-confirm', attrs: { role: 'group', 'aria-label': 'Forget my notes' } }, [
    el('p', { class: 'ck-notes-question', text: 'Forget every note saved in this browser, for every deck?' }),
    el('div', { class: 'ck-notes-actions' }, [forgetYes, forgetNo]),
  ]);
  forgetConfirm.hidden = true;
  const notesPanel = el('aside', { class: 'ck-notes', attrs: { 'aria-labelledby': 'ck-notes-title' } }, [
    el('div', { class: 'ck-notes-head' }, [notesTitle, el('div', { class: 'ck-notes-steps' }, [notesPrev, notesNext])]),
    notesArea,
    el('p', { class: 'ck-notes-help', text: 'Shown on your phone. Saved in this browser only.' }),
    notesStatus,
    notesActions,
    forgetConfirm,
  ]);
  notesPanel.hidden = true;

  // --- pairing ---------------------------------------------------------------------
  // The kit draws its pairing overlay, its toasts and the virtual phone in here.
  const pairingMount = el('div', { class: 'ck-pairing' });
  const skipPairing = el('button', { class: 'ck-button ck-skip', attrs: { type: 'button' } }, [
    'Present with the keyboard and mouse ',
    keyCap('Esc'),
  ]);
  skipPairing.hidden = true;

  const announcer = el('p', { class: 'ck-visually-hidden', attrs: { 'aria-live': 'polite' } });

  stage.append(slides.element, overlay.canvas, target, hint, notesPanel, chrome, pairingMount, skipPairing, announcer);
  root.replaceChildren(stage);

  // --- drawing the state -------------------------------------------------------------
  function currentSlideRect() {
    return fitRect(stageSize(), slides.aspect());
  }

  function wake(): void {
    lastWakeAt = performance.now();
    updateChrome();
  }

  function updateChrome(): void {
    const visible = chromeVisible({
      now: performance.now(),
      lastWakeAt,
      pointerY,
      focusInside: chrome.contains(document.activeElement),
      panelOpen: notesOpen,
    });
    chrome.classList.toggle('is-awake', visible);
  }

  function updateCounter(): void {
    const label = slideLabel(deckState.index, deckState.pageCount);
    counter.textContent = label;
    const atStart = deckState.index === 0;
    const atEnd = deckState.index === deckState.pageCount - 1;
    prevButton.disabled = atStart;
    nextButton.disabled = atEnd;
    notesPrev.disabled = atStart;
    notesNext.disabled = atEnd;
    notesTitle.textContent = `Notes for slide ${deckState.index + 1}`;
    announcer.textContent = `Slide ${deckState.index + 1} of ${deckState.pageCount}`;
  }

  function updateClock(): void {
    const text = logic.formatClock(logic.elapsedMs(timer, Date.now()) / 1000);
    const state = timer.running ? '' : ' paused';
    if (text + state === clockText) return;
    clockText = text + state;
    timerButton.label.textContent = clockText;
    timerButton.button.setAttribute('aria-label', `Timer ${text}, ${timer.running ? 'running. Press to pause' : 'paused. Press to resume'}`);
    phone.display({ timer: text });
  }

  function nextThumbnail(index: number): Promise<string> {
    if (index >= deckState.pageCount) return Promise.resolve('');
    let pending = thumbnails.get(index);
    if (pending === undefined) {
      pending = deck.renderThumbnail(index).then(phoneThumbnail, () => '');
      thumbnails.set(index, pending);
    }
    return pending;
  }

  /** Send everything that depends on the slide to the phone. Cheap when there is no phone. */
  function sendSlide(): void {
    if (phone.status !== 'connected') return;
    const index = deckState.index;
    const note = logic.getNote(notes, index);
    const { slide, notes: noteText } = slidePatch({ index, pageCount: deckState.pageCount, note, nextThumbnail: '' });
    phone.display({ slide: slide ?? '', notes: noteText ?? '' });
    void nextThumbnail(index + 1).then((url) => {
      if (!closed && deckState.index === index) phone.display({ next: url });
    });
  }

  function showSlide(): void {
    updateCounter();
    if (notesOpen) notesArea.value = logic.getNote(notes, deckState.index);
    overlay.set({ strokes: logic.strokesFor(ink, deckState.index) });
    sendSlide();
    void slides.show(deckState.index).then(() => {
      if (!closed) overlay.set({ slideRect: currentSlideRect() });
    });
  }

  // --- laser, ink, holds -------------------------------------------------------------
  function addInkPoint(point: UnitPoint): void {
    const size = stageSize();
    const onSlide = stageUnitToSlideUnit(point, size, fitRect(size, slides.aspect()));
    ink = logic.extendStroke(ink, deckState.index, onSlide.x, onSlide.y);
    overlay.set({ strokes: logic.strokesFor(ink, deckState.index) });
  }

  function setLaser(point: UnitPoint | null): void {
    laser = point;
    overlay.set({ laser, laserMovedAt: performance.now() });
    if (point !== null && isInking(holds)) addInkPoint(point);
  }

  function setHolds(event: HoldEvent): void {
    const before = holds;
    holds = applyHold(holds, event);
    if (holds === before) return;
    const wasInking = isInking(before);
    const inking = isInking(holds);
    if (wasInking && !inking) ink = logic.endStroke(ink);
    overlay.set({ spotlight: isSpotlight(holds), inking, laserMovedAt: performance.now() });
    if (!wasInking && inking && laser !== null) addInkPoint(laser);
    spotlightButton.button.setAttribute('aria-pressed', String(isSpotlight(holds)));
    spotlightButton.label.textContent = isSpotlight(holds) ? 'Spotlight on' : 'Spotlight';
    stage.classList.toggle('is-inking', inking);
  }

  // --- actions -----------------------------------------------------------------------
  function go(next: Deck): void {
    if (next === deckState) return;
    // A stroke belongs to one slide: close it here, and the next point starts one on the new slide.
    if (isInking(holds)) ink = logic.endStroke(ink);
    deckState = next;
    showSlide();
  }

  /** The hint and its target are for aiming a phone, so they show only while one is connected. */
  function updateHint(): void {
    const show = hintOwed && phone.status === 'connected';
    hint.hidden = !show;
    target.hidden = !show;
  }

  /** Put the hint away. Returns true if it was showing. */
  function dismissHint(): boolean {
    if (!hintOwed || phone.status !== 'connected') return false;
    hintOwed = false;
    markHintDone(storage);
    updateHint();
    return true;
  }

  function setForgetAsking(asking: boolean): void {
    forgetConfirm.hidden = !asking;
    notesActions.hidden = asking;
  }

  function setNotesOpen(open: boolean): void {
    if (notesOpen === open) return;
    notesOpen = open;
    notesPanel.hidden = !open;
    notesButton.button.setAttribute('aria-expanded', String(open));
    setForgetAsking(false);
    if (open) {
      notesArea.value = logic.getNote(notes, deckState.index);
      notesStatus.textContent = storage === null ? NOTES_NOT_STORED : '';
      notesArea.focus();
    } else {
      // Back to the stage, so the arrow keys and Space change slides again.
      stage.focus({ preventScroll: true });
    }
    updateChrome();
  }

  /** Forget every note this app has stored in this browser, and the ones on screen. */
  function forgetAllNotes(): void {
    const result = forgetNotes(storage, NOTES_KEY_PREFIX);
    notes = logic.createNotes(deck.pageCount);
    notesArea.value = '';
    phone.display({ notes: '' });
    setForgetAsking(false);
    notesStatus.textContent = result.ok || storage === null ? NOTES_FORGOTTEN : NOTES_NOT_FORGOTTEN;
    notesArea.focus();
  }

  function fullscreenElement(): Element | null {
    const doc: WebkitDocument = document;
    return document.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
  }

  function canFullscreen(): boolean {
    const node: WebkitElement = stage;
    return typeof node.requestFullscreen === 'function' || typeof node.webkitRequestFullscreen === 'function';
  }

  function toggleFullscreen(): void {
    if (!canFullscreen()) return;
    const doc: WebkitDocument = document;
    const node: WebkitElement = stage;
    try {
      if (fullscreenElement() !== null) {
        if (typeof document.exitFullscreen === 'function') void document.exitFullscreen().catch(() => undefined);
        else doc.webkitExitFullscreen?.();
      } else if (typeof node.requestFullscreen === 'function') {
        void node.requestFullscreen().catch(() => undefined);
      } else {
        node.webkitRequestFullscreen?.();
      }
    } catch {
      // The browser said no (for example, not from a key press). The windowed view still works.
    }
  }

  function dispatch(action: Action): void {
    if (closed) return;
    switch (action.type) {
      case 'next':
        go(logic.next(deckState));
        break;
      case 'prev':
        go(logic.prev(deckState));
        break;
      case 'first':
        go(logic.goTo(deckState, 0));
        break;
      case 'last':
        go(logic.goTo(deckState, deckState.pageCount - 1));
        break;
      case 'fullscreen':
        toggleFullscreen();
        break;
      case 'recenter':
        phone.recenter();
        setLaser(CENTRE);
        overlay.pulse();
        dismissHint();
        break;
      case 'spotlight-toggle':
        setHolds({ kind: 'spotlight-toggle' });
        break;
      case 'spotlight-size':
        spotlightScale = stepSpotlightScale(spotlightScale, action.direction);
        overlay.set({ spotlightScale });
        break;
      case 'hold':
        setHolds({ kind: 'zone', hold: action.hold, down: action.down });
        break;
      case 'clear-ink':
        ink = logic.clearSlide(ink, deckState.index);
        overlay.set({ strokes: logic.strokesFor(ink, deckState.index) });
        break;
      case 'notes':
        setNotesOpen(!notesOpen);
        break;
      case 'timer':
        timer = timer.running ? logic.pauseTimer(timer, Date.now()) : logic.startTimer(timer, Date.now());
        updateClock();
        break;
      case 'escape':
        if (notesOpen) setNotesOpen(false);
        else if (!phone.dismissPairing()) dismissHint();
        break;
      case 'summon':
        phone.summon();
        break;
      case 'close':
        close();
        return;
    }
    wake();
  }

  // --- phone -------------------------------------------------------------------------
  function onPhoneStatus(status: PhoneStatus): void {
    phoneText.textContent = PHONE_TEXT[status];
    phoneText.hidden = PHONE_TEXT[status] === '';
    summonButton.button.hidden = !(status === 'none' || status === 'waiting' || status === 'failed' || status === 'closed');
    skipPairing.hidden = status !== 'pairing';
    updateHint();
    if (status === 'connected') {
      sendSlide();
      clockText = '';
      updateClock();
    } else if (status === 'reconnecting' || status === 'closed') {
      // Whatever the phone was holding down is let go, so ink and spotlight cannot stick.
      setHolds({ kind: 'pad-lost' });
    }
    wake();
  }

  const phone = createPhone(pairingMount, {
    onAction: dispatch,
    onPoint: setLaser,
    onStatus: onPhoneStatus,
  });

  // --- input -------------------------------------------------------------------------
  function isTextField(node: EventTarget | null): boolean {
    return node instanceof HTMLElement && (node.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(node.tagName));
  }

  function isControl(node: EventTarget | null): boolean {
    return node instanceof HTMLElement && node.closest('button, a, summary') !== null;
  }

  /** True for parts of the stage that are controls, where the mouse should not draw. */
  function overControls(node: EventTarget | null): boolean {
    return node instanceof Element && node.closest('.ck-chrome, .ck-notes, .ck-hint, .ck-pairing, .ck-skip') !== null;
  }

  function onKeyDown(event: KeyboardEvent): void {
    // Space and Enter on a focused button press that button; they do not also change the slide.
    if (isControl(event.target) && (event.key === ' ' || event.key === 'Enter')) return;
    const action = keyAction({
      key: event.key,
      ctrlKey: event.ctrlKey,
      altKey: event.altKey,
      metaKey: event.metaKey,
      repeat: event.repeat,
      inTextField: isTextField(event.target),
      // The kit's virtual phone takes its keys first, in the capture phase.
      handled: event.defaultPrevented,
    });
    if (action === null) return;
    event.preventDefault();
    dispatch(action);
  }

  function pointFromEvent(event: PointerEvent): UnitPoint {
    const box = stage.getBoundingClientRect();
    return {
      x: box.width > 0 ? (event.clientX - box.left) / box.width : 0.5,
      y: box.height > 0 ? (event.clientY - box.top) / box.height : 0.5,
    };
  }

  function onPointerMove(event: PointerEvent): void {
    const point = pointFromEvent(event);
    pointerY = point.y;
    setLaser(point);
    updateChrome();
  }

  function onPointerDown(event: PointerEvent): void {
    if (event.button !== 0 || overControls(event.target)) return;
    // preventDefault stops text selection, and also the focus change, so move the focus by hand.
    event.preventDefault();
    stage.focus({ preventScroll: true });
    stage.setPointerCapture(event.pointerId);
    setLaser(pointFromEvent(event));
    setHolds({ kind: 'mouse', down: true });
  }

  function onPointerUp(event: PointerEvent): void {
    if (stage.hasPointerCapture(event.pointerId)) stage.releasePointerCapture(event.pointerId);
    setHolds({ kind: 'mouse', down: false });
  }

  function onPointerLeave(): void {
    pointerY = null;
    if (!holds.inkMouse) setLaser(null);
    updateChrome();
  }

  function onFullscreenChange(): void {
    const on = fullscreenElement() !== null;
    fullscreenButton.button.setAttribute('aria-pressed', String(on));
    fullscreenButton.label.textContent = on ? 'Leave full screen' : 'Full screen';
  }

  function onResize(): void {
    const box = stageBox();
    // The observer and the window both report; one change is one redraw.
    if (box.width === drawnBox.width && box.height === drawnBox.height && box.pixelRatio === drawnBox.pixelRatio) return;
    drawnBox = box;
    overlay.resize(box, box.pixelRatio);
    overlay.set({ slideRect: currentSlideRect() });
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      void slides.rerender().then(() => {
        if (!closed) overlay.set({ slideRect: currentSlideRect() });
      });
    }, RESIZE_SETTLE_MS);
  }

  function saveNote(): void {
    notes = logic.setNote(notes, deckState.index, notesArea.value);
    if (storage === null) notesStatus.textContent = NOTES_NOT_STORED;
    else notesStatus.textContent = logic.saveNotes(storage, deck.hash, notes) ? '' : NOTES_NOT_SAVED;
    phone.display({ notes: logic.getNote(notes, deckState.index) });
  }

  const click = (button: HTMLButtonElement, action: Action): void => {
    button.addEventListener('click', (event) => {
      // After a mouse click, hand the keyboard back to the stage, so Space means "next slide"
      // again and not "press that button once more". While notes are open it goes back to
      // the notes instead, so typing carries on. Keyboard presses keep their focus.
      if (event.detail > 0) (notesOpen ? notesArea : stage).focus({ preventScroll: true });
      dispatch(action);
    });
  };
  click(prevButton, { type: 'prev' });
  click(nextButton, { type: 'next' });
  click(timerButton.button, { type: 'timer' });
  click(spotlightButton.button, { type: 'spotlight-toggle' });
  click(clearButton.button, { type: 'clear-ink' });
  click(notesButton.button, { type: 'notes' });
  click(recentreButton.button, { type: 'recenter' });
  click(fullscreenButton.button, { type: 'fullscreen' });
  click(summonButton.button, { type: 'summon' });
  click(closeButton.button, { type: 'close' });
  click(skipPairing, { type: 'escape' });
  click(notesPrev, { type: 'prev' });
  click(notesNext, { type: 'next' });
  forgetButton.addEventListener('click', () => {
    setForgetAsking(true);
    forgetNo.focus();
  });
  forgetNo.addEventListener('click', () => {
    setForgetAsking(false);
    forgetButton.focus();
  });
  forgetYes.addEventListener('click', forgetAllNotes);
  hintDismiss.addEventListener('click', () => {
    dismissHint();
    stage.focus({ preventScroll: true });
  });
  notesClose.addEventListener('click', () => setNotesOpen(false));
  notesArea.addEventListener('input', saveNote);

  window.addEventListener('keydown', onKeyDown);
  stage.addEventListener('pointermove', onPointerMove);
  stage.addEventListener('pointerdown', onPointerDown);
  stage.addEventListener('pointerup', onPointerUp);
  stage.addEventListener('pointercancel', onPointerUp);
  stage.addEventListener('pointerleave', onPointerLeave);
  chrome.addEventListener('focusin', updateChrome);
  chrome.addEventListener('focusout', () => window.setTimeout(updateChrome, 0));
  document.addEventListener('fullscreenchange', onFullscreenChange);
  document.addEventListener('webkitfullscreenchange', onFullscreenChange);

  const resizeObserver = new ResizeObserver(onResize);
  resizeObserver.observe(stage);
  // The device pixel ratio changes when the window moves to another screen or the page is zoomed.
  window.addEventListener('resize', onResize);

  const ticker = window.setInterval(() => {
    updateClock();
    updateChrome();
  }, TICK_MS);

  fullscreenButton.button.hidden = !canFullscreen();
  onPhoneStatus(phone.status);
  onResize();
  showSlide();
  updateClock();
  wake();
  stage.focus({ preventScroll: true });
  phone.summon();

  function close(): void {
    if (closed) return;
    closed = true;
    window.clearInterval(ticker);
    window.clearTimeout(resizeTimer);
    resizeObserver.disconnect();
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('resize', onResize);
    document.removeEventListener('fullscreenchange', onFullscreenChange);
    document.removeEventListener('webkitfullscreenchange', onFullscreenChange);
    if (fullscreenElement() !== null) toggleFullscreen();
    phone.close();
    overlay.destroy();
    slides.destroy();
    stage.remove();
    void deck.destroy().catch(() => undefined);
    onClose();
  }

  return { close };
}
