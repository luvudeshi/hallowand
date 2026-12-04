// The "Copy" button on the code sample. It copies the ten lines as shown.
// Where the clipboard is not open to the page, it selects the code instead
// and says which keys to press.

export type CopyState = 'idle' | 'done' | 'manual';

/** How long the button keeps its answer before it says "Copy" again. */
export const COPY_ANSWER_MS = 2000;

/** What the button says in each state. */
export function copyLabel(state: CopyState): string {
  if (state === 'done') return 'Copied';
  if (state === 'manual') return 'Press Ctrl+C to copy';
  return 'Copy';
}

/** Wires `button` to copy the text of `code`. The button is hidden in the markup; this shows it. */
export function mountCopy(button: HTMLButtonElement, code: HTMLElement): void {
  let timer = 0;

  const show = (state: CopyState): void => {
    button.textContent = copyLabel(state);
    button.dataset['state'] = state;
    window.clearTimeout(timer);
    if (state !== 'idle') timer = window.setTimeout(() => show('idle'), COPY_ANSWER_MS);
  };

  // No clipboard: select the lines, so Ctrl+C takes them.
  const selectCode = (): void => {
    const selection = window.getSelection();
    if (!selection) return;
    const range = document.createRange();
    range.selectNodeContents(code);
    selection.removeAllRanges();
    selection.addRange(range);
    show('manual');
  };

  button.addEventListener('click', () => {
    const text = code.textContent ?? '';
    if (!navigator.clipboard) {
      selectCode();
      return;
    }
    navigator.clipboard.writeText(text).then(() => show('done'), selectCode);
  });

  show('idle');
  button.hidden = false;
}
