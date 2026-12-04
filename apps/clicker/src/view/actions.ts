// One vocabulary of actions for the keyboard, the chrome buttons and the phone's zones. Pure.

export type HoldName = 'spotlight' | 'ink';

export type Action =
  | { readonly type: 'next' | 'prev' | 'first' | 'last' }
  | {
      readonly type:
        | 'fullscreen'
        | 'recenter'
        | 'spotlight-toggle'
        | 'clear-ink'
        | 'notes'
        | 'timer'
        | 'keys'
        | 'escape'
        | 'summon'
        | 'close';
    }
  | { readonly type: 'spotlight-size'; readonly direction: -1 | 1 }
  | { readonly type: 'hold'; readonly hold: HoldName; readonly down: boolean };

export interface KeyInput {
  /** `KeyboardEvent.key`. */
  readonly key: string;
  readonly ctrlKey?: boolean;
  readonly altKey?: boolean;
  readonly metaKey?: boolean;
  readonly repeat?: boolean;
  /** Focus is in an input, a textarea or editable text. */
  readonly inTextField?: boolean;
  /** Something else already took this key (`event.defaultPrevented`), such as the kit's virtual phone. */
  readonly handled?: boolean;
}

const NEXT_KEYS: readonly string[] = ['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Spacebar', 'Enter'];
const PREV_KEYS: readonly string[] = ['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'];

/** Keys that act once per press; holding them down does nothing more. */
function singlePressAction(key: string): Action | null {
  switch (key) {
    case 'Home':
      return { type: 'first' };
    case 'End':
      return { type: 'last' };
    case 'f':
    case 'F':
      return { type: 'fullscreen' };
    case 'r':
    case 'R':
      return { type: 'recenter' };
    case 's':
    case 'S':
      return { type: 'spotlight-toggle' };
    case 'c':
    case 'C':
      return { type: 'clear-ink' };
    case 'n':
    case 'N':
      return { type: 'notes' };
    case 't':
    case 'T':
      return { type: 'timer' };
    case '[':
      return { type: 'spotlight-size', direction: -1 };
    case ']':
      return { type: 'spotlight-size', direction: 1 };
    case '?':
      return { type: 'keys' };
    default:
      return null;
  }
}

/** What a key press means in the presenter view, or null for "not ours". */
export function keyAction(input: KeyInput): Action | null {
  if (input.handled === true) return null;
  if (input.ctrlKey === true || input.altKey === true || input.metaKey === true) return null;
  if (input.key === 'Escape' || input.key === 'Esc') return input.repeat === true ? null : { type: 'escape' };
  if (input.inTextField === true) return null;

  if (NEXT_KEYS.includes(input.key)) return { type: 'next' };
  if (PREV_KEYS.includes(input.key)) return { type: 'prev' };
  if (input.repeat === true) return null;
  return singlePressAction(input.key);
}

/** What a zone event from the phone means, or null for ids and phases we do not know. */
export function zoneAction(id: string, phase: string): Action | null {
  if (phase === 'tap') {
    if (id === 'prev') return { type: 'prev' };
    if (id === 'next') return { type: 'next' };
    if (id === 'recenter') return { type: 'recenter' };
    return null;
  }
  if (phase === 'down' || phase === 'up') {
    if (id === 'spotlight' || id === 'ink') return { type: 'hold', hold: id, down: phase === 'down' };
  }
  return null;
}
