// The first minute: which controller, then how to drive with it. This is a layer
// over the screens (title, paused, the end screens), so screens.ts does not change.
// Pure: app.ts acts on the steps and overlays.ts shows them.
// Spec: .kiro/specs/last-ride-view/ (requirements 21 to 25).

export type Controller = 'phone' | 'ghost' | 'keys';

export const CONTROLLERS: readonly Controller[] = ['phone', 'ghost', 'keys'];

/** 'choose': the kit's pairing overlay with the three choices. 'howto': the "How to drive" card. */
export type SetupStep = 'none' | 'choose' | 'howto';

export interface Setup {
  readonly step: SetupStep;
  /** The controller the how-to card is about. Kept while the layer is closed. */
  readonly controller: Controller;
}

export const NO_SETUP: Setup = { step: 'none', controller: 'keys' };

export type SetupAction =
  /** The title's main button. `paired` is the pad that is already connected, if any. */
  | { type: 'open'; paired?: Controller | null }
  /** "Change controller". */
  | { type: 'change' }
  /** "Drive with the keyboard instead". */
  | { type: 'keys' }
  /** A pad connected: a phone, or the ghost phone. */
  | { type: 'pad'; kind: 'phone' | 'virtual' }
  /** The pad is gone and the kit asks to scan again. */
  | { type: 'lost' }
  /** No phone can be asked for at all. */
  | { type: 'failed' }
  /** The race starts, or carries on. */
  | { type: 'go' };

/** The controller a kit pad is. */
export function controllerOf(kind: 'phone' | 'virtual'): Controller {
  return kind === 'virtual' ? 'ghost' : 'phone';
}

/** The layer after an action. Every path ends in 'none' with `go`. */
export function reduceSetup(setup: Setup, action: SetupAction): Setup {
  switch (action.type) {
    case 'open':
      return action.paired ? { step: 'howto', controller: action.paired } : { step: 'choose', controller: setup.controller };
    case 'change':
    case 'lost':
      return { step: 'choose', controller: setup.controller };
    case 'keys':
      return { step: 'howto', controller: 'keys' };
    case 'pad': {
      const controller = controllerOf(action.kind);
      // A pad that comes back in the middle of a race does not put a card over it.
      return setup.step === 'none' ? { step: 'none', controller } : { step: 'howto', controller };
    }
    case 'failed':
      return setup.step === 'choose' ? { step: 'howto', controller: 'keys' } : setup;
    case 'go':
      return { step: 'none', controller: setup.controller };
  }
}

// ---------- the words ----------

export type HowIcon = 'tilt' | 'thumbs' | 'arrows' | 'numbers' | 'shake' | 'steer-keys' | 'pedal-keys' | 'space';

export interface HowLine {
  readonly icon: HowIcon;
  readonly text: string;
}

/** Which controller the card is for, as the line under its heading. */
export const HOW_WITH: Readonly<Record<Controller, string>> = {
  phone: 'You drive Kiro with your phone.',
  ghost: 'You drive Kiro with the ghost phone.',
  keys: 'You drive Kiro with the keyboard.',
};

/** A judge takes a screen in at a glance: a line of words has this many at most. */
export const MAX_LINE_WORDS = 12;

/** The card is read during a three second countdown: a drawing and this many words a line at most. */
export const MAX_HOW_WORDS = 4;

/** How long the card stays up after "Go", in seconds. */
export const COACH_AFTER_GO = 1.8;

// The phone lines match the pad the app sends (readouts.ts, RIDE_LAYOUT): held sideways,
// Brake on the left edge, Gas on the right, tilt and shake. The ghost phone lines match
// the kit's keys: arrows tilt it, the number keys press its zones in order, Space shakes it.
const HOW_LINES: Readonly<Record<Controller, readonly HowLine[]>> = {
  phone: [
    { icon: 'tilt', text: 'Tilt like a wheel.' },
    { icon: 'thumbs', text: 'Right thumb holds gas.' },
    { icon: 'shake', text: 'Shake to boost.' },
  ],
  ghost: [
    { icon: 'arrows', text: 'Arrow keys steer.' },
    { icon: 'numbers', text: 'Hold 2 for gas.' },
    { icon: 'shake', text: 'Space to boost.' },
  ],
  keys: [
    { icon: 'steer-keys', text: 'A and D steer.' },
    { icon: 'pedal-keys', text: 'Hold W for gas.' },
    { icon: 'space', text: 'Space to boost.' },
  ],
};

/** The lines of the "How to drive" card: three at most, a few words each. */
export function howLines(controller: Controller): readonly HowLine[] {
  return HOW_LINES[controller];
}

/** What the card's main button says: a paused race is carried on, any other is started. */
export function goLabel(paused: boolean): string {
  return paused ? 'Carry on' : 'Start the race';
}

/** The small line under the main button: the other way to press it. */
export function goHint(controller: Controller, paused: boolean): string {
  if (controller === 'phone') return paused ? 'Or hold gas on the phone.' : 'Or hold gas on the phone to start.';
  if (controller === 'ghost') return paused ? 'Or hold 2.' : 'Or hold 2 to start.';
  return 'Or press Enter.';
}

/** Shown on the keyboard card when no phone could be asked for. */
export const NO_PHONE_LINE = 'No phone just now. The keyboard drives just as well.';
