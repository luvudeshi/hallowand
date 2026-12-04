// Every string a person sees on the screen side. The first five are word for word from
// the Voice table in .kiro/steering/design.md. The rest are written in the same voice.

export const COPY = {
  // From the Voice table.
  scan: 'Scan to summon your phone.',
  ghostButton: 'No phone? Borrow a ghost one.',
  connected: 'It moves.',
  dropped: 'The spirits wandered off. Hold on — calling them back.',
  gaveUp: 'No answer from the other side. Scan again, or use the virtual phone.',

  // Not in the table.
  rescan: 'Scan again',
  noCameraBefore: 'No camera? Open',
  noCameraAfter: 'and type the code.',
  tabsLink: 'Open the phone page in a new tab',
  overlayLabel: 'Pair your phone',
  roomLabel: 'Room code',
  qrLabel: 'QR code that opens the phone page for this room',
  ghostTitle: 'Ghost phone',
  ghostHide: 'Hide the ghost phone',
  ghostShow: 'Show the ghost phone',
  hintSteer: 'steer',
  hintShake: 'shake',
  hintAim: 'Mouse aims',

  // Round 2 (requirement 11). Each step reads as one sentence: its name, then the rest.
  steps: [
    { name: 'Scan', does: "the code with your phone's camera." },
    { name: 'Tilt', does: 'the phone in your hand.' },
    { name: 'Done.', does: 'Nothing to install.' },
  ],
  // Step 2 names the motion the layout uses (requirement 13.1). The first one it has wins.
  motionSteps: [
    { motion: 'tilt', name: 'Tilt', does: 'the phone in your hand.' },
    { motion: 'point', name: 'Point', does: 'the phone at the screen.' },
    { motion: 'shake', name: 'Shake', does: 'the phone in your hand.' },
    { motion: 'none', name: 'Move', does: 'the phone.' },
  ],
  stepsLabel: 'Three steps',
  loading: 'Setting the table.',
  qrFailed: ['No code to scan.', 'Type the room code.'],
  droppedNext: 'Keep the phone page open.',
} as const;

/** The address a person can type, without the scheme: `host/kit/pad/`. */
export function typedAddress(origin: string): string {
  return `${origin.replace(/^[a-z]+:\/\//i, '').replace(/\/+$/, '')}/kit/pad/`;
}
