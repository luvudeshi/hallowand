// The background music of Last Ride, written as plain tables. Pure: no Web Audio here, so the notes,
// the levels and the scheduler maths can be tested in Node. music.ts plays what this file says.
//
// The tune is our own: a 32-bar loop in D minor (the raised seventh, C sharp, allowed) at 84 beats a
// minute. Steps are eighth notes. Section A is the theme, section B the variation.

export type Layer = 'drone' | 'box' | 'organ' | 'pulse' | 'lead' | 'tick';
export type MusicState = 'title' | 'race' | 'last' | 'end';

export const LAYERS: readonly Layer[] = ['drone', 'box', 'organ', 'pulse', 'lead', 'tick'];
export const STATES: readonly MusicState[] = ['title', 'race', 'last', 'end'];

export interface Note {
  readonly layer: Exclude<Layer, 'drone'>;
  /** MIDI note number, or null for the unpitched tick. */
  readonly midi: number | null;
  /** Length in steps (eighth notes). */
  readonly steps: number;
  /** 0..1 */
  readonly velocity: number;
}

/** One note of a stinger: a short phrase played once, outside the loop. */
export interface PhraseNote {
  readonly layer: 'box' | 'organ' | 'lead';
  readonly midi: number;
  /** Seconds after the phrase starts. */
  readonly at: number;
  readonly seconds: number;
  readonly velocity: number;
}

export const BPM = 84;
export const STEPS_PER_BAR = 8;
export const STEP_SECONDS = 60 / BPM / 2;
export const BARS = 32;
export const SECTION_BARS = 16;
export const LOOP_STEPS = BARS * STEPS_PER_BAR;

/** Pitch classes counted up from D: D E F G A Bb C C#. */
export const SCALE: readonly number[] = [0, 2, 3, 5, 7, 8, 10, 11];
const D = 2; // pitch class of D, counted from C

/** Held under everything: D2 and A2. */
export const DRONE_MIDI: readonly number[] = [38, 45];

export const MIN_HZ = 30;
export const MAX_HZ = 2000;

export function hz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function inScale(midi: number): boolean {
  const pc = (((Math.round(midi) - D) % 12) + 12) % 12;
  return SCALE.includes(pc);
}

// ---------- chords ----------

interface Chord {
  /** The triad, around middle C (organ). */
  readonly tones: readonly [number, number, number];
  /** The root, low (pulse). */
  readonly root: number;
}

const CHORDS = {
  Dm: { tones: [62, 65, 69], root: 50 },
  Bb: { tones: [58, 62, 65], root: 46 },
  Gm: { tones: [55, 58, 62], root: 43 },
  A: { tones: [57, 61, 64], root: 45 },
  F: { tones: [53, 57, 60], root: 41 },
  Edim: { tones: [52, 55, 58], root: 40 },
  Csdim: { tones: [61, 64, 67], root: 49 },
} as const satisfies Record<string, Chord>;

type ChordName = keyof typeof CHORDS;

/** Four bars a phrase, four phrases a section. */
const PROGRESSION: readonly ChordName[] = [
  // A1, A2 (lead), A3, A4 (lead)
  'Dm', 'Bb', 'Gm', 'A',
  'Dm', 'F', 'Gm', 'A',
  'Bb', 'Gm', 'Dm', 'A',
  'Dm', 'Bb', 'A', 'Dm',
  // B1, B2 (lead), B3, B4 (lead)
  'Gm', 'Dm', 'Edim', 'A',
  'Bb', 'Csdim', 'Dm', 'A',
  'F', 'Gm', 'Bb', 'A',
  'Gm', 'A', 'Dm', 'Dm',
];

export function chordOf(bar: number): { readonly tones: readonly number[]; readonly root: number } {
  const name = PROGRESSION[((bar % BARS) + BARS) % BARS] ?? 'Dm';
  return CHORDS[name];
}

// ---------- music box ----------

// Indexes into [low, middle, high, low an octave up]; -1 is a rest.
const BOX_A = [0, 1, 2, 3, 2, 1, 2, 1];
const BOX_A_THIN = [0, 2, 3, -1, 2, -1, -1, -1];
const BOX_B = [2, -1, 3, 2, 1, -1, 0, 1];
const BOX_B_THIN = [3, -1, -1, 2, -1, 1, -1, -1];

function boxPattern(bar: number): readonly number[] {
  const b = bar % BARS;
  const thin = b % 4 === 3;
  if (b < SECTION_BARS) return thin ? BOX_A_THIN : BOX_A;
  return thin ? BOX_B_THIN : BOX_B;
}

function boxTones(bar: number): readonly number[] {
  const { tones } = chordOf(bar);
  // Lift by octaves until the lowest note is G4 or above, so the box stays in one register.
  let up = 0;
  const low = tones[0] ?? 62;
  while (low + up < 67) up += 12;
  const t = tones.map((n) => n + up);
  return [t[0] ?? 74, t[1] ?? 77, t[2] ?? 81, (t[0] ?? 74) + 12];
}

// ---------- the lead (a theremin, now and then) ----------

type LeadBar = readonly (readonly [step: number, midi: number, steps: number])[];

/** Bar index (0-based) to its lead notes. Only the phrases marked (lead) have any. */
const LEAD: Readonly<Record<number, LeadBar>> = {
  4: [[0, 69, 3], [3, 65, 1], [4, 74, 4]],
  5: [[0, 72, 4], [4, 69, 2], [6, 65, 2]],
  6: [[0, 70, 3], [3, 69, 1], [4, 67, 4]],
  7: [[0, 64, 2], [2, 73, 2], [4, 69, 4]],
  12: [[0, 74, 2], [2, 77, 2], [4, 76, 3], [7, 74, 1]],
  13: [[0, 74, 4], [4, 70, 4]],
  14: [[0, 73, 3], [3, 76, 1], [4, 69, 4]],
  15: [[0, 74, 8]],
  20: [[0, 77, 4], [4, 74, 2], [6, 70, 2]],
  21: [[0, 67, 2], [2, 76, 2], [4, 73, 4]],
  22: [[0, 74, 3], [3, 65, 1], [4, 69, 4]],
  23: [[0, 76, 4], [4, 73, 4]],
  28: [[0, 67, 2], [2, 70, 2], [4, 74, 4]],
  29: [[0, 73, 2], [2, 76, 2], [4, 81, 4]],
  30: [[0, 77, 4], [4, 76, 2], [6, 74, 2]],
  31: [[0, 69, 4], [4, 74, 4]],
};

// ---------- notes at a step ----------

function wrapStep(step: number): number {
  const k = Number.isFinite(step) ? Math.floor(step) : 0;
  return ((k % LOOP_STEPS) + LOOP_STEPS) % LOOP_STEPS;
}

function build(k: number): readonly Note[] {
  const bar = Math.floor(k / STEPS_PER_BAR);
  const s = k % STEPS_PER_BAR;
  const notes: Note[] = [];
  const chord = chordOf(bar);

  const idx = boxPattern(bar)[s] ?? -1;
  if (idx >= 0) {
    notes.push({ layer: 'box', midi: boxTones(bar)[idx] ?? 74, steps: 3, velocity: s === 0 ? 1 : s === 4 ? 0.85 : 0.7 });
  }

  if (s === 0) {
    for (const t of chord.tones) notes.push({ layer: 'organ', midi: t, steps: STEPS_PER_BAR, velocity: 0.9 });
  }

  notes.push({ layer: 'pulse', midi: chord.root, steps: 1, velocity: s % 4 === 0 ? 1 : s % 2 === 0 ? 0.6 : 0.4 });

  for (const [at, midi, steps] of LEAD[bar] ?? []) {
    if (at === s) notes.push({ layer: 'lead', midi, steps, velocity: 0.9 });
  }

  if (s % 2 === 1) notes.push({ layer: 'tick', midi: null, steps: 1, velocity: s === 3 || s === 7 ? 0.8 : 0.5 });

  return notes;
}

const TABLE: readonly (readonly Note[])[] = Array.from({ length: LOOP_STEPS }, (_, k) => build(k));

/** The notes that start at a step. Any whole step works; it wraps at the loop point. */
export function notesAt(step: number): readonly Note[] {
  return TABLE[wrapStep(step)] ?? [];
}

/** Every note of one pass of the loop. */
export function loopNotes(): readonly Note[] {
  return TABLE.flat();
}

/** True if bar `a` and bar `b` of the loop have different music box notes. */
export function barsDiffer(a: number, b: number): boolean {
  const box = (bar: number): string =>
    JSON.stringify(Array.from({ length: STEPS_PER_BAR }, (_, s) => notesAt(bar * STEPS_PER_BAR + s).filter((n) => n.layer === 'box')));
  return box(a) !== box(b);
}

// ---------- the look-ahead scheduler ----------

/** Most steps one call may hand out, so a wild clock can never flood the graph. */
export const MAX_DUE = 64;

/**
 * The steps to schedule now. Step `k` sounds at `origin + k * STEP_SECONDS`. Hands out every step from
 * `next` whose time is before `now + horizon`, but skips steps already later than `grace` (Req 3.3).
 * Returns the steps in order and the next step to ask for.
 */
export function due(
  next: number,
  origin: number,
  now: number,
  horizon: number,
  grace: number = STEP_SECONDS / 2,
): { readonly steps: readonly number[]; readonly next: number } {
  const start = Number.isFinite(next) ? Math.max(0, Math.floor(next)) : 0;
  if (![origin, now, horizon, grace].every(Number.isFinite)) return { steps: [], next: start };
  let k = start;
  const late = Math.ceil((now - grace - origin) / STEP_SECONDS);
  if (k < late) k = late;
  const steps: number[] = [];
  while (origin + k * STEP_SECONDS < now + horizon && steps.length < MAX_DUE) {
    steps.push(k);
    k += 1;
  }
  return { steps, next: k };
}

/** The bar the music starts from on wake and jumps to on "go": the first phrase with the theremin, so the hook comes at once. */
export const HOOK_BAR = 4;

/** Where to put the loop so that bar `bar` starts `lead` seconds after `now`. */
export function jumpTo(bar: number, now: number, lead = 0.1): { readonly origin: number; readonly next: number } {
  const b = Number.isFinite(bar) ? ((Math.floor(bar) % BARS) + BARS) % BARS : 0;
  const next = b * STEPS_PER_BAR;
  const t = Number.isFinite(now) ? now : 0;
  return { origin: t + lead - next * STEP_SECONDS, next };
}

// ---------- levels ----------

export const LEVELS: Readonly<Record<MusicState, Readonly<Record<Layer, number>>>> = {
  title: { drone: 0.8, box: 0.8, organ: 0, pulse: 0, lead: 0.45, tick: 0 },
  race: { drone: 0.6, box: 0.85, organ: 0.6, pulse: 0.7, lead: 0.7, tick: 0 },
  last: { drone: 0.6, box: 0.95, organ: 0.7, pulse: 0.9, lead: 0.9, tick: 0.6 },
  end: { drone: 0.5, box: 0, organ: 0, pulse: 0, lead: 0, tick: 0 },
};

/** The gain of one voice of a layer at velocity 1, before the layer level. */
export const LAYER_PEAK: Readonly<Record<Layer, number>> = {
  drone: 0.06,
  box: 0.09,
  organ: 0.035,
  pulse: 0.12,
  lead: 0.09,
  tick: 0.04,
};

/** How many notes of a layer can ring at once. */
export const LAYER_VOICES: Readonly<Record<Layer, number>> = {
  drone: 2,
  box: 3,
  organ: 6,
  pulse: 1,
  lead: 2,
  tick: 1,
};

/** The music bus gain. Measured at 0.3 the music peaked near 0.05, under the engine; 0.6 lets it be heard in a race. */
export const MUSIC_LEVEL = 0.6;
/** The loudest the music may get at its output. The master level of the effects is 0.7. */
export const MUSIC_CEILING = 0.6;

/** The loudest a stinger can get: every note summed, as if all rang at once. */
export function phraseWorst(phrase: readonly PhraseNote[]): number {
  return phrase.reduce((sum, n) => sum + LAYER_PEAK[n.layer] * n.velocity, 0);
}

/** An upper bound on the summed music before the bus, in a state: every voice at full peak. */
export function worstCase(state: MusicState): number {
  const loop = LAYERS.reduce((sum, layer) => sum + LAYER_PEAK[layer] * LAYER_VOICES[layer] * LEVELS[state][layer], 0);
  return state === 'end' ? loop + Math.max(phraseWorst(FINISH_PHRASE), phraseWorst(GAMEOVER_PHRASE)) : loop;
}

// ---------- stingers ----------

/** On a finish: A major, then a lift to D major, the music box climbing. */
export const FINISH_PHRASE: readonly PhraseNote[] = [
  { layer: 'organ', midi: 57, at: 0, seconds: 1.4, velocity: 0.8 },
  { layer: 'organ', midi: 61, at: 0, seconds: 1.4, velocity: 0.8 },
  { layer: 'organ', midi: 64, at: 0, seconds: 1.4, velocity: 0.8 },
  { layer: 'box', midi: 69, at: 0, seconds: 1, velocity: 0.7 },
  { layer: 'box', midi: 73, at: 0.35, seconds: 1, velocity: 0.7 },
  { layer: 'box', midi: 76, at: 0.7, seconds: 1, velocity: 0.7 },
  { layer: 'organ', midi: 62, at: 1.4, seconds: 3, velocity: 0.8 },
  { layer: 'organ', midi: 66, at: 1.4, seconds: 3, velocity: 0.8 },
  { layer: 'organ', midi: 69, at: 1.4, seconds: 3, velocity: 0.8 },
  { layer: 'box', midi: 74, at: 1.4, seconds: 1.2, velocity: 0.8 },
  { layer: 'box', midi: 78, at: 1.75, seconds: 1.2, velocity: 0.7 },
  { layer: 'box', midi: 81, at: 2.1, seconds: 1.2, velocity: 0.7 },
  { layer: 'box', midi: 86, at: 2.45, seconds: 2, velocity: 0.6 },
  { layer: 'lead', midi: 74, at: 1.4, seconds: 2.6, velocity: 0.6 },
];

/** On a game over: the music box falls to C sharp, then a low D minor. */
export const GAMEOVER_PHRASE: readonly PhraseNote[] = [
  { layer: 'organ', midi: 55, at: 0, seconds: 1.6, velocity: 0.8 },
  { layer: 'organ', midi: 58, at: 0, seconds: 1.6, velocity: 0.8 },
  { layer: 'organ', midi: 62, at: 0, seconds: 1.6, velocity: 0.8 },
  { layer: 'box', midi: 74, at: 0, seconds: 1, velocity: 0.8 },
  { layer: 'box', midi: 70, at: 0.4, seconds: 1, velocity: 0.7 },
  { layer: 'box', midi: 67, at: 0.8, seconds: 1, velocity: 0.7 },
  { layer: 'box', midi: 64, at: 1.2, seconds: 1, velocity: 0.7 },
  { layer: 'box', midi: 61, at: 1.6, seconds: 1.4, velocity: 0.7 },
  { layer: 'organ', midi: 50, at: 1.6, seconds: 3, velocity: 0.8 },
  { layer: 'organ', midi: 53, at: 1.6, seconds: 3, velocity: 0.8 },
  { layer: 'organ', midi: 57, at: 1.6, seconds: 3, velocity: 0.8 },
  { layer: 'lead', midi: 62, at: 1.6, seconds: 2.4, velocity: 0.6 },
];

/** How long the end state lasts after a stinger starts, before the title music comes back. */
export const STINGER_SECONDS = 5;

// ---------- following the race ----------

export type Signal =
  | { readonly kind: 'wake' }
  | { readonly kind: 'engine'; readonly on: boolean }
  | { readonly kind: 'event'; readonly type: string; readonly lap?: number };

export interface Follow {
  readonly state: MusicState;
  /** A lap of 3 or more has been seen since the last countdown. */
  readonly lastLap: boolean;
  /** When the engine was last switched off during the race, or null. */
  readonly offSince: number | null;
  /** When the end state is over. */
  readonly endUntil: number;
}

export const LAST_LAP = 3;
/** How long the engine must be off during the race before the music falls back to the title. */
export const PAUSE_SECONDS = 1.5;

export const START: Follow = { state: 'title', lastLap: false, offSince: null, endUntil: 0 };

function racing(f: Follow): MusicState {
  return f.lastLap ? 'last' : 'race';
}

/** The music state after a signal at audio time `now`. Pass null just to let time pass. */
export function follow(f: Follow, signal: Signal | null, now: number): Follow {
  let next: Follow = f;
  if (next.state === 'end' && now >= next.endUntil) next = { ...next, state: 'title', offSince: null };
  if (!signal) {
    if ((next.state === 'race' || next.state === 'last') && next.offSince !== null && now - next.offSince > PAUSE_SECONDS) {
      return { ...next, state: 'title', offSince: null };
    }
    return next;
  }
  switch (signal.kind) {
    case 'wake':
      return next;
    case 'engine':
      if (next.state === 'end') return next;
      if (signal.on) return { ...next, state: next.state === 'title' ? racing(next) : next.state, offSince: null };
      if (next.state === 'title') return next.offSince === null ? next : { ...next, offSince: null };
      if (next.offSince === null) return { ...next, offSince: now };
      if (now - next.offSince > PAUSE_SECONDS) return { ...next, state: 'title', offSince: null };
      return next;
    case 'event':
      switch (signal.type) {
        case 'countdown':
          return { state: 'title', lastLap: false, offSince: null, endUntil: 0 };
        case 'go':
          return { state: 'race', lastLap: false, offSince: null, endUntil: 0 };
        case 'lap': {
          const lap = signal.lap ?? 0;
          if (!(Number.isFinite(lap) && lap >= LAST_LAP)) return next;
          const lastLap = { ...next, lastLap: true };
          return next.state === 'race' ? { ...lastLap, state: 'last' } : lastLap;
        }
        case 'finish':
        case 'gameover':
          return { state: 'end', lastLap: false, offSince: null, endUntil: now + STINGER_SECONDS };
        default:
          return next;
      }
  }
}

const RANK: Readonly<Record<MusicState, number>> = { title: 0, race: 1, last: 2, end: 3 };

/** Of two states, the one that should win when two synths share the music. */
export function louder(a: MusicState, b: MusicState): MusicState {
  return RANK[b] > RANK[a] ? b : a;
}
