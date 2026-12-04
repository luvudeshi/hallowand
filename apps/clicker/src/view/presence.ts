// When the presenter's chrome is on screen. Pure.

export const CHROME_AWAKE_MS = 4000;
/** The bottom share of the stage that wakes the chrome when the pointer is in it. */
export const CHROME_EDGE = 0.14;

export interface ChromeInput {
  readonly now: number;
  /** When a key, a control or the view opening last woke the chrome. */
  readonly lastWakeAt: number;
  /** Stage point y of the pointer (0..1), or null when it is away. */
  readonly pointerY: number | null;
  readonly focusInside: boolean;
  readonly panelOpen: boolean;
}

export function chromeVisible(input: ChromeInput): boolean {
  if (input.focusInside || input.panelOpen) return true;
  if (input.pointerY !== null && input.pointerY >= 1 - CHROME_EDGE) return true;
  const sinceWake = input.now - input.lastWakeAt;
  return sinceWake >= 0 && sinceWake < CHROME_AWAKE_MS;
}
