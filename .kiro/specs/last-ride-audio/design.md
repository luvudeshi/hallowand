# Last Ride audio: design

Requirements: `requirements.md`. Issue #62. All code lives in `apps/last-ride/src/audio/`.

## Overview

The synth keeps its effects and gains two new parts:

- **Music**: a 32-bar loop in D minor at 84 beats a minute, written as note tables in a pure file
  (`score.ts`) and played by a look-ahead scheduler (`music.ts`). It follows the race from what the synth
  already hears, so the view needs no new call.
- **The wail**: a ghost "oooh" for the `bump` event. Its shape (pitches, glide, vibrato, length) is drawn
  from a random source by a pure function (`wail.ts`) and played by `ghost.ts`.

The master output gains a gentle compressor. The music has its own bus, set well under the effects.

## Architecture

```
apps/last-ride/src/audio/
├── tones.ts    (pure, existing) engine pitch and level, lantern chimes
├── score.ts    (pure) scale, tempo, chords, note tables, levels, the scheduler maths, the state follower
├── wail.ts     (pure) the wail's shape from a random source, its ranges, the gap rule
├── music.ts    the one music player per page: voices, the look-ahead timer, page visibility
├── ghost.ts    plays one wail into a node
├── render.ts   offline renders of the music and the wail, for checks in a browser only
└── synth.ts    (existing) the Synth; now with the compressor, the music and the wail
```

Pure files import nothing from the DOM and are tested in Node. `music.ts`, `ghost.ts` and `render.ts` use
Web Audio. `render.ts` is not imported by the app, so it is not in the build.

### Signal flow

```
effects ─┐
wail ────┼─> master gain (0.7, or 0 when muted) ─┐
engine ──┘                                       ├─> compressor ─> destination
music voices ─> layer gains ─> duck ─> music bus ┘
```

The music bus skips the master gain so that it can belong to one synth while any synth's `setMuted` mutes it.

## Components and interfaces

### score.ts (pure)

```ts
export type Layer = 'drone' | 'box' | 'organ' | 'pulse' | 'lead' | 'tick';
export type MusicState = 'title' | 'race' | 'last' | 'end';
export interface Note {
  readonly layer: Exclude<Layer, 'drone'>;
  readonly midi: number | null; // null for the unpitched tick
  readonly steps: number;       // length in eighth notes
  readonly velocity: number;    // 0..1
}
export interface PhraseNote { readonly layer: 'box' | 'organ' | 'lead'; readonly midi: number; readonly at: number; readonly seconds: number; readonly velocity: number }

export const BPM = 84;
export const STEPS_PER_BAR = 8;          // eighth notes in 4/4
export const STEP_SECONDS: number;       // 60 / BPM / 2
export const BARS = 32;
export const LOOP_STEPS = BARS * STEPS_PER_BAR;
export const SCALE: readonly number[];   // pitch classes from D: D E F G A Bb C C#
export const DRONE_MIDI: readonly number[];
export const LEVELS: Readonly<Record<MusicState, Readonly<Record<Layer, number>>>>;
export const LAYER_PEAK: Readonly<Record<Layer, number>>;
export const LAYER_VOICES: Readonly<Record<Layer, number>>;
export const MUSIC_LEVEL: number;        // the music bus gain
export const MUSIC_CEILING: number;      // must stay under the master level
export const FINISH_PHRASE: readonly PhraseNote[];
export const GAMEOVER_PHRASE: readonly PhraseNote[];

export function hz(midi: number): number;
export function inScale(midi: number): boolean;
export function notesAt(step: number): readonly Note[];    // any whole step, wraps at the loop point
export function loopNotes(): readonly Note[];              // every note of one loop
export function due(next: number, origin: number, now: number, horizon: number, grace?: number):
  { readonly steps: readonly number[]; readonly next: number };
export function worstCase(state: MusicState): number;      // sum of layer peak x voices x level
export const HOOK_BAR = 4;                                 // the first bar with the lead
export function jumpTo(bar: number, now: number, lead?: number): { readonly origin: number; readonly next: number };

export type Signal =
  | { readonly kind: 'wake' }
  | { readonly kind: 'engine'; readonly on: boolean }
  | { readonly kind: 'event'; readonly type: string; readonly lap?: number };
export interface Follow { readonly state: MusicState; readonly lastLap: boolean; readonly offSince: number | null; readonly endUntil: number }
export const START: Follow;
export function follow(f: Follow, signal: Signal | null, now: number): Follow;
export function louder(a: MusicState, b: MusicState): MusicState;
```

### wail.ts (pure)

```ts
export interface WailShape {
  readonly seconds: number;        // 0.6..0.9
  readonly baseHz: number;         // start pitch
  readonly peakRatio: number;      // rise to baseHz x peakRatio
  readonly endRatio: number;       // then fall to baseHz x endRatio
  readonly riseShare: number;      // share of the length spent rising
  readonly detune: readonly number[]; // cents, one per voice (2 or 3)
  readonly vibratoHz: number;
  readonly vibratoCents: number;
  readonly formants: readonly [number, number]; // band-pass centres in Hz, an "oo" vowel
  readonly breath: number;         // noise share 0..1
  readonly peak: number;           // 0..1, the wail's gain
}
export const WAIL_RANGES: { readonly [K in Exclude<keyof WailShape, 'detune' | 'formants'>]: readonly [number, number] } & { ... };
export const WAIL_GAP = 0.5;       // seconds
export function wailShape(random: () => number): WailShape;
export function wailAllowed(lastAt: number | null, now: number): boolean;
```

### music.ts

```ts
export interface MusicHandle {
  signal(signal: Signal): void;
  setMuted(muted: boolean): void;
  duck(): void;
}
export interface Voices {
  setLevels(state: MusicState, at: number, smooth: number): void;
  step(step: number, at: number): void;
  phrase(notes: readonly PhraseNote[], at: number): void;
}
export function makeVoices(ctx: BaseAudioContext, out: AudioNode, noise: AudioBuffer): Voices;
export function joinMusic(ctx: AudioContext, out: AudioNode, noise: AudioBuffer, muted: boolean): MusicHandle;
export function musicDebug(): { running: boolean; state: MusicState; steps: number; muted: boolean; rms: number };
```

`joinMusic` keeps one player per page in a module variable. The first synth to wake builds it on its own
context; later synths get a handle to the same player (Req 6.5). Each handle keeps its own `Follow`; the
player plays the loudest state of all handles (`louder`), and the `end` state of any handle wins while it lasts.

The demo is short (a few seconds of title, 20 to 30 s of race), so the player starts the loop at `HOOK_BAR` on wake and jumps back to it on `go`: the theremin hook is heard within about 3 s both times.

The look-ahead timer is one `setInterval` of 50 ms. Each tick calls `due(next, origin, ctx.currentTime, 0.3)`
and schedules every returned step on the audio clock (Req 3.1).

`document.visibilitychange`: hidden fades the bus to 0 and stops the timer; shown restores the bus and the
timer, and `due` skips the steps that are now late (Req 6.4, 3.3).

### ghost.ts

```ts
export function playWail(ctx: BaseAudioContext, out: AudioNode, noise: AudioBuffer, shape: WailShape, at: number): void;
```

Three (or two) sawtooth voices, each detuned, share one frequency glide (base, up to the peak, down to the
end) and one vibrato oscillator on their `detune`. They feed two band-pass filters in parallel at the two
formants, then one envelope. A band-passed noise layer adds breath.

### synth.ts

Unchanged interface. Inside: a `DynamicsCompressorNode` after the master gain; `wake()` joins the music
and sends `wake`; `engine()` sends `engine`; `play()` sends `event` for every sound, ducks the music on
`hit`, `bump` and `boost`, and plays the wail for `bump` (subject to `wailAllowed`). `setMuted` also mutes
the music. `finish` now arpeggiates D major (a lift at the end of a D minor piece), not C major, so it sits
in the key of the music.

## Data models

### The tune

D minor, the raised seventh C sharp allowed. 84 beats a minute, 4/4, eighth-note steps: one bar is 2.86 s
and the loop is 32 bars, about 91 s. A three-lap race of about a minute hears each bar once.

| Phrase | Bars | Chords |
|---|---|---|
| A1 | 1-4 | Dm, Bb, Gm, A |
| A2 | 5-8 | Dm, F, Gm, A (lead) |
| A3 | 9-12 | Bb, Gm, Dm, A |
| A4 | 13-16 | Dm, Bb, A, Dm (lead) |
| B1 | 17-20 | Gm, Dm, E dim, A |
| B2 | 21-24 | Bb, C# dim, Dm, A (lead) |
| B3 | 25-28 | F, Gm, Bb, A |
| B4 | 29-32 | Gm, A, Dm, Dm (lead) |

- **drone**: D2 and A2, held, always on, slowly breathing through a low-pass.
- **box**: a music box arpeggio of the chord in eighth notes, an octave and more above middle C. Section A
  and section B use different patterns; the fourth bar of each phrase thins out.
- **organ**: the chord, held for the bar, soft triangle through a low-pass.
- **pulse**: the chord root low, on every eighth, accents on the beat.
- **lead**: a sine with vibrato and glide, only in the phrases marked (lead).
- **tick**: soft band-passed noise on the off-beats, last lap only.

### Levels

| Layer | title | race | last | end | peak | voices |
|---|---|---|---|---|---|---|
| drone | 0.8 | 0.6 | 0.6 | 0.5 | 0.06 | 2 |
| box | 0.8 | 0.85 | 0.95 | 0 | 0.09 | 3 |
| organ | 0 | 0.6 | 0.7 | 0 | 0.035 | 6 |
| pulse | 0 | 0.7 | 0.9 | 0 | 0.12 | 1 |
| lead | 0.45 | 0.7 | 0.9 | 0 | 0.09 | 2 |
| tick | 0 | 0 | 0.6 | 0 | 0.04 | 1 |

`MUSIC_LEVEL` 0.3 and `MUSIC_CEILING` 0.3, against a master level of 0.7. Voices counts the notes of a
layer that can ring at once (a music box note rings 1 s over 0.36 s steps, the organ overlaps at a bar line).
Stingers play in the `end` state, where only the drone is left.

## Correctness properties

1. For any note of the loop, its pitch class is in the scale and its frequency is between 30 and 2000 Hz. _Validates 1.2_
2. For any bar, its notes start inside the bar, and the loop has 32 bars of 8 steps, two sections that differ. _Validates 1.1_
3. For any whole step `k`, `notesAt(k)` equals `notesAt(k + LOOP_STEPS)` and `notesAt(k mod LOOP_STEPS)`. _Validates 3.2_
4. For any origin, start step and run of window ends that do not go back in time, the steps `due` returns over the run are strictly increasing whole numbers, each step once, with no gap except steps that were already late by more than the grace. _Validates 3.2, 3.3_
5. For any state and layer, the level is within 0..1, and `worstCase(state) x MUSIC_LEVEL` is at most `MUSIC_CEILING`, which is under the master level. _Validates 4.1, 4.2_
6. For any random source, every field of `wailShape` is within `WAIL_RANGES`, it has 2 or 3 voices, and the peak pitch is above the start and the end below it. _Validates 5.1, 5.2_
7. For any sequence of bump times, the wails that `wailAllowed` lets through are at least `WAIL_GAP` apart. _Validates 5.3_
8. For any sequence of signals, `follow` gives a valid state; `title` before the race, `race` after `go`, `last` only after a `lap` of 3 or more, and back to `title` after a countdown. _Validates 2.1-2.8_

## Error handling

- Every Web Audio call in `music.ts`, `ghost.ts` and `synth.ts` sits in a `try`; a failure leaves the
  sound silent and the race running (Req 6.2).
- No audio object exists before `wake()` (Req 6.1). The music player is made inside `wake()`.
- If the music player's context is closed, its timer stops itself.

## Assumptions about other code

- The view calls `engine(speed, top, gas, on)` every frame with `on = screen is racing and the countdown is over`.
- The race emits `lap` with the new lap number (2, then 3) and the race has 3 laps. A different lap count
  would only move the last-lap layer.
- `bump` is emitted once per touch (the race gives a rival a 0.5 s bump timer). The wail gap covers more.

## Testing strategy

- `tests/unit/last-ride-audio.test.ts`: examples. Bar count, sections differ, tempo, the state follower on a
  whole race, the wail ranges for fixed seeds, the gap rule.
- `tests/property/last-ride-audio.property.test.ts`: properties 1 to 8 with fast-check, 200 runs or more each.
- In a browser: an analyser on the music bus (non-zero RMS on the title after the first key, in the race, zero
  when muted), and offline renders of 20 s of title music, race music and one wail (peak, RMS, strongest bands).
