// The start screen: drop a PDF, choose one, or try the sample deck.
// The file is read in this tab by the deck adapter. Nothing is uploaded.

import {
  MESSAGE_NOT_A_PDF,
  deckErrorMessage,
  looksLikePdf,
  openDeck,
  openSampleDeck,
  type LoadedDeck,
} from './adapter';
import { el, keyCap, planchetteMark } from './dom';

export interface StartScreenOptions {
  readonly root: HTMLElement;
  /** Called once, with the open deck. */
  readonly onDeck: (deck: LoadedDeck) => void;
  /** A sentence to show straight away, for example after a deck failed in the presenter. */
  readonly notice?: string;
}

const KEYS: ReadonlyArray<readonly [keys: readonly string[], does: string]> = [
  [['←', '→'], 'previous and next slide'],
  [['Mouse'], 'the laser'],
  [['S'], 'spotlight'],
  [['Hold the mouse button'], 'draw'],
  [['C'], 'clear the ink'],
  [['F'], 'full screen'],
  [['R'], 're-centre the pointer'],
  [['N'], 'speaker notes'],
];

export function openStartScreen(options: StartScreenOptions): { close(): void } {
  const { root, onDeck } = options;
  let busy = false;
  let closed = false;
  let dragDepth = 0;

  // --- left column: what this is -------------------------------------------------
  const home = el('a', { class: 'ck-home', attrs: { href: '/' } }, [planchetteMark('ck-mark'), el('span', { text: 'Planchette' })]);
  const title = el('h1', { class: 'ck-title', text: 'No clicker in the room? There is one in your pocket.' });
  const lead = el('p', {
    class: 'ck-lead',
    text: 'Drop in a PDF. Your phone becomes the laser pointer, the slide clicker and the speaker notes.',
  });

  const keyList = el('dl', { class: 'ck-keys' });
  for (const [keys, does] of KEYS) {
    keyList.append(el('dt', {}, keys.map((key) => keyCap(key))), el('dd', { text: does }));
  }
  const keysBlock = el('section', { class: 'ck-keys-block', attrs: { 'aria-label': 'Keys that work with no phone' } }, [
    el('h2', { class: 'ck-keys-title', text: 'No phone? The keyboard and mouse do everything.' }),
    keyList,
  ]);

  // --- right column: the drop area -----------------------------------------------
  const input = el('input', {
    class: 'ck-file',
    attrs: { type: 'file', accept: 'application/pdf,.pdf', id: 'ck-file', tabindex: '-1', 'aria-hidden': 'true' },
  });
  const dropTitle = el('p', { class: 'ck-drop-title', text: 'Drop a PDF here' });
  const choose = el('button', { class: 'ck-button ck-button-primary', text: 'Choose a PDF', attrs: { type: 'button' } });
  const sample = el('button', { class: 'ck-button', text: 'Try the sample deck', attrs: { type: 'button' } });
  const privacy = el('p', { class: 'ck-privacy', text: 'The file never leaves this computer.' });
  const status = el('p', { class: 'ck-status', attrs: { role: 'status', 'aria-live': 'polite' } });
  const problem = el('p', { class: 'ck-problem', attrs: { role: 'alert' } });
  problem.hidden = true;

  const drop = el('section', { class: 'ck-drop', attrs: { 'aria-label': 'Open a deck' } }, [
    planchetteMark('ck-drop-mark'),
    dropTitle,
    el('div', { class: 'ck-drop-actions' }, [choose, sample]),
    privacy,
    status,
    problem,
    input,
  ]);

  const screen = el('div', { class: 'ck-start' }, [
    el('div', { class: 'ck-start-about' }, [home, title, lead, keysBlock]),
    drop,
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
    status.textContent = next ? 'Opening the deck.' : '';
  }

  async function open(load: () => Promise<LoadedDeck>): Promise<void> {
    if (busy || closed) return;
    setBusy(true);
    problem.hidden = true;
    try {
      const deck = await load();
      if (closed) {
        void deck.destroy().catch(() => undefined);
        return;
      }
      onDeck(deck);
    } catch (error) {
      if (closed) return;
      setBusy(false);
      showProblem(deckErrorMessage(error));
    }
  }

  function openFile(file: File | undefined): void {
    if (file === undefined || busy) return;
    if (!looksLikePdf(file)) {
      showProblem(MESSAGE_NOT_A_PDF);
      return;
    }
    void open(() => openDeck(file));
  }

  function setDragging(on: boolean): void {
    drop.classList.toggle('is-dragging', on);
    dropTitle.textContent = on ? 'Let go. We have it.' : 'Drop a PDF here';
  }

  function hasFiles(event: DragEvent): boolean {
    return event.dataTransfer?.types.includes('Files') === true;
  }

  // Dropping works anywhere on the page, so nobody has to aim.
  const onDragEnter = (event: DragEvent): void => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dragDepth++;
    setDragging(true);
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

  if (options.notice !== undefined) showProblem(options.notice);

  return {
    close() {
      closed = true;
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
      screen.remove();
    },
  };
}
