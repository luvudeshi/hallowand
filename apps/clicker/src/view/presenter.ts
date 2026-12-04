// The presenter view: the stage, the chrome, the keyboard and mouse, the notes
// panel, the timer, the first-time hint, the lesson cards and the keys sheet. It keeps the state and turns every
// input (key, button, mouse, phone) into the same actions.

import { keyAction, type Action } from './actions';
import { cardToShow, hintWanted, LESSON_COPY, lessonForAction, markTaught, putAwayFrom, readTaught, writeTaught, type LessonId } from './coach';
import { NOTES_KEY_PREFIX, builtInNotes, logic, phoneThumbnail, startingNotes, type Deck, type LoadedDeck } from './adapter';
import { el, keyCap, prefersReducedMotion, safeLocalStorage } from './dom';
import { forgetNotes } from './forget';
import { fitRect, stageUnitToSlideUnit, type Size, type UnitPoint } from './geometry';
import { markHintDone, shouldShowHint } from './hint';
import { createLoader } from './loader-view';
import { NO_HOLDS, applyHold, isInking, isSpotlight, pointAllowed, type HoldEvent, type Holds, type PointSource } from './holds';
import { createOverlay } from './overlay';
import { NOTES_HELP } from './notes-copy';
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
/** Panels and cards take this long to leave. Keep in step with clicker.css. */
const LEAVE_MS = 180;
/** A lesson card waits this long, so the presenter first sees what their last press did. */
const COACH_WAIT_MS = 1400;
/** How long the kit's overlay stays after a pad says hello, by kind of pad, before it has lifted. */
const OVERLAY_LIFT_MS = { phone: 1300, virtual: 750 } as const;
/** The bar marks a new connection for this long. */
const FRESH_MS = 1800;

/** Every key, for the keys sheet. */
const ALL_KEYS: ReadonlyArray<readonly [keys: readonly string[], does: string]> = [
  [['←', '→'], 'back and next (Space and Page Down too)'],
  [['Home', 'End'], 'first and last slide'],
  [['Mouse'], 'the laser'],
  [['Drag'], 'draw on the slide'],
  [['C'], 'clear the ink'],
  [['S'], 'spotlight'],
  [['[', ']'], 'spotlight smaller and larger'],
  [['N'], 'speaker notes'],
  [['T'], 'start or pause the timer'],
  [['R'], 're-centre the phone'],
  [['F'], 'full screen'],
  [['Esc'], 'close what is open'],
];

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
  /** The lessons this browser has had. One card at a time teaches the next one. */
  let taught = readTaught(storage);
  let coachShown: LessonId | null = null;
  let coachTimer = 0;
  let coachReady = false;
  let keysOpen = false;
  let firstDrawn = false;
  let mouseSeen = false;
  let awaitingFirstPoint = false;
  let joinTimer = 0;
  let freshTimer = 0;
  let wasConnected = false;
  const leaving = new Map<HTMLElement, number>();
  let clockText = '';
  let closed = false;
  let resizeTimer = 0;
  let drawnBox: StageBox = { width: 0, height: 0, pixelRatio: 0 };
  const thumbnails = new Map<number, Promise<string>>();

  // --- stage -----------------------------------------------------------------------
  const stage = el('div', { class: 'ck-stage', attrs: { tabindex: '-1', role: 'region', 'aria-label': 'Presentation' } });
  // The slide, the ink and the laser live in the frame. It is the whole stage, except while
  // the kit's virtual phone shows: then it ends left of the phone (clicker.css), so the
  // phone never covers the slide. Sizes and mouse points are measured on the frame.
  const frame = el('div', { class: 'ck-frame' });

  function stageBox(): StageBox {
    return {
      width: Math.max(1, frame.clientWidth),
      height: Math.max(1, frame.clientHeight),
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
  const timerState = el('span', { class: 'ck-timer-state', text: 'paused' });
  timerState.hidden = true;
  timerButton.label.after(' ', timerState);
  const spotlightButton = chromeButton('Spotlight', 'S');
  const clearButton = chromeButton('Clear ink', 'C');
  const notesButton = chromeButton('Notes', 'N');
  const recentreButton = chromeButton('Re-centre', 'R');
  const fullscreenButton = chromeButton('Full screen', 'F');
  const summonButton = chromeButton('Summon a phone', null);
  const keysButton = chromeButton('Keys', '?');
  keysButton.button.setAttribute('aria-expanded', 'false');
  const closeButton = chromeButton('Close', null);
  closeButton.button.setAttribute('aria-label', 'Close deck');
  const phoneText = el('span', { class: 'ck-phone-text', attrs: { role: 'status' } });
  const phoneMark = el('span', { class: 'ck-phone', attrs: { 'data-phone': 'none' } }, [
    el('span', { class: 'ck-phone-dot', attrs: { 'aria-hidden': 'true' } }),
    phoneText,
  ]);
  spotlightButton.button.setAttribute('aria-pressed', 'false');
  notesButton.button.setAttribute('aria-expanded', 'false');
  fullscreenButton.button.setAttribute('aria-pressed', 'false');

  const chrome = el('div', { class: 'ck-chrome', attrs: { role: 'toolbar', 'aria-label': 'Presenter controls' } }, [
    el('div', { class: 'ck-chrome-group ck-chrome-slides', attrs: { role: 'group', 'aria-label': 'Slides and time' } }, [
      prevButton,
      counter,
      nextButton,
      el('span', { class: 'ck-chrome-rule', attrs: { 'aria-hidden': 'true' } }),
      timerButton.button,
    ]),
    el('div', { class: 'ck-chrome-group ck-chrome-tools', attrs: { role: 'group', 'aria-label': 'Tools' } }, [
      spotlightButton.button,
      clearButton.button,
      notesButton.button,
      recentreButton.button,
    ]),
    el('div', { class: 'ck-chrome-group ck-chrome-screen', attrs: { role: 'group', 'aria-label': 'Phone and screen' } }, [
      phoneMark,
      summonButton.button,
      keysButton.button,
      fullscreenButton.button,
      closeButton.button,
    ]),
  ]);

  // --- lesson card -----------------------------------------------------------------
  const coachKeys = el('span', { class: 'ck-coach-keys' });
  const coachText = el('p', { class: 'ck-coach-text' });
  const coachDismiss = el('button', { class: 'ck-button ck-button-small', text: 'Got it', attrs: { type: 'button' } });
  const coach = el('div', { class: 'ck-coach', attrs: { role: 'note' } }, [coachKeys, coachText, coachDismiss]);
  coach.hidden = true;

  // --- keys sheet ------------------------------------------------------------------
  const keyList = el('dl', { class: 'ck-keys' });
  for (const [keys, does] of ALL_KEYS) {
    keyList.append(el('dt', {}, keys.map((key) => keyCap(key))), el('dd', { text: does }));
  }
  const keysClose = el('button', { class: 'ck-button ck-button-small', text: 'Done', attrs: { type: 'button' } });
  const keysSheet = el('section', { class: 'ck-sheet', attrs: { role: 'dialog', 'aria-labelledby': 'ck-sheet-title' } }, [
    el('div', { class: 'ck-sheet-head' }, [el('h2', { class: 'ck-sheet-title', text: 'Every key', attrs: { id: 'ck-sheet-title' } }), keysClose]),
    keyList,
  ]);
  keysSheet.hidden = true;

  // --- first slide -----------------------------------------------------------------
  const stageLoader = createLoader();
  const stageLoading = el('div', { class: 'ck-stage-loading' }, [stageLoader.element]);
  stageLoader.set('slide');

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
    el('p', { class: 'ck-notes-help', text: NOTES_HELP }),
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

  frame.append(slides.element, stageLoading, overlay.canvas, target);
  stage.append(frame, hint, coach, notesPanel, keysSheet, chrome, pairingMount, skipPairing, announcer);
  root.replaceChildren(stage);

  // --- drawing the state -------------------------------------------------------------
  function currentSlideRect() {
    return fitRect(stageSize(), slides.aspect());
  }

  /** Show or put away a panel or a card. Going away takes a moment, unless motion is reduced. */
  function reveal(node: HTMLElement, show: boolean): void {
    window.clearTimeout(leaving.get(node));
    leaving.delete(node);
    node.classList.remove('is-leaving');
    if (show) {
      node.hidden = false;
      return;
    }
    if (node.hidden) return;
    if (reduced()) {
      node.hidden = true;
      return;
    }
    node.classList.add('is-leaving');
    leaving.set(
      node,
      window.setTimeout(() => {
        node.hidden = true;
        node.classList.remove('is-leaving');
        leaving.delete(node);
      }, LEAVE_MS),
    );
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
      panelOpen: notesOpen || keysOpen,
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
    timerButton.label.textContent = text;
    timerState.hidden = timer.running;
    timerButton.button.classList.toggle('is-paused', !timer.running);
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
      if (closed) return;
      overlay.set({ slideRect: currentSlideRect() });
      if (!firstDrawn) {
        firstDrawn = true;
        stageLoader.stop();
        stageLoading.remove();
        // The first lesson waits for the first slide.
        coachTimer = window.setTimeout(() => {
          coachReady = true;
          updateCoach();
        }, COACH_WAIT_MS);
      }
    });
  }

  // --- laser, ink, holds -------------------------------------------------------------
  function addInkPoint(point: UnitPoint): void {
    const size = stageSize();
    const onSlide = stageUnitToSlideUnit(point, size, fitRect(size, slides.aspect()));
    ink = logic.extendStroke(ink, deckState.index, onSlide.x, onSlide.y);
    overlay.set({ strokes: logic.strokesFor(ink, deckState.index) });
  }

  function placeLaser(point: UnitPoint | null): void {
    laser = point;
    overlay.set({ laser, laserMovedAt: performance.now() });
    if (point !== null && isInking(holds)) addInkPoint(point);
  }

  /** A point from the mouse or the phone. Only one of them leads at a time (see `pointAllowed`). */
  function setLaser(point: UnitPoint | null, source: PointSource): void {
    const virtualPad = phone.kind === 'virtual' && phone.status === 'connected';
    if (!pointAllowed(source, { holds, virtualPad, mouseOnStage: pointerY !== null })) return;
    placeLaser(point);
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
    if (!wasInking && inking) learn('draw');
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

  /** The parts of the state that pick the one card in the corner. */
  function cardState() {
    return {
      hintOwed,
      connected: phone.status === 'connected',
      virtualPad: phone.kind === 'virtual',
      pairing: phone.status === 'pairing',
      coachReady,
      keysOpen,
      taught,
    };
  }

  /**
   * The hint and its target are for aiming a real phone, so they show only while one is
   * connected. The virtual phone is aimed by the mouse: it gets no hint.
   */
  function updateHint(): void {
    const show = hintWanted(cardState());
    reveal(hint, show);
    target.hidden = !show;
    updateCoach();
  }

  /** The lesson card: the next lesson not yet done, when nothing else wants that corner. */
  function updateCoach(): void {
    const card = cardToShow(cardState());
    const lesson = card === 'hint' ? null : card;
    if (lesson === coachShown) return;
    coachShown = lesson;
    if (lesson === null) {
      reveal(coach, false);
      return;
    }
    const copy = LESSON_COPY[lesson];
    coachKeys.replaceChildren(...copy.keys.map((key) => keyCap(key)));
    coachText.textContent = copy.text;
    // Hidden and shown again, so the card comes in afresh for each lesson.
    reveal(coach, false);
    window.clearTimeout(leaving.get(coach));
    leaving.delete(coach);
    coach.classList.remove('is-leaving');
    coach.hidden = true;
    void coach.offsetWidth;
    coach.hidden = false;
  }

  /**
   * A control was used: that lesson is done for good. With `all`, "Got it" was pressed:
   * that lesson and every one after it are put away, so the cards do not chain.
   */
  function learn(lesson: LessonId, all = false): void {
    const next = all ? putAwayFrom(taught, lesson) : markTaught(taught, lesson);
    if (next === taught) return;
    taught = next;
    writeTaught(storage, taught);
    if (coachShown !== lesson) return;
    // The card goes at once; the next one waits a little.
    coachReady = false;
    updateCoach();
    window.clearTimeout(coachTimer);
    coachTimer = window.setTimeout(() => {
      coachReady = true;
      updateCoach();
    }, COACH_WAIT_MS);
  }

  function setKeysOpen(open: boolean): void {
    if (keysOpen === open) return;
    // One panel at a time: the sheet and the notes would sit on each other.
    if (open && notesOpen) setNotesOpen(false);
    keysOpen = open;
    reveal(keysSheet, open);
    keysButton.button.setAttribute('aria-expanded', String(open));
    if (open) keysClose.focus({ preventScroll: true });
    else stage.focus({ preventScroll: true });
    updateCoach();
    updateChrome();
  }

  /** Put the hint away. Returns true if it was showing. */
  function dismissHint(): boolean {
    if (!hintWanted(cardState())) return false;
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
    if (open && keysOpen) setKeysOpen(false);
    notesOpen = open;
    reveal(notesPanel, open);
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
    const lesson = lessonForAction(action);
    if (lesson !== null) learn(lesson);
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
        placeLaser(CENTRE);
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
      case 'keys':
        setKeysOpen(!keysOpen);
        break;
      case 'escape':
        if (keysOpen) setKeysOpen(false);
        else if (notesOpen) setNotesOpen(false);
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
    phoneMark.dataset.phone = status;
    updateHint();
    if (status === 'connected') {
      sendSlide();
      clockText = '';
      updateClock();
      if (!wasConnected) celebrate();
    } else if (status === 'reconnecting' || status === 'closed') {
      // Whatever the phone was holding down is let go, so ink and spotlight cannot stick.
      setHolds({ kind: 'pad-lost' });
    }
    wasConnected = status === 'connected';
    wake();
  }

  /**
   * The phone has just joined. The kit says so in its overlay; when that has lifted, a ring
   * opens out from the middle of the stage, the bar marks the new connection, and the first
   * point from the phone lands with a pulse of its own.
   */
  function celebrate(): void {
    window.clearTimeout(joinTimer);
    window.clearTimeout(freshTimer);
    phoneMark.classList.add('is-fresh');
    freshTimer = window.setTimeout(() => phoneMark.classList.remove('is-fresh'), FRESH_MS);
    joinTimer = window.setTimeout(() => {
      if (closed || phone.status !== 'connected') return;
      overlay.pulse('join');
      awaitingFirstPoint = true;
      wake();
    }, OVERLAY_LIFT_MS[phone.kind ?? 'virtual']);
  }

  function onPhonePoint(point: UnitPoint | null): void {
    setLaser(point, 'phone');
    if (point !== null && awaitingFirstPoint) {
      awaitingFirstPoint = false;
      overlay.pulse('land');
    }
  }

  const phone = createPhone(pairingMount, {
    onAction: dispatch,
    onPoint: onPhonePoint,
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
    return node instanceof Element && node.closest('.ck-chrome, .ck-notes, .ck-hint, .ck-coach, .ck-sheet, .ck-pairing, .ck-skip') !== null;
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
    const box = frame.getBoundingClientRect();
    return {
      x: box.width > 0 ? (event.clientX - box.left) / box.width : 0.5,
      y: box.height > 0 ? (event.clientY - box.top) / box.height : 0.5,
    };
  }

  function onPointerMove(event: PointerEvent): void {
    const point = pointFromEvent(event);
    pointerY = point.y;
    setLaser(point, 'mouse');
    // The first move over the slide lands with rings; over the bar or a card it would only be noise.
    if (!mouseSeen && firstDrawn && !overControls(event.target)) {
      mouseSeen = true;
      overlay.pulse('land');
    }
    updateChrome();
  }

  function onPointerDown(event: PointerEvent): void {
    if (event.button !== 0 || overControls(event.target)) return;
    // preventDefault stops text selection, and also the focus change, so move the focus by hand.
    event.preventDefault();
    stage.focus({ preventScroll: true });
    stage.setPointerCapture(event.pointerId);
    const point = pointFromEvent(event);
    pointerY = point.y;
    setLaser(point, 'mouse');
    setHolds({ kind: 'mouse', down: true });
  }

  function onPointerUp(event: PointerEvent): void {
    if (stage.hasPointerCapture(event.pointerId)) stage.releasePointerCapture(event.pointerId);
    setHolds({ kind: 'mouse', down: false });
  }

  function onPointerLeave(): void {
    pointerY = null;
    if (!holds.inkMouse) setLaser(null, 'mouse');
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
  click(keysButton.button, { type: 'keys' });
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
  keysClose.addEventListener('click', () => setKeysOpen(false));
  coachDismiss.addEventListener('click', () => {
    if (coachShown !== null) learn(coachShown, true);
    stage.focus({ preventScroll: true });
  });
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
  resizeObserver.observe(frame);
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
    window.clearTimeout(coachTimer);
    window.clearTimeout(joinTimer);
    window.clearTimeout(freshTimer);
    for (const timer of leaving.values()) window.clearTimeout(timer);
    stageLoader.stop();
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
