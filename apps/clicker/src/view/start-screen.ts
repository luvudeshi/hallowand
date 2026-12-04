// The start screen: drop a PDF, choose one, or try the sample deck.
// The file is read in this tab by the deck adapter. Nothing is uploaded.

import {
  MESSAGE_NOT_A_PDF,
  deckErrorMessage,
  looksLikePdf,
  openDeck,
  openSampleDeck,
  type LoadedDeck,
  type StageListener,
} from './adapter';
import { candle, moonAndBats, startScreenDecor } from './decor';
import { el, keyCap, planchetteMark } from './dom';
import { KIT_LINE_HREF, KIT_LINE_LEAD, KIT_LINE_LINK } from './kit-line';
import { createLoader } from './loader-view';

export interface StartScreenOptions {
  readonly root: HTMLElement;
  /** Called once, with the open deck. */
  readonly onDeck: (deck: LoadedDeck) => void;
}

/** What happens, in order. The keys are taught in the deck itself, one at a time. */
const STEPS: readonly string[] = [
  'Drop in a PDF. It stays on this computer.',
  'Scan the code with your phone.',
  'Point to aim. Tap to change slides.',
];

const DROP_TITLE = 'Drop a PDF here';
const DROP_TITLE_DRAGGING = 'Let go. We have it.';

export function openStartScreen(options: StartScreenOptions): { close(): void } {
  const { root, onDeck } = options;
  let busy = false;
  let closed = false;
  let dragDepth = 0;

  // --- left column: what this is -------------------------------------------------
  const home = el('a', { class: 'ck-home', attrs: { href: '/' } }, [planchetteMark('ck-mark'), el('span', { text: 'Hallowand' })]);
  const title = el('h1', { class: 'ck-title', text: 'No clicker in the room? There is one in your pocket.' });
  const lead = el('p', {
    class: 'ck-lead',
    text: 'Drop in a PDF. Your phone becomes the laser pointer, the slide clicker and the speaker notes.',
  });

  const steps = el(
    'ol',
    { class: 'ck-steps' },
    STEPS.map((text, i) => el('li', { class: 'ck-step-line' }, [el('span', { class: 'ck-step-number', text: String(i + 1), attrs: { 'aria-hidden': 'true' } }), text])),
  );
  const noPhone = el('p', { class: 'ck-nophone' }, [
    'No phone? The keyboard and mouse do everything. Press ',
    keyCap('?'),
    ' in a deck for every key.',
  ]);
  // Back to the kit: the remote in this app is a Workshop design anyone can open and change.
  const kitLink = el('a', { class: 'ck-kit-link', text: KIT_LINE_LINK, attrs: { href: KIT_LINE_HREF } });
  const kitLine = el('p', { class: 'ck-kit' }, [`${KIT_LINE_LEAD} `, kitLink, '.']);

  // --- right column: the drop area -----------------------------------------------
  const input = el('input', {
    class: 'ck-file',
    attrs: { type: 'file', accept: 'application/pdf,.pdf', id: 'ck-file', tabindex: '-1', 'aria-hidden': 'true' },
  });
  const dropTitle = el('p', { class: 'ck-drop-title', text: DROP_TITLE });
  const choose = el('button', { class: 'ck-button ck-button-primary', text: 'Choose a PDF', attrs: { type: 'button' } });
  const sample = el('button', { class: 'ck-button ck-button-quiet', text: 'Try the sample deck', attrs: { type: 'button' } });
  const privacy = el('p', { class: 'ck-privacy', text: 'The file never leaves this computer.' });
  const status = el('p', { class: 'ck-status', attrs: { role: 'status', 'aria-live': 'polite' } });
  const problem = el('p', { class: 'ck-problem', attrs: { role: 'alert' } });
  problem.hidden = true;

  const seal = el('div', { class: 'ck-drop-seal', attrs: { 'aria-hidden': 'true' } }, [
    el('span', { class: 'ck-drop-ring' }),
    planchetteMark('ck-drop-mark'),
  ]);
  const idle = el('div', { class: 'ck-drop-idle' }, [seal, dropTitle, el('div', { class: 'ck-drop-actions' }, [choose, sample]), privacy]);
  const loader = createLoader({ status });
  const opening = el('div', { class: 'ck-drop-busy' }, [loader.element, status]);
  opening.hidden = true;

  const drop = el('section', { class: 'ck-drop', attrs: { 'aria-label': 'Open a deck' } }, [idle, opening, problem, input, candle()]);

  const screen = el('div', { class: 'ck-start-wrap' }, [
    startScreenDecor(),
    el('div', { class: 'ck-start' }, [el('div', { class: 'ck-start-about' }, [moonAndBats(), home, title, lead, steps, noPhone, kitLine]), drop]),
  ]);
  root.replaceChildren(screen);

  function showProblem(message: string): void {
    problem.textContent = message;
    problem.hidden = false;
  }

  function setBusy(next: boolean): void {
    busy = next;
    choose.disabled = next;
    sample.disabled = next;
    drop.setAttribute('aria-busy', String(next));
    idle.hidden = next;
    opening.hidden = !next;
    if (next) {
      loader.set('reader');
    } else {
      loader.stop();
      status.textContent = '';
    }
  }

  async function open(load: (onStage: StageListener) => Promise<LoadedDeck>): Promise<void> {
    if (busy || closed) return;
    setBusy(true);
    problem.hidden = true;
    try {
      const deck = await load((stage) => {
        if (busy && !closed) loader.set(stage);
      });
      if (closed) {
        void deck.destroy().catch(() => undefined);
        return;
      }
      loader.set('slide');
      onDeck(deck);
    } catch (error) {
      if (closed) return;
      setBusy(false);
      showProblem(deckErrorMessage(error));
      choose.focus({ preventScroll: true });
    }
  }

  function openFile(file: File | undefined): void {
    if (file === undefined || busy) return;
    if (!looksLikePdf(file)) {
      showProblem(MESSAGE_NOT_A_PDF);
      return;
    }
    void open((onStage) => openDeck(file, onStage));
  }

  function setDragging(on: boolean): void {
    drop.classList.toggle('is-dragging', on);
    screen.classList.toggle('is-dragging', on);
    dropTitle.textContent = on ? DROP_TITLE_DRAGGING : DROP_TITLE;
  }

  function hasFiles(event: DragEvent): boolean {
    return event.dataTransfer?.types.includes('Files') === true;
  }

  // Dropping works anywhere on the page, so nobody has to aim.
  const onDragEnter = (event: DragEvent): void => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dragDepth++;
    if (!busy) setDragging(true);
  };
  const onDragOver = (event: DragEvent): void => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    if (event.dataTransfer !== null) event.dataTransfer.dropEffect = 'copy';
  };
  const onDragLeave = (event: DragEvent): void => {
    if (!hasFiles(event)) return;
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) setDragging(false);
  };
  const onDrop = (event: DragEvent): void => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dragDepth = 0;
    setDragging(false);
    openFile(event.dataTransfer?.files[0]);
  };

  window.addEventListener('dragenter', onDragEnter);
  window.addEventListener('dragover', onDragOver);
  window.addEventListener('dragleave', onDragLeave);
  window.addEventListener('drop', onDrop);

  choose.addEventListener('click', () => input.click());
  input.addEventListener('change', () => {
    openFile(input.files?.[0]);
    input.value = '';
  });
  sample.addEventListener('click', () => void open(openSampleDeck));

  return {
    close() {
      closed = true;
      loader.stop();
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
      screen.remove();
    },
  };
}
