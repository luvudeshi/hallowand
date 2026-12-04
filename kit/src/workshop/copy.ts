// Every word the Workshop shows. Voice: .kiro/steering/design.md (sentence case, no
// exclamation marks, short). Pure.
// Spec: .kiro/specs/kit-workshop/ (requirement 7.6).

export const COPY = {
  pageTitle: 'Workshop — Hallowand',
  heading: 'The workshop',
  lede: 'Design a phone controller. Try it. Copy the code.',
  home: 'Home',
  lastRide: 'Last Ride',
  clicker: 'Clicker',

  designTitle: 'Design',
  startFrom: 'Start from',
  presets: { wheel: 'Racing wheel', remote: 'Slide remote', blank: 'Blank' },
  appName: 'App name',
  held: 'Held',
  heldOptions: { portrait: 'Upright', landscape: 'Sideways' },
  accent: 'Accent',
  accentOptions: { ember: 'Ember', spectral: 'Spectral' },
  motions: 'Motions',
  motionNames: { tilt: 'Tilt', point: 'Point', shake: 'Shake' },
  pointUpright: 'Point holds the phone like a remote, so the pad stays upright.',
  buttons: 'Buttons',
  addButton: 'Add button',
  readouts: 'Read-outs',
  addReadout: 'Add read-out',
  remove: 'Remove',
  label: 'Label',
  place: 'Place',
  kind: 'Kind',
  full: 'Six is the most a thumb can find.',
  noReadouts: 'None yet. The phone shows only buttons.',
  noButtons: 'No buttons. Motion only.',

  phoneTitle: 'Phone',
  phoneLabel: 'The phone, as players see it',
  tiltControl: 'Tilt',
  tiltHint: 'Drag, or hold ← →',
  aimControl: 'Aim',
  aimHint: 'Move here to point',
  shakeControl: 'Shake',
  shakeHint: 'Space',
  noMotion: 'No motions on. Buttons only.',
  realPhone: 'Use your real phone',
  realCancel: 'Back to the workshop',
  realJoined: 'Your phone is here. It follows every edit.',
  realAway: 'Your phone wandered off. It will come back.',
  realLetGo: 'Let your phone go',
  wakeFailed: 'The phone would not wake. Reload to try again.',

  getsTitle: 'What your page gets',
  codeTitle: 'Your code',
  steer: 'steer',
  pitch: 'pitch',
  point: 'point',
  offScreen: 'off screen',
  shake: 'shake',
  zones: 'zone',
  events: 'Last events',
  noEvents: 'Press a button or tilt the phone.',
  sendTitle: 'Talk back',
  readoutPick: 'Read-out',
  readoutValue: 'Value',
  setReadout: 'Set',
  noReadoutToSet: 'Add a read-out to send it values.',
  vibrate: 'Vibrate',
  vibrateNote: 'A real phone buzzes. The preview shakes.',

  copy: 'Copy',
  copied: 'Copied',
  copyFailed: 'Press Ctrl+C',
  whereTitle: 'Where it goes',
  where: [
    'Add a page to this repo, like apps/clicker.',
    'Paste this into its main.ts.',
    'Run npm run dev and open the page.',
  ],
  codeFormName: 'Code for',
  codeForms: { any: 'Any page', repo: 'This repo' },
  whereAny: [
    'Paste it inside <script type="module"> on any HTML page.',
    'Open the page in Chrome.',
    'Scan the code with your phone.',
  ],
  starterTitle: 'Or start from one file',
  starter: 'One HTML file with this design and a scene. Open it, scan.',
  download: 'Download starter page',
} as const;

/** The hint under the phone, for this many buttons. Empty when there are none. */
export function pressHint(buttons: number): string {
  if (buttons <= 0) return '';
  if (buttons === 1) return 'Click the button, or press 1.';
  if (buttons === 2) return 'Click a button, or press 1 or 2.';
  return `Click a button, or press 1 to ${Math.min(buttons, 9)}.`;
}
