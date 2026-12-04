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

export type HowIcon = 'hold' | 'tilt' | 'thumbs' | 'arrows' | 'numbers' | 'shake' | 'steer-keys' | 'pedal-keys' | 'drift';

export interface HowLine {
  readonly icon: HowIcon;
  readonly text: string;
}

/** Which controller the card is for, as the line under its heading. */
export const HOW_WITH: Readonly<Record<Controller, string>> = {
  phone: 'With your phone.',
  ghost: 'With the ghost phone.',
  keys: 'With the keyboard.',
};

// The phone lines match the pad the app sends (readouts.ts, RIDE_LAYOUT): held sideways,
// Brake on the left edge, Gas on the right, tilt and shake. The ghost phone lines match
// the kit's keys: arrows tilt it, the number keys press its zones in order, Space shakes it.
const HOW_LINES: Readonly<Record<Controller, readonly HowLine[]>> = {
  phone: [
    { icon: 'hold', text: 'Hold the phone sideways in both hands, like a wheel.' },
    { icon: 'tilt', text: 'Tilt it left and right to steer.' },
    { icon: 'thumbs', text: 'Right thumb holds Gas, left thumb holds Brake. Shake to spend the soul boost.' },
  ],
  ghost: [
    { icon: 'arrows', text: 'The left and right arrow keys tilt the ghost phone to steer.' },
    { icon: 'numbers', text: 'Hold 2 for Gas and 1 for Brake, or press them on the ghost phone with the mouse.' },
    { icon: 'shake', text: 'Space shakes it, which spends the soul boost.' },
  ],
  keys: [
    { icon: 'steer-keys', text: 'A and D steer. So do the left and right arrows.' },
    { icon: 'pedal-keys', text: 'W or the up arrow is gas. S or the down arrow is brake.' },
    { icon: 'drift', text: 'Hold a hard turn to drift, then press Space to spend the soul boost.' },
  ],
};

/** The lines of the "How to drive" card: three at most. */
export function howLines(controller: Controller): readonly HowLine[] {
  return HOW_LINES[controller];
}

/** What the card's main button says: a paused race is carried on, any other is started. */
export function goLabel(paused: boolean): string {
  return paused ? 'Carry on' : 'Start the race';
}

/** The small line under the main button: the other way to press it. */
export function goHint(controller: Controller, paused: boolean): string {
  if (controller === 'phone') return paused ? 'Or hold Gas on the phone.' : 'Or hold Gas on the phone to start.';
  if (controller === 'ghost') return paused ? 'Or hold 2, the ghost phone’s Gas.' : 'Or hold 2, the ghost phone’s Gas, to start.';
  return 'Or press Enter.';
}

/** Shown on the keyboard card when no phone could be asked for. */
export const NO_PHONE_LINE = 'No phone at the table just now. The keyboard drives just as well.';
