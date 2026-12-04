// Every string a person reads on the phone page. Pure.
// The first block is the voice table in .kiro/steering/design.md, word for word.
// The second block has no line in that table; it is written in the same voice.

export const COPY = {
  // From the voice table.
  tap: 'Tap to let the spirits feel your hand.',
  tapNote: '(this lets the page read motion)',
  connected: 'It moves.',
  dropped: 'The spirits wandered off. Hold on — calling them back.',
  gaveUp: 'No answer from the other side. Scan again, or use the virtual phone.',
  noMotion: 'This phone keeps its secrets. Motion is switched off in its settings — you can still tap.',
  wrongCode: 'No table by that name. Check the five letters under the code.',

  // Not in the voice table.
  codeTitle: 'Find your table.',
  codeLabel: 'The five letters under the code',
  codeButton: 'Join the table',
  waiting: 'Finding your table.',
  // The steps of the way in, one at a time under the title.
  knock: 'Knocking.',
  knockAgain: 'Knocking again.',
  heard: 'The table hears you.',
  ended: 'The table has gone quiet. Scan again to sit back down.',
  retry: 'Call them again',
  table: 'Table',
  hold: 'hold',
  tapMode: 'tap',
} as const;
