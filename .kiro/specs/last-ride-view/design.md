# Last Ride view: design

Requirements: `requirements.md`. Code lives in `apps/last-ride/src/view/`, `apps/last-ride/src/audio/`,
`apps/last-ride/src/main.ts` and `apps/last-ride/index.html`.

## Overview

The view is a thin shell around two pure layers it does not own: the driving logic (#6) and the race layer
(#16). Each frame it asks the race to step, turns the new race state into its own **snapshot**, and draws
that snapshot on one Canvas 2D. Everything that is maths (where a road segment lands on screen, where a HUD
plaque sits, what the keys mean, how many steps a frame owes) is a pure function in its own file, tested in
Node. Everything that touches the canvas, the DOM, Web Audio or `planchette` is a thin file beside it.

Design read: a kart race HUD and scene for a first-time judge with three minutes, in a candle-lit, gothic
storybook language. First reflex rejected: neon purple and green "spooky arcade". Second reflex rejected:
flat orange and black clip-art. What is left: aubergine night lit by small warm flames, bone-coloured line
work, one spectral accent for magic (wisps, tier 3 sparks, the player's marker). Dials: variance 6,
motion 6, density 7 (a race HUD is dense by nature; the plaques keep it calm).

## Architecture

```
apps/last-ride/
├── index.html               canvas, overlay roots, live region
├── README.md
└── src/
    ├── main.ts              boot: styles, fonts, startApp()
    ├── audio/
    │   ├── tones.ts         pure: engine pitch and gain, chime notes
    │   └── synth.ts         Web Audio graph, created on first input
    └── view/
        ├── logic.ts         THE ADAPTER: only file that imports ../logic and ../race
        ├── ride.ts          pure: the view's own types (RideSnapshot, RideEvent, RideInput, RideStanding)
        ├── palette.ts       pure: token mirror, mix(), alpha()
        ├── rand.ts          pure: hash for scenery placement
        ├── viewport.ts      pure: canvas backing size from CSS size and pixel ratio
        ├── projection.ts    pure: camera, road strip, sprite boxes, fog
        ├── roadside.ts      pure: lap sections and roadside scenery rule
        ├── hud.ts           pure: HUD text formats and plaque layout
        ├── input.ts         pure: key map, pad reducer, merging into a RideInput
        ├── loop.ts          pure: fixed-step accumulator
        ├── screens.ts       pure: title / countdown / racing / paused / finished / over
        ├── records.ts       pure: best time and best score
        ├── effects.ts       pure: shake, spark colours, boost glow, sky traffic timing
        ├── blend.ts         pure: the snapshot between two race steps
        ├── readouts.ts      pure: the pad layout, the read-outs and their patches
        ├── art-kit.ts       canvas: shared brushes (poly, oval, glow, flame, pumpkin, lantern)
        ├── art-scenery.ts   canvas: roadside pieces, obstacles, arch, candles
        ├── art-racers.ts    canvas: coffin kart, ghost driver, seven rivals
        ├── sprites.ts       canvas: bitmap cache for every piece of static art
        ├── draw-sky.ts      canvas: sky, moon, bats, witch, horizon layers, fog bands
        ├── draw-road.ts     canvas: road strip, kerbs, headlights, lap line
        ├── draw-hud.ts      canvas: plaques, meters, countdown, cobwebs
        ├── renderer.ts      canvas: one frame from a snapshot
        ├── overlays.ts      DOM: title, pause, finish and game over screens
        ├── phone.ts         planchette: connect(), pad events, display, vibrate
        ├── app.ts           runtime: state, loop, events, storage
        └── last-ride.css    page and overlay styles (tokens only)
```

Imports point one way: pure files import only other pure files; canvas files import pure files; `app.ts`
imports everything; nothing imports `app.ts` except `main.ts`.

### One frame

1. `requestAnimationFrame` gives a time. `advance()` (loop.ts) turns the frame's length into 0 to 5 fixed
   steps and a blend factor.
2. For each step: `mergeInput()` builds a `RideInput` from keys and pad, `stepRide()` (adapter) steps the
   race and returns the new snapshot and its events, and `app.ts` hands each event to sound, vibration, the
   live region and `reduceScreen()`.
3. `renderer.ts` draws the blended snapshot: sky, horizon, road, roadside and racers far to near, kart,
   effects, HUD.
4. At most 10 times a second `phone.ts` sends the changed read-outs to the pad.

### The adapter and the snapshot

The view never reads a `RaceState` directly, so a rename in the logic or the race layer costs one edit.
`logic.ts` exports:

```ts
export const LAP_LENGTH = 550;                                           // metres: three laps take about a minute
export interface Ride { readonly snapshot: RideSnapshot; readonly events: readonly RideEvent[]; readonly raw: unknown }
export function newRide(seed: number): Ride;                             // createRace(seed, { lapLength: LAP_LENGTH })
export function stepRide(ride: Ride, input: RideInput, dt: number): Ride; // stepRace with { steer, gas, brake, shake }
export function standingsOf(ride: Ride): RideStanding[];                 // the results table, in place order
export function roadCurvature(seed: number, distance: number): number;   // logic's curvatureAt
export const ROAD: { halfWidth: number; laneWidth: number; lanes: number; topSpeed: number; lives: number };
```

How the adapter maps a `RaceState`:

- Events come from `RaceState.events` (never `game.events`). `drift-end`, `boost-end` and `dnf` are dropped;
  the snapshot already says the same thing. A new race already holds `countdown 3`, and `app.ts` handles
  the events of a new ride as it does those of a step.
- `speed` is `displaySpeed` (higher in a burst). `gameOver` is `dnf` or the game's own flag.
- Each rival keeps its `id`, `name`, `z` and `x`. Its `kind` becomes the view's character (`pumpkin`
  becomes `pumpkin-head`). The renderer draws it `z - distance` metres ahead of the kart.
- `boost: true` in a `RideInput` becomes `shake: true` for that one step. The race's optional `drift` flag
  is not used: a hard turn with the gas held drifts by itself.
- `standingsOf` wraps `standings(state)`: the row whose racer is `'player'` is marked `player`.

## Components and interfaces

### ride.ts (pure types)

```ts
export type RacerCharacter = 'ghost' | 'witch' | 'skeleton' | 'pumpkin-head' | 'vampire' | 'mummy' | 'scarecrow' | 'reaper';
export type ObstacleKind = 'pumpkin' | 'headstone' | 'ghost' | 'lantern';
export interface RideObstacle { id: number; kind: ObstacleKind; z: number; x: number; spent: boolean }
export interface RideRival { id: number; character: RacerCharacter; name: string; z: number; x: number }
export interface RideStanding { place: number; name: string; player: boolean; time: number | null }  // null: still riding
export interface RideSnapshot {
  seed: number;
  time: number;            // race clock, seconds
  distance: number;        // metres driven
  x: number;               // metres from the road centre
  speed: number;           // m/s, the speed to show (the race's displaySpeed)
  maxSpeed: number;
  steer: number;           // -1..1, last input, for the lean
  lives: number; lanterns: number; score: number;
  invulnerable: number; offroad: boolean; gameOver: boolean;
  obstacles: readonly RideObstacle[];
  rivals: readonly RideRival[];
  position: number; racers: number;
  lap: number; laps: number; lapLength: number;
  countdown: number;       // seconds until go, 0 once racing
  drifting: boolean; driftDir: -1 | 0 | 1;
  boostCharge: number;     // 0..1
  boostTier: 0 | 1 | 2 | 3;
  boosting: boolean;       // a burst is active
  finished: boolean; finishTime: number; finishPlace: number;
}
export type RideEvent =
  | { type: 'hit' } | { type: 'lantern'; lanterns: number } | { type: 'offroad' } | { type: 'gameover' }
  | { type: 'countdown'; count: number } | { type: 'go' }
  | { type: 'overtake' } | { type: 'overtaken' } | { type: 'drift-start' }
  | { type: 'charge'; tier: number }   // the boost meter reached a tier
  | { type: 'bump' }                   // a rival's kart touched ours
  | { type: 'boost'; tier: number } | { type: 'lap'; lap: number }
  | { type: 'candle'; lives: number; atLap: boolean }   // one candle relit (race Req 15.4)
  | { type: 'finish'; place: number; time: number };
export interface RideInput { steer: number; gas: boolean; brake: boolean; boost: boolean }
```

### projection.ts (pure)

World units are the logic's: metres along the road (`z`), metres from the road centre (`x`). The camera
sits `KART_DEPTH` metres behind the kart at height `CAMERA_HEIGHT`, and follows `CAMERA_FOLLOW` of the
kart's sideways position.

```ts
export interface Viewport { width: number; height: number }          // CSS pixels
export interface Camera { x: number; z: number; height: number; focal: number; horizonY: number; centreX: number }
export function makeCamera(view: Viewport, kartX: number, distance: number): Camera;
export function scaleAt(camera: Camera, depth: number): number;         // px per metre at `depth` metres ahead
export function screenY(camera: Camera, depth: number, height?: number): number;
export function fogAt(depth: number): number;                           // 0 clear .. 1 gone
export interface RoadSlice { index: number; z: number; depth: number; offset: number; x: number; y: number; halfWidth: number; scale: number; fog: number }
export function projectRoad(camera: Camera, curvature: (z: number) => number, roadHalfWidth: number): RoadSlice[]; // near to far
export function offsetAt(slices: readonly RoadSlice[], depth: number): number;   // sideways metres of the bend at a depth
export function centreAt(camera: Camera, slices: readonly RoadSlice[], depth: number): number;   // road centre x on screen at a depth
export interface SpriteBox { x: number; y: number; width: number; height: number; scale: number; fog: number; depth: number }
export function spriteBox(camera: Camera, slices: readonly RoadSlice[], z: number, x: number, widthM: number, heightM: number, liftM?: number): SpriteBox | null;
```

`projectRoad` walks world-fixed slice lines every `SEGMENT_LENGTH` metres from `NEAR` to `DRAW_DISTANCE`,
integrating the bend twice: `slope += curvature(z) * CURVE_VISUAL * ds; offset += slope * ds`. Screen
values: `y = horizonY + height * focal / depth`, `halfWidth = roadHalfWidth * focal / depth`,
`x = centreX + (offset - camera.x) * focal / depth`.

### roadside.ts (pure)

```ts
export type Section = 'graveyard' | 'pumpkin-field' | 'dead-forest' | 'mansion-gates';
export type SceneryKind = 'headstone' | 'cross' | 'fence' | 'crypt' | 'pumpkin-pile' | 'scarecrow' | 'corn'
  | 'tree' | 'lantern-tree' | 'wisp' | 'gate-pillar' | 'hedge' | 'candle-post' | 'kerb-pumpkin';
export interface SceneryItem { kind: SceneryKind; x: number; size: number; flip: boolean; variant: number }
export function sectionAt(z: number, lapLength: number): Section;
export function sceneryAt(sliceIndex: number, lapLength: number, roadHalfWidth: number): SceneryItem[];
export function lapLineAhead(cameraZ: number, lapLength: number, drawDistance: number): number | null;
```

### hud.ts (pure)

```ts
export function ordinal(n: number): string;                 // 1 → "1st"
export function formatTime(seconds: number): string;        // "1:07.42"
export function formatSpeed(metresPerSecond: number): string;
export function formatLap(lap: number, laps: number): string;
export function formatCount(n: number): string;
export function formatDistance(metres: number): string;     // "1240 m", for the game over line
export interface Box { x: number; y: number; w: number; h: number }
export interface HudLayout {
  scale: number; labelPx: number; valuePx: number; bigPx: number; pad: number;
  place: Box; lap: Box; timer: Box; lives: Box; lanterns: Box; speed: Box; boost: Box; progress: Box;
  candles: Box[]; boostTiers: Box[];
}
export function layoutHud(view: Viewport, lives?: number): HudLayout;
export function plaques(layout: HudLayout): Box[];
export function textWidth(text: string, px: number, mono: boolean): number;   // upper estimate
export function fitPx(text: string, px: number, maxWidth: number, mono: boolean, minPx: number): number;
export function progressMarks(snapshot: RideSnapshot, strip: Box): { x: number; player: boolean }[];
```

### input.ts (pure)

```ts
export interface Keys { left: boolean; right: boolean; gas: boolean; brake: boolean }
export type KeyCommand = keyof Keys | 'boost' | 'boost-space' | 'pause' | 'start' | 'restart' | 'mute';  // KeyR is 'restart'
export function commandFor(code: string): KeyCommand | null;
export function applyKey(keys: Keys, code: string, down: boolean): Keys;
export function easeSteer(current: number, keys: Keys, dt: number): number;
export interface PadInput { steer: number; gas: boolean; brake: boolean }
export type PadSignal = { type: 'tilt'; steer: number } | { type: 'zone'; id: string; phase: 'down' | 'up' | 'tap' } | { type: 'status'; status: string };
export function reducePad(pad: PadInput, signal: PadSignal): PadInput;
export function mergeInput(keySteer: number, keys: Keys, pad: PadInput | null, boost: boolean): RideInput;
```

### loop.ts, screens.ts, records.ts, effects.ts, blend.ts, viewport.ts, palette.ts (pure)

```ts
export const STEP = 1 / 60; export const MAX_STEPS = 5;
export function advance(carry: number, frameSeconds: number): { steps: number; carry: number; blend: number };

export type Screen = 'title' | 'racing' | 'paused' | 'finished' | 'over';
export type ScreenAction = 'start' | 'restart' | 'pause' | 'resume' | 'toggle-pause' | 'blur' | 'finish' | 'gameover';
export const END_HOLD = 0.8;   // seconds an end screen ignores start and ride again
export function reduceScreen(screen: Screen, action: ScreenAction, sinceShown?: number): Screen;
export function startsNewRace(before: Screen, after: Screen, action?: ScreenAction): boolean;

export function blendRide(prev: RideSnapshot, next: RideSnapshot, t: number): RideSnapshot;
export function boostGlow(current: number, boosting: boolean, dt: number): number;   // 0..1, eased

export interface Records { bestTime: number | null; bestScore: number }
export function parseRecords(raw: string | null): Records;
export function withFinish(records: Records, time: number): Records;
export function withScore(records: Records, score: number): Records;

export function shakeOffset(time: number, strength: number, reduced: boolean): { x: number; y: number };
export function sparkTint(tier: number): 'bone' | 'ember' | 'spectral';
export function ease(current: number, target: number, rate: number, dt: number): number;
export function skyTraffic(time: number, reduced: boolean): { bats: { u: number; v: number; flap: number }[]; witch: { u: number; v: number } | null };
export function parallax(scroll: number, rate: number, tile: number, reduced: boolean): number;

export function canvasSize(cssWidth: number, cssHeight: number, pixelRatio: number): { width: number; height: number; ratio: number };

export function mix(a: string, b: string, t: number): string;      // '#rrggbb'
export function alpha(hex: string, a: number): string;             // 'rgba(r, g, b, a)'
```

### audio/tones.ts (pure) and audio/synth.ts

```ts
export function engineHz(speed: number, topSpeed: number): number;      // ENGINE_MIN_HZ..ENGINE_MAX_HZ
export function engineLevel(speed: number, topSpeed: number, gas: boolean): number;  // 0..1
export function chimeHz(lanterns: number): number;

export interface Synth { wake(): void; readonly muted: boolean; setMuted(muted: boolean): void;
  engine(speed: number, topSpeed: number, gas: boolean, on: boolean): void; play(sound: Sound): void }
export function createSynth(): Synth;
```

`Sound` has the same members as `RideEvent`, so `app.ts` passes each event straight to `play`. `wake()` is
called from the first key, pointer or pad zone press. Until then no `AudioContext` exists. The engine is two
saws and a sub square through a low-pass filter; every one-shot is a short tone or a burst of filtered noise.

### readouts.ts (pure) and phone.ts

```ts
// readouts.ts
export const RIDE_LAYOUT: PadLayout;
export interface Readouts { place: string; lap: string; speed: string; boost: number; status: string }  // "3rd of 8", "Lap 2 / 3", "142 km/h", 0..1
export function statusLine(screen: Screen, snapshot: RideSnapshot): string;
export function readoutsOf(snapshot: RideSnapshot, screen: Screen): Readouts;
export function readoutPatch(prev: Readouts | null, next: Readouts): DisplayPatch | null;

// phone.ts: the only file that calls the kit
export type PhoneEvent = 'connected' | 'reconnecting' | 'closed' | 'failed';
export interface PhoneHandlers { status(event: PhoneEvent): void; gas(): void; shake(): void }
export interface Phone { summon(): void; readonly input: PadInput | null; readonly connected: boolean; readonly asking: boolean;
  show(readouts: Readouts): void; vibrate(pattern: number | number[]): void; recenter(): void }
export function makePhone(mount: HTMLElement, handlers: PhoneHandlers): Phone;
```

### overlays.ts, app.ts and the page

- `index.html` holds one canvas, a polite live region, the in-race bar ("Pause P", "Ride again R"), four
  panels (title, paused, finished, over), the pairing layer `#pairing` and the button "Drive with the
  keyboard instead". `last-ride.css` styles them from the tokens only. Panels sit on the left over a scrim
  that fades to clear, so the kart and the road stay in view.
- `overlays.ts` finds those elements and exposes `show(screen)`, `setResult`, `setOver`, `setSound`,
  `setPhone`, `setPairing` and `say`. It returns `null` if the page is missing a piece, and `app.ts` then
  stops with one warning. Buttons give up the focus after a click, so Space and Enter go back to the game.
- **Pairing flow.** The title offers "Start the race" (keyboard, never touches the kit) and "Summon your
  phone". Summon calls `connect()` with `mount = #pairing`. The kit draws its pairing screen, its ghost
  phone and its notices inside that layer. The layer lets pointer events through where it is empty, and the
  view's own "Drive with the keyboard instead" button sits above it while it is asking. After the phone
  connects the layer stays up (it holds the ghost phone) and the summon button is hidden.
- **Ride again.** `restart()` in `app.ts` sends the `restart` action: key R, the in-race bar, the pause
  screen and both end screens. End screens ignore it for `END_HOLD` seconds.
- **Keys.** One `keydown` and one `keyup` listener on `window`, in the bubble phase. The kit's ghost phone
  listens in the capture phase and calls `preventDefault()` on the keys it takes, so the view runs after
  it and skips any press with `defaultPrevented`. Releases always count. Enter and Space are left alone
  when a button has the focus or the pairing screen is up. Space and Shift spend the boost.
- **A dropped phone.** On `reconnecting` the race pauses and the kit shows its own notice. On `closed` the
  pad and its handlers are kept, the pairing layer comes back (the kit's screen there offers "Scan
  again"), and the view's keyboard button sits above it.
- **Recentre.** `phone.recenter()` is called on the `go` event.
- **Ghost phone place.** `.ride__pairing` sets `--pl-ghost-right` and `--pl-ghost-bottom` from the HUD
  scale `min(100vw / 1280, 100vh / 720)`: 20 and 120 design pixels, just above the speed plaque.
- **The arch.** The bone arch stands 14 m past each lap line (`ARCH_AHEAD`), so on the grid it frames the
  road ahead instead of sitting on the kart. Floating candles hang between the line and the arch.

## Data models

- `RideSnapshot`, `RideEvent`, `RideInput`: above.
- Stored records: `localStorage['planchette.last-ride.records']` holds `{"bestTime": number | null, "bestScore": number}`.
- Stored sound choice: `localStorage['planchette.last-ride.muted']` holds `"1"` or `"0"`.
- View constants (`projection.ts`): `SEGMENT_LENGTH 2 m`, `DRAW_DISTANCE 170 m`, `NEAR 2.5 m`,
  `KART_DEPTH 7.5 m`, `CAMERA_HEIGHT 2.6 m`, `CAMERA_FOLLOW 0.8`, `CURVE_VISUAL 0.01`, `FOG_START 36 m`,
  `FOG_FULL 165 m`, horizon at 42 percent of the height. Focal length in pixels:
  `max(0.62 * min(width, 2.1 * height), 0.73 * height)`.
- Race length (`logic.ts`): `LAP_LENGTH 550 m`, three laps.
- Palette (`palette.ts`): mirrors `--ink`, `--ink-2`, `--ink-3`, `--bone`, `--bone-dim`, `--ember`,
  `--ember-deep`, `--spectral`, `--blood` from `kit/styles/tokens.css`. Every other colour in the view is
  `mix(tokenA, tokenB, t)` or `alpha(token, a)`.

### Text sizes and contrast

HUD scale `s = min(width / 1280, height / 720)` clamped to 0.375..2.5. Label `max(12, round(18 s))` px, value
`max(12, round(30 s))` px, place badge `max(12, round(60 s))` px. Plaques are `--ink` at 0.82 opacity with a 1 px
`--bone-dim` border at 0.28 opacity. Text pairs: `--bone` on `--ink` 15.85:1, `--bone-dim` on `--ink` 7.52:1, `--ember` on
`--ink` 7.53:1, `--spectral` on `--ink` 15.91:1 (computed from the tokens). `--blood` on `--ink` is 3.96:1, so
blood is never used for text.

## Correctness properties

Each is a fast-check test with `numRuns: 200` or more, in `tests/property/last-ride-view*.property.test.ts`.

- **Property 1: Depth order.** For any viewport, any kart position and any two depths `NEAR ≤ d1 ≤ d2`,
  `screenY(d2) ≤ screenY(d1)` and `scaleAt(d2) ≤ scaleAt(d1)`, and both are finite and positive below the
  horizon. *Validates 1.2.*
- **Property 2: Road strip shape.** For any viewport, any camera and any curvature function bounded by the
  logic's `CURVE_MAX`, `projectRoad` returns slices from near to far whose `y` never increases, whose
  `halfWidth` never increases, whose `depth` strictly increases, and whose every number is finite.
  *Validates 1.1, 1.2, 1.4.*
- **Property 3: The camera follows.** For any straight road, every slice centre is
  `centreX - camera.x * scale`, and moving the kart to the right never moves a slice centre to the right.
  *Validates 1.3.*
- **Property 4: Fog only thickens.** For any depths `d1 ≤ d2`, `0 ≤ fogAt(d1) ≤ fogAt(d2) ≤ 1`.
  *Validates 1.6.*
- **Property 5: Sprite boxes.** For any object ahead of the camera, `spriteBox` returns a box with positive
  size whose bottom edge is on the road line of its depth (minus its lift), and of two objects of the same
  size the further one is never larger. Objects behind `NEAR` or beyond the draw distance return `null`.
  *Validates 2.2, 2.3, 2.4.*
- **Property 6: Scenery rule.** For any slice index and lap length, `sceneryAt` returns the same items
  every time, at most 6 of them, none on the road (`|x| > roadHalfWidth`), and the kinds belong to the
  section that `sectionAt` gives. `sectionAt` depends only on `z mod lapLength`. *Validates 1.8, 1.9.*
- **Property 7: HUD stays on the canvas.** For any viewport of 480 by 270 or more, every plaque from
  `layoutHud` lies inside the canvas, no two plaques overlap, and every candle and boost tier box lies
  inside its plaque. *Validates 3.6.*
- **Property 8: HUD text size.** For any viewport of 1280 by 720 or more, `labelPx ≥ 18` and
  `valuePx ≥ 18`. For any viewport, both are at least 12. *Validates 3.7, 11.3.*
- **Property 9: HUD text fits.** For any numbers, hostile ones included, the formatted strings are never
  empty and never hold `NaN` or `Infinity`, and `fitPx` returns a size at which `textWidth` is within the
  plaque (or the 12 px floor is reached). *Validates 3.8, 3.9.*
- **Property 10: Progress marks.** For any snapshot, `progressMarks` returns one mark per racer, exactly
  one of them the player's, and every mark lies within the strip. *Validates 3.5.*
- **Property 11: Input range.** For any keys, any pad input (hostile numbers included) and any eased steer,
  `mergeInput` returns a finite `steer` in -1..1 and real booleans. With no keys held and no pad, the
  result is neutral. *Validates 5.3, 6.9.*
- **Property 12: Key bookkeeping.** For any sequence of key events, a drive key is held exactly when its
  last event was a press, and codes that are not drive keys change nothing. *Validates 5.1, 5.2.*
- **Property 13: A dropped pad lets go.** For any sequence of pad signals that ends with status
  `reconnecting` or `closed`, the pad input is neutral. *Validates 6.7.*
- **Property 14: Fixed step.** For any sequence of frame lengths (hostile ones included), each `advance`
  returns 0 to `MAX_STEPS` steps, a carry in `0 ≤ carry < STEP`, a blend in 0..1, and never more simulated
  time than frame time plus the carry it was given. *Validates 8.1, 8.2.*
- **Property 15: Canvas size.** For any CSS size and pixel ratio (hostile ones included), `canvasSize`
  returns whole numbers of 1 or more, a ratio in 1..2 or lower when the pixel budget bites, and never more
  pixels than the budget. *Validates 9.2.*
- **Property 16: Records.** `parseRecords` never throws for any string. `withFinish` never raises the best
  time and `withScore` never lowers the best score, for any sequence of results. *Validates 4.7, 4.8.*
- **Property 17: Screens.** For any sequence of actions, the screen is always one of the five; `racing` is
  entered only by `start`, `restart`, `resume` or `toggle-pause`; `finished` and `over` are entered only
  from `racing` or `paused`; `start` on an end screen shown for less than 0.8 s changes nothing; and
  `restart` leads to `racing` and a new race from every screen but the title, where it changes nothing.
  *Validates 4.2, 4.3, 4.9, 4.11.*
- **Property 18: Calm effects.** With reduced motion, `shakeOffset` is exactly zero, `parallax` is exactly
  zero and `skyTraffic` has no moving parts, for any time. Without it, the shake stays within 10 px, the
  parallax offset lies in `0 ≤ offset < tile`, and every bat lies within the unit square. *Validates 1.5, 10.1, 10.3.*
- **Property 19: Engine tone.** For any speed (hostile ones included), `engineHz` lies in its fixed range
  and never falls as speed rises, and `engineLevel` lies in 0..1. *Validates 7.2.*
- **Property 20: Colour maths.** For any two token colours and any `t`, `mix` returns a valid `#rrggbb`,
  with `mix(a, b, 0) = a` and `mix(a, b, 1) = b`; `alpha` always returns an opacity in 0..1. *Validates 11.1.*
- **Property 21: Pad read-outs.** For any two sets of read-outs, the patch holds exactly the ids whose
  values differ, and is `null` when nothing differs. *Validates 6.5.*

Example tests (`tests/unit/last-ride-view.test.ts`) cover the formats with concrete numbers, the layout at
1280 by 720, the key map, the phone layout object, and the adapter (a new ride has 8 racers, a countdown,
and steps without throwing).

Drawing smoke tests (`tests/unit/last-ride-view-draw.test.ts`) run the real renderer in Node against a
stand-in canvas that records nothing but checks every call: every number finite, no negative radius, every
gradient stop in 0..1, every colour a string a browser can read, no empty bitmap. They draw every screen
at three sizes with reduced motion on and off, and a whole race from the grid to the results, frame by
frame. The same file checks `blendRide` (positions lie between the two steps, `t = 1` gives the newer
snapshot, a new race is never blended), the results table (eight rows, the player once, eight different
names) and the R key.

## Assumptions about other people's code

- **Race layer (#16).** Used as its README describes; see "The adapter and the snapshot".
- **`connect()` (#4).** Merged into this branch from `task/4-kit-screen` (PR #35) to type-check against
  it. The phone path type-checks but has not been run in a browser. The view relies on: the pairing
  screen, the ghost phone and the reconnect notice are all added inside `mount`; the pairing screen has no
  close button; `pad.status` is `'connected'` when `connect()` resolves; after `closed` the kit's "Scan
  again" revives the same pad.
- **`boost` meter read-out (#5).** Sent as a number in 0..1, in steps of 0.05.
- **Ghost phone (#4).** It takes the arrow keys, A and D (tilt), Space (shake) and 1 and 2 (brake and gas)
  in the capture phase and marks them with `preventDefault()`. It is 368 px wide in landscape and is
  placed with the `--pl-ghost-*` custom properties on the mount.

## Error handling

- `connect()` is wrapped in `try` and `.catch`. Failure writes one `[planchette]` warning, puts the pairing
  layer away and shows "No phone at the table yet. Arrow keys or WASD will drive." on the title screen.
- If the race ends with `dnf` and no `gameover` event, the adapter adds the `gameover`, so the end screen
  always appears.
- Pad methods (`display`, `vibrate`) are called inside `try`, so a closed pad cannot stop the loop.
- `localStorage` reads and writes are wrapped; `parseRecords` accepts any string.
- Web Audio: if `AudioContext` is missing or `resume()` fails, the synth becomes a no-op.
- Non-finite numbers in a snapshot are treated as 0 by the formatters and the projection.
- A long frame (tab in the background) is clamped by `advance`, and losing focus pauses the race.

## Testing strategy

- Pure files are covered by the properties above and by example tests. No test touches the DOM, the
  network or real timers.
- The renderer and its art are also run in Node by the drawing smoke tests above. That proves a frame
  cannot throw or pass a bad number to the canvas. It does not prove the picture looks right.
- Canvas, DOM, audio and `planchette` files are thin and must still be checked by hand in the browser at
  1280 by 720, 1440 by 810 and 1920 by 1080, with reduced motion on and off, with the keyboard and with the
  ghost phone (task 11.4).
- `npx tsc --noEmit` covers every file, tests included.

## Two players (issue #53, parts 2 and 3)

### Overview

`?players=2` hands the page to `view/duel/start.ts` instead of the one-player app. The one-player files are
read, never changed: the 3D world (`view3d/renderer3d.ts`) is built twice, once per half, and the countdown
and formats come from `view/draw-hud.ts` and `view/hud.ts`. Everything new is in `view/duel/`.

```
app.ts ── wantsTwoPlayers(location.search)? ──► duel/start.ts  startDuel(root)
                                                  │
         ┌───────────── pairing.ts (two columns, two connect() calls, keys) ─────────────┐
         │                                                                                │
   flow.ts (pure: pairing ▸ racing ▸ paused ▸ results)        keys.ts (pure: code ▸ seat, command)
         │                                                                                │
   stepDuel(duel, [in0, in1], STEP) ── adapter.ts (pure: seatView ▸ RideSnapshot, events, table)
         │                                │                                    │
   half.ts × 2 (3D world + compact HUD)   sounds.ts (pure: what to play once)   results in start.ts
         │
   hud.ts (pure layout) + draw.ts (canvas)
```

### Why the one-player HUD is not reused as it is

At 640 by 720 `layoutHud` scales by 0.5, so its labels drop to 12 px, under the 18 px floor. And
`draw-hud.ts` keeps one module-level memory (`watch`) for the place pop and the hint cards, so drawing it
twice a frame for two seats would make each seat reset the other. So each half draws a compact HUD of its
own (`duel/draw.ts`), laid out by `duel/hud.ts`. The 3D world still draws its own HUD on the canvas it is
given; each half gives it a canvas that is never put on the page, and lays its own HUD canvas over the
world. `drawCountdown` keeps no memory, so the shared countdown uses it once on a third canvas across
the whole screen.

### Components and interfaces

```ts
// duel/mode.ts (pure)
export function wantsTwoPlayers(search: string): boolean;          // players=2
export function onePlayerHref(pathname: string, search: string): string; // drops players, keeps the rest

// duel/keys.ts (pure)
export type SeatCommand = 'left' | 'right' | 'gas' | 'brake' | 'boost';
export interface SeatKey { readonly seat: Seat; readonly command: SeatCommand }
export function seatKeyFor(code: string): SeatKey | null;
export type SeatKeys = readonly [Keys, Keys];                       // Keys from view/input.ts
export function applySeatKey(keys: SeatKeys, code: string, down: boolean): SeatKeys;

// duel/layout.ts (pure)
export interface Rect { x: number; y: number; w: number; h: number }
export const DIVIDER_PX = 4;
export function splitHalves(width: number, height: number): readonly [Rect, Rect];

// duel/hud.ts (pure)
export interface DuelHudLayout { scale; labelPx; valuePx; bigPx; pad; radius; place: Box; lap: Box;
  candles: Box[]; boost: Box; pips: Box[]; wait: Box }
export function layoutDuelHud(view: Viewport, lives?: number): DuelHudLayout;
export function waitLines(snapshot: RideSnapshot, other: string): readonly [string, string] | null;

// duel/flow.ts (pure)
export type Controller = 'none' | 'asking' | 'keys' | 'phone' | 'failed';
export type DuelScreen = 'pairing' | 'racing' | 'paused' | 'results';
export interface DuelFlow { screen: DuelScreen; controllers: readonly [Controller, Controller]; shownAt: number }
export type FlowAction =
  | { type: 'keys'; seat: Seat } | { type: 'summon'; seat: Seat }
  | { type: 'phone'; seat: Seat; status: 'connected' | 'reconnecting' | 'closed' | 'failed' }
  | { type: 'start' } | { type: 'pause' } | { type: 'resume' } | { type: 'over' } | { type: 'again' };
export function isReady(c: Controller): boolean;                     // keys or phone
export function canStart(flow: DuelFlow): boolean;
export function reduceFlow(flow: DuelFlow, action: FlowAction, now: number): DuelFlow;

// duel/sounds.ts (pure)
export function duelSounds(seat0: readonly RideEvent[], seat1: readonly RideEvent[]): RideEvent[];

// duel/adapter.ts (pure): the only duel file that reads the race's own types
export function snapshotOfRace(state: RaceState, steer: number): RideSnapshot; // same as view/logic.ts
export function eventsOfRace(state: RaceState): RideEvent[];                    // same as view/logic.ts
export function seatSnapshot(duel: DuelState, seat: Seat, steer: number): RideSnapshot;
export function seatEvents(duel: DuelState, seat: Seat): RideEvent[];
export interface DuelRow { place: number; name: string; seat: Seat | null; time: number | null }
export function duelTable(duel: DuelState): DuelRow[];
export function leaderLine(duel: DuelState): string;

// DOM and canvas, not tested in Node
// duel/draw.ts    drawDuelHud(c, view, layout, snapshot, name, other, hit, flicker)
// duel/half.ts    makeHalf(parent, seat): { resize(w, h, ratio); draw(frame, hud) }
// duel/pairing.ts makePairing(root, handlers): two columns, connect() per seat
// duel/start.ts   startDuel(root): the loop, keys, pause, results
```

`adapter.ts` repeats the few lines of `view/logic.ts` that turn a `RaceState` into a `RideSnapshot` and its
events, because that file keeps them private and belongs to another issue. Property T1 holds the copy to
the original, so a change there that is not made here fails a test.

### The loop

One `requestAnimationFrame` loop. While racing it steps the duel in fixed `STEP`s (`view/loop.ts`), with
each seat's input made from its own keys (eased with `easeSteer`) plus its own pad, if any
(`mergeInput`). Each step's events go to each half (flash, shake, live region) and, merged by
`duelSounds`, to one synth. Each half is drawn with its own `Frame` (its own lean, slide, hit, boost glow),
blended between steps with `blendRide`. The countdown canvas is drawn from seat 0's snapshot.

### Pairing

Each column is a mount for `connect({ app: 'Last Ride', layout: RIDE_LAYOUT, mount, virtual: false })`.
The kit draws its overlay inside that mount, so each seat gets its own room code and QR. The kit's README
says version 1 pairs one phone at a time; the kit keeps no page-wide state for a pad (the overlay, the
transport and the pad are made per call), so two calls with two mounts are expected to work. If they do
not, the keys stay offered for both seats and the kit is not changed.

### Correctness properties (two players)

Fast-check, `numRuns: 200` or more, in `tests/property/last-ride-duel-view*.property.test.ts`.

- **Property T1: The adapter copy matches.** For any seed and any inputs, `snapshotOfRace` and
  `eventsOfRace` on a one-player race give the same snapshot and events as `newRide` and `stepRide` in
  `view/logic.ts`. *Validates 23.2, 26.2.*
- **Property T2: Keys never mix.** For any sequence of key presses and releases, seat 0's keys change only
  for W, A, S, D and Space, and seat 1's only for the arrows and Enter; no code maps to both seats.
  *Validates 22.3.*
- **Property T3: The halves fill the width.** For any window size, the two halves and the divider do not
  overlap, lie inside the window, have the full height, and add up to the full width. *Validates 23.1.*
- **Property T4: The compact HUD fits.** For any half from 480 by 540 up to 1920 by 1440, every plaque lies
  inside the half, no two plaques overlap, the centre of the half is clear, and every text size is 18 px
  or more. *Validates 23.3.*
- **Property T5: Ready and start.** For any sequence of flow actions, the race starts only when both seats
  are ready; a seat's controller changes only by an action naming that seat; results are reached only by
  `over` while racing; `again` within 0.8 s of the results does nothing. *Validates 22.4, 22.5, 24.3, 24.4.*
- **Property T6: Sounds once.** For any two lists of events, the sounds to play hold no event type twice,
  hold every type found in either list, and hold the countdown and go at most once. *Validates 25.1.*
- **Property T7: One table.** For any duel stepped with any inputs, `duelTable` has 8 rows with places
  1 to 8, each seat exactly once. *Validates 24.1.*

### Error handling

- Each `connect()` is wrapped in `try` and `.catch`; a failure marks only that seat and leaves its keys.
- If WebGL cannot start for a half, that half draws the flat road (`view/renderer.ts`) with the title's
  camera and the compact HUD over it.
- A phone that closes or reconnects pauses the race for both; the kit shows its own notice in the column.

### Testing strategy

- Pure files (`mode`, `keys`, `layout`, `hud`, `flow`, `sounds`, `adapter`) have example tests in
  `tests/unit/last-ride-duel-view.test.ts` and the properties above.
- DOM, canvas, WebGL and `connect()` are checked by hand in a browser at 1280 by 720: title, "Two players",
  pairing with both on the keys, countdown, both halves racing, one seat stopping, the table, "Race
  again", "One player", and one phone tab for Player 1. Frame rate is measured with the WebGL renderer
  string named.
