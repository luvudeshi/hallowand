# Design: site

Implements `requirements.md` in this folder. One static page. All words, links and card pictures are plain HTML in `index.html`, so the page reads without script (2.13). Script adds the two parts that are easier to keep correct in code: the hero illustration and the code sample.

## Design read

Reading this as: a one-page landing page for hackathon judges and web developers, with a candle-lit seance table language, leaning toward a quiet dark editorial page.

- First reflex rejected: a centred hero over a purple glow with three feature cards.
- Second reflex rejected: plastic Halloween (pumpkins, dripping letters, orange on purple).
- What is left: a dark table top, a spirit board drawn in thin bone lines, one candle, one ember button.
- After the first look at the running page the owner asked for far more Halloween. The second reflex still holds: nothing plastic, nothing dripping. What was added is small, drawn in the same thin lines and the same tokens, and sits around the focal element, not on it: one carved pumpkin by the candle, three bats, a cobweb, low fog, a race in the Last Ride picture, three candles in the footer (requirement 10).

Dials (1 to 10): variance 6, motion 4, density 3.

First-time lens: in the first ten seconds a judge reads one sentence, sees a phone move a planchette, and sees one button. In the first minute they find two cards and open an app. The code sample and footer are for the developer who scrolls.

## Files

```
index.html                     words, links, card pictures (static SVG), mount points
site/main.ts                   entry: fonts, mounts the illustration and the sample, tab icon
site/site.css                  every style for the page; colours only through tokens; linked from index.html
site/hero/board.ts             pure: board size, where each letter and digit sits
site/hero/seance.ts            pure: the timeline, the phone pose and its place, the bats, keyframe text
site/hero/render.ts            DOM: builds the SVG and the read-out from the pure parts
site/sample/build-your-own.ts  the ten-line sample; type-checked, never run by the page
site/sample/highlight.ts       pure: splits code into coloured tokens
site/sample/render.ts          DOM: puts the tokens into the code box
tests/unit/site-hero.test.ts
tests/unit/site-sample.test.ts
tests/unit/site-style.test.ts
tests/property/site.property.test.ts
```

`site/main.ts` imports the fonts: `@fontsource-variable/fraunces/full.css` (the soft and wonky axes are used on the headline only), `@fontsource/ibm-plex-sans/400.css`, `500.css`, `600.css`, `@fontsource/ibm-plex-mono/400.css`, `500.css`.

`index.html` links `site/site.css` itself, and `site.css` starts with `@import '../kit/styles/tokens.css'`. So the page is styled before any script runs, and without script (2.13). Until the fonts arrive the token stacks fall back to Georgia and the system fonts.

`main.ts` also draws the tab icon and sets the browser's toolbar colour from the token values it reads with `getComputedStyle`, so those two need no colour written in `index.html`.

## Page structure

| Part | Element | Content |
|---|---|---|
| Skip link | `a.skip` | "Skip to the apps" (8.3) |
| Top bar | `header` | wordmark "Hallowand" on the left; "GitHub" link on the right |
| Hero | `section.hero` | `h1`, lede, ember button "Play Last Ride", quiet link "Present with Clicker", note "No phone? Borrow a ghost one."; the illustration in a `figure` |
| Apps | `section#apps` | `h2` "One skeleton, two apps", the Skeleton Crew paragraph, two cards, one dry line ("One is for the graveyard shift. The other is for the Monday meeting.") and the no-phone note |
| Build | `section#build` | `h2` "Build a third in ten lines", two sentences, the code box, a link to the kit folder |
| Footer | `footer` | three small lit candles, "Nothing leaves the room.", GitHub, MIT licence, phone page |

Section headers use one pattern: the `h2` on the left and its paragraph on the right from 900 px up, stacked below that.

### Sizes

| Window | Layout | Body | Headline | Code |
|---|---|---|---|---|
| 390 px | one column; illustration under the hero text; cards stacked | 17 px | 40 px | 14 px, box scrolls sideways |
| 1280 x 720 | hero two columns (text a little wider than the art); cards side by side | 18 px | about 56 px | 18 px |
| 1920 x 1080 | same, content column capped at 1200 px and centred | 19 px | 68 px | 18 px |

The hero is `min-height: calc(100dvh - top bar)` from 900 px up, so the first screen is the hero and nothing else (1.6). Links and buttons are at least 48 px tall. From 900 px up nothing is under 18 px: the mono labels ("Play", "Work", gesture lists, folder names, the file name on the code box) are 18 px, and code inside a sentence is the size of the sentence (7.3). Below 900 px the mono labels are 16 px. `tests/unit/site-style.test.ts` reads every `font-size` in `site.css`, works out what it comes to at 1280 px, and fails on anything under 18 px.

### Colour pairs (6.4)

Computed from `kit/styles/tokens.css` by `tests/unit/site-style.test.ts`:

| Text | Ground | Use | Floor |
|---|---|---|---|
| `--bone` | `--ink` | body, headings | 7 |
| `--bone` | `--ink-2` | card text, code | 7 |
| `--bone-dim` | `--ink` | notes, labels | 4.5 |
| `--bone-dim` | `--ink-2` | card labels, comments in code | 4.5 |
| `--ink` | `--ember` | the button label | 4.5 |
| `--ember` | `--ink-2` | Last Ride accents, keywords in code | 4.5 |
| `--spectral` | `--ink` | focus ring, lit read-out | 4.5 |
| `--spectral` | `--ink-2` | Clicker accents, strings in code | 4.5 |
| `--ink` | `--bone` | the slide and the ghost in the card pictures | 7 |

Glows that need a see-through colour use `color-mix(in srgb, var(--token) N%, transparent)` after a plain declaration, so a browser without `color-mix` keeps a solid border and loses only the glow. The grain is an SVG noise filter in a data URL; it holds no colour value.

## The illustration

An SVG with `viewBox="0 0 640 624"`, built once by `site/hero/render.ts`. Back to front: the board (tilted 2 degrees) with its cobweb and the planchette, the candle and its glow, the jack-o'-lantern, the phone, the fog, the bats.

### Board geometry (`site/hero/board.ts`)

```ts
export interface Point { x: number; y: number }
/** A letter on the board. `rotate` is in degrees, clockwise, so letters fan along the arc. */
export interface Glyph extends Point { char: string; rotate: number }

export const BOARD: { readonly width: 560; readonly height: 400; readonly inset: 14; readonly windowRadius: 19 };
export const LETTERS: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
/** Where the planchette rests between words. */
export const HOME: Readonly<Point & { rotate: number }>;

export function boardGlyphs(): readonly Glyph[];        // 26 glyphs, A to Z
export function glyphFor(char: string): Glyph | null;   // case-insensitive; null when not on the board
```

Coordinates are board-local: `(0, 0)` is the board's top-left corner. Letters sit on two arcs that share a centre below the board at `(280, 560)`: A to M on radius 400 between -32 and +32 degrees, N to Z on radius 330 between -38 and +38 degrees. A glyph at angle `a` is at `(280 + r sin a, 560 - r cos a)` and is rotated by `a`. Neighbouring letters are about 37 px apart.

### Timeline (`site/hero/seance.ts`)

```ts
export interface Pose extends Point { rotate: number }
export interface Stop extends Pose {
  at: number;              // 0..1, strictly increasing
  letter: number | null;   // index of the letter this stop arrives on, else null
  ease: 'glide' | 'hold';  // how the planchette travels from this stop to the next
}
export interface Timeline {
  durationMs: number;
  stops: readonly Stop[];
  arrivals: readonly number[];   // arrivals[i] = `at` of the stop that lands on letter i
  letters: string;               // the board letters of the word, upper case, in order
}
export const BOARD_WORD: 'IT MOVES';
export const PHONE_MAX_TILT_DEG: 16;

export function spell(word: string): Timeline;
export function phonePose(pose: Point): { steer: number; rotate: number; lift: number };

export interface Frame { at: number; transform?: string; opacity?: number; ease?: 'glide' | 'hold' }
export function keyframesCss(name: string, frames: readonly Frame[]): string;
export function seanceCss(timeline: Timeline): string;
export function restPose(timeline: Timeline): Pose;   // the still version: the last letter, or HOME
```

`spell(word)` keeps the characters of `word` that are on the board (letters, any case) and ignores the rest, so a space costs nothing. It never throws. It builds times in milliseconds and then divides by the total:

1. Start at `HOME` and hold for 800 ms.
2. For each letter: glide to its glyph in 800 ms. If it is the same letter as the one before, instead dip 18 px down the board in 260 ms and come back in 260 ms (2.8). Then hold for 450 ms, or 1500 ms on the last letter so the whole word can be read.
3. Glide back to `HOME` in 800 ms. The last stop has `at = 1` and the same pose as the first (2.3).

With no letters the timeline is two stops at `HOME`. "IT MOVES" takes about 11 seconds.

`phonePose` maps the planchette's place to the phone: `steer = clamp((x - 280) / 280, -1, 1)`, `rotate = steer * 16` degrees, `lift = (y - 200) / 200 * 8` px. `steer` uses the contract's sign: plus is right (2.6).

`keyframesCss` writes one `@keyframes` rule. Each frame may set only `transform` and `opacity`, plus the timing function for the stretch that follows (`cubic-bezier(.2, .8, .2, 1)`, the value of `--ease` in tokens.css, for a glide; `linear` for a hold). Percentages are written with three decimals.

`seanceCss` returns the whole animation sheet, wrapped in `@media (prefers-reduced-motion: no-preference)`: the planchette's keyframes, the phone's keyframes at the same times, one opacity keyframe rule per read-out letter (dim until its arrival, lit until 97%, dim again by 100%), and the rules that attach them. `render.ts` puts it in one `<style>` element. Outside that media query nothing moves, and the SVG's own `transform` attributes hold the still version (2.10). Every `@keyframes` name starts with `seance-`.

### Render (`site/hero/render.ts`)

```ts
export function mountSeance(figure: HTMLElement, stage: HTMLElement, readout: HTMLElement): void;
```

Builds the SVG inside `stage` with `createElementNS` (no `innerHTML`), sets `aria-hidden="true"` on it (the stage already has `role="img"` and a label in `index.html`, 2.12), fills the read-out with one `span` per character of `BOARD_WORD`, and starts an `IntersectionObserver` that adds `is-paused` to the `figure` that holds both while the stage is off screen (2.11). Where `IntersectionObserver` is missing the animation simply keeps running.

The planchette is a teardrop path with a round hole (fill rule `evenodd`), so the letter under the window shows through. Its window ring is `--spectral` with a soft glow. The phone shows a room code in mono (`K7M2Q`, a valid code) and the word "connected" beside a ring, so the state is not carried by colour alone. The candle flame flickers with a transform and opacity loop defined in `site.css` under the same media query.

Where things sit in the picture is one constant, `SCENE` in `seance.ts`: the board's corner at `(40, 24)`, the candle at `(84, 478)` under the board's lower left corner, the jack-o'-lantern's foot at `(160, 584)`, and the phone's centre at `(548, 484)`.

### The phone's place (2.14)

The first draft drew the phone at 0.85 size and it looked small beside the board. It is now drawn at 1.06 size (a quarter larger), about 123 by 237 units, so "a phone moves the planchette" reads at a glance. A phone that size no longer fits in the old corner without covering Y and Z, so the picture grew from 560 to 624 units tall and the phone moved down. It still overlaps the board's lower right corner, which ties the two together.

```ts
export const PHONE: { readonly width: 116; readonly height: 224 };   // before scaling
export function boardToScene(point: Point): Point;                   // a board point, in picture units
export function phoneCorners(pose: Point): Point[];                  // the body's four corners for a planchette at `pose`
export function phoneGap(pose: Point, target: Point): number;        // distance from a picture point to the body, 0 if covered
```

`boardToScene` applies the board's offset and its 2 degree tilt. `phoneGap` turns the target into the phone's own frame and measures to the rectangle. Property 8 holds the phone to: at least 16 units from the centre of every letter and 10 from the middle of every digit, for any planchette position, and all four corners inside the picture.

### Halloween dressing (requirement 10)

All of it is drawn by `render.ts` in token colours, and none of it touches a letter.

- **Jack-o'-lantern** (10.1): about 70 units wide, right of the candle and a little in front of it. Body `--ember-deep` with an `--ember` edge, carved face in `--bone` so it reads as lit from inside. A soft ember glow behind it and the face both breathe with the candle's 2600 ms loop (`site-breathe` in `site.css`).
- **Cobweb** (10.4): one thin `--bone-dim` path in the top right corner of the board's border: five spokes from the corner and three threads that sag between them. It ends short of "NO".
- **Fog** (10.5): five wide, flat ellipses along the bottom edge, filled with a `--bone` gradient that fades to nothing, in two layers. The layers drift 16 units each way in opposite directions (`site-drift`, 31 and 43 seconds). The fog stays inside the picture on the right, so it cannot make the page scroll sideways.
- **Bats** (10.2, 10.3): data in `seance.ts`, so the flight can be tested without a browser.

```ts
export interface Bat {
  park: Point;                 // where it hangs in the still version, picture units
  size: number;                // 1 is about 28 units from wing tip to wing tip
  path: readonly Point[];      // the way across; it fades in after the first point and out before the last
  durationMs: number;          // the whole loop
  from: number; to: number;    // the part of the loop, 0..1, spent crossing
}
export const BATS: readonly Bat[];   // three
```

Each bat's loop is 17, 23 or 29 seconds and it crosses for 6 to 7 of them, so the bats come by now and then and never as a formation. `seanceCss` writes one `seance-bat-N` rule per bat: opacity 0 until `from`, across the path at an even pace, opacity 0 again from `to`. The wing beat is a 240 ms scale loop in `site.css` (`site-flap`). In the markup every bat has a `transform` attribute that parks it right of the board's moon, in the band between YES and NO where there is no letter. With reduced motion no keyframes apply, so that is where the bats stay.

## The cards

Each card is an `article` with a picture, a mono label ("Play" or "Work"), an `h3` that holds the link, one sentence, the gestures and the folder. The link's `::after` is stretched over the card, so the whole card is one target and its name for a screen reader is just the app's name (3.6). The pictures are static SVG in `index.html`.

Last Ride is a race, not a lone kart (10.6): the ghost's coffin kart in front, and three rivals ahead of it at three distances, each told apart by its head: a witch's hat far off, a skull looking back, a pumpkin head close by. Jack-o'-lantern markers run down both kerbs and shrink towards the horizon (one shape in `defs`, placed fourteen times with `use`). A mansion with lit `--ember` windows stands on the left ridge, and two bats cross the moon. The rivals are written in final coordinates, not scaled groups, so their outlines keep their width.

Clicker stays calm (10.7): a slide with a laser dot and an aimed phone, and one small ghost doodled in ink in the corner of the slide.

The footer opens with three small candles of different heights (10.8). Their flames use the same flicker as the hero candle, out of step with each other.

## The sample

`site/sample/build-your-own.ts` is a real module:

```ts
import { connect } from 'planchette';

const pad = await connect({
  app: 'Tilted page',
  layout: { orientation: 'landscape', gestures: ['tilt'], zones: [] },
});
pad.on('tilt', ({ steer }) => {
  document.body.style.rotate = `${steer * 10}deg`;
});
pad.on('status', (status) => { document.title = status; });
```

`tsconfig.json` already includes `site/**/*.ts`, so `npm run typecheck` checks it against `kit/src/types.ts` (4.2). Nothing imports it as code. `site/main.ts` imports it as text with Vite's `?raw` suffix and shows that text (4.3). The unit test imports the same text and checks the ten lines, the 72 character limit and the single import (4.1, 4.4, 4.5).

```ts
// site/sample/highlight.ts
export type TokenKind = 'keyword' | 'string' | 'number' | 'comment' | 'call' | 'plain';
export interface Token { kind: TokenKind; text: string }
export function tokenise(source: string): Token[];

// site/sample/render.ts
export function mountSample(code: HTMLElement, source: string): void;
```

`tokenise` is a small scanner, not a parser: line and block comments, quoted strings and template strings (kept whole, with their `${}` parts), numbers, a short list of keywords, and an identifier followed by `(` as a call. Everything else is `plain`. It never drops or changes a character (4.6). `mountSample` writes one `span` per token with `textContent`.

## Correctness properties

Each is a fast-check test with at least 200 runs in `tests/property/site.property.test.ts`, with a comment naming the property and the requirement. "A word" below means any string; "a board word" means a string of 0 to 10 letters A to Z.

**Property 1: The loop closes and time moves forward.** For any word, `spell(word)` has at least two stops, the first has `at = 0`, the last has `at = 1`, `at` strictly increases, and the last pose equals the first. Validates 2.3.

**Property 2: The planchette lands on each letter, in order.** For any board word `w`, `spell(w).letters` equals `w`, `arrivals` has one entry per letter and strictly increases, and the stop at `arrivals[i]` has exactly the position and rotation of `glyphFor(w[i])`. For any word, characters that are not on the board are ignored and letter case does not matter. Validates 2.4, 2.7.

**Property 3: The window never leaves the board.** For any word and every stop `s` of its timeline, a circle of radius `BOARD.windowRadius` around `s` lies inside the board's border: `inset + r <= x <= width - inset - r`, and the same for `y`. Validates 2.5.

**Property 4: A repeated letter is seen twice.** For any board word and every `i` where `w[i] = w[i-1]`, there is a stop between `arrivals[i-1]` and `arrivals[i]` whose position differs from the letter's. Validates 2.8.

**Property 5: The phone follows the planchette.** For any point, `phonePose` returns `steer` in -1..1 and `|rotate| <= PHONE_MAX_TILT_DEG`; for any two points on the board, the one further right never has a smaller `steer`; and `steer` is positive right of the centre line, negative left of it. Validates 2.6.

**Property 6: Motion changes only transform and opacity.** For any word, every declaration inside every `@keyframes` rule of `seanceCss(spell(word))` is `transform`, `opacity` or `animation-timing-function`; every keyframe percentage is between 0 and 100 and they do not decrease; the sheet is one `@media (prefers-reduced-motion: no-preference)` block; and it holds no colour value. Validates 2.9, 2.10, 6.1.

**Property 7: Colouring is lossless.** For any string `s`, joining the `text` of `tokenise(s)` gives `s` back, and no token is empty. Validates 4.6.

**Property 8: The phone covers no letter and no digit, and stays in the picture.** For any planchette position on the board, the phone's body is at least 16 units from the centre of every letter and at least 10 units from the middle of every digit, and its four corners lie inside the picture. Validates 2.14.

## Error handling

- `spell` and `tokenise` accept any string and never throw.
- `glyphFor` returns `null` for anything that is not one letter on the board.
- If a mount point is missing from `index.html`, `main.ts` skips that part and writes nothing to the console. The static page is still complete.
- No network, no storage, no `connect()` (9.3).

## Testing strategy

- `tests/unit/site-hero.test.ts`: 26 distinct glyphs inside the border, at least 30 px apart; `glyphFor` examples; `spell('IT MOVES')` lands on I, T, M, O, V, E, S and lasts 8 to 12 seconds; `restPose` is the S glyph; `keyframesCss` exact text for a small case; the phone's size, its gap to letters and digits at full tilt, and that it stays in the picture; the bats: three, small, parked by the moon clear of YES and NO, paths in the upper right, at least 5 seconds to cross, out of sight at both ends of the loop.
- `tests/unit/site-sample.test.ts`: the sample has exactly ten lines, none over 72 characters, one import and it is from `planchette`, it calls `connect(`; `tokenise` examples (keyword, string, template string, comment, call).
- `tests/unit/site-style.test.ts`: reads `index.html`, `site/site.css` and every `site/**/*.ts` as text. No colour value outside tokens (6.1); every `var(--x)` names a token that exists; the colour pairs above meet their floors; `site.css` puts every `animation` inside the reduced-motion media query and animates only transform and opacity; the copy in `index.html` has no exclamation mark, em dash or placeholder (6.6); the links required by 1.4, 1.5, 3.2, 5.1 to 5.3 are present; every `font-size` in `site.css` comes to 18 px or more at 1280 px (7.3); the Last Ride picture has three rivals, an even number of kerb lanterns, lit windows and bats, the Clicker picture has one doodle, the footer has three candles hidden from screen readers, and every art class used in `index.html` is styled in `site.css` (10.6 to 10.9).
- `tests/property/site.property.test.ts`: properties 1 to 8.
- Type check: `npx tsc --noEmit` covers the sample against the contract (4.2).
- By hand, in a browser, at 390 x 844, 1280 x 720 and 1920 x 1080, with and without reduced motion: layout, the first screen, focus rings by Tab, no sideways scroll. Listed in the pull request under what was looked at.

## Assumptions about work that has not landed

- The apps will be served at `/apps/last-ride/` and `/apps/clicker/` and the phone page at `/kit/pad/` (the Vite entries in `vite.config.ts` and `tech.md`). The page only links to them.
- `connect()` keeps the signature in `kit/src/types.ts`. The page never calls it. Only the sample is typed against it.
- The kit folder on GitHub is `kit/` on the `main` branch.

## Round 2 (issue #44)

Design read, unchanged: a candle-lit seance table. Dials move to variance 6, motion 6, density 3. The first-time lens gets sharper: in the first five seconds the judge moves the mouse and the planchette answers.

### The live hero (requirement 11)

New pure module `site/hero/live.ts`. No DOM, tested in Node.

```ts
export interface Tilt { steer: number; pitch: number }          // both -1..1; plus is right and down the board
export function tiltFromPointer(x: number, y: number, width: number, height: number): Tilt;
export function tiltFromDevice(beta: number | null, gamma: number | null, restBeta: number): Tilt;
export function targetPose(tilt: Tilt): Pose;                    // where on the board that tilt puts the planchette
export function follow(from: Pose, to: Pose, dtMs: number): Pose; // one eased step, never past the target
export function nearestLetter(point: Point): Glyph;              // for the reduced-motion snap
export function letterUnder(point: Point): string | null;        // the letter inside the window, or null
export function arrived(from: Pose, to: Pose): boolean;         // close enough that the eye cannot tell
export interface Dwell { letter: string | null; sinceMs: number; taken: boolean; text: string }
export function dwell(state: Dwell, letter: string | null, dtMs: number): Dwell;  // adds a letter after 350 ms on it, once per rest
```

- Pointer: `steer = 2 * x / width - 1`, `pitch = 2 * y / height - 1`, clamped. The whole window is the control surface, so the planchette is not glued to the cursor: the phone is what the visitor moves, and the planchette follows the phone.
- Device: `gamma` (left and right) over 30 degrees is `steer`. `beta` (front and back) less the first reading, over 25 degrees, is `pitch`. Missing readings count as level.
- `targetPose` maps a tilt onto the rectangle the window may visit (`STEER_AREA`: the border less the planchette's own outline, so the whole planchette stays on the board, not only its window), and leans the planchette a little with `steer`. Every letter is inside that rectangle.
- `follow` moves a fraction `1 - exp(-dt / 110 ms)` of the way, so it eases and cannot overshoot. A frame of any length is safe.
- `render.ts` owns the loop: pointer and device events set the target; one `requestAnimationFrame` loop writes the planchette's and the phone's `transform` and slides the dot on the phone's screen. While it runs the figure has the class `is-live`, which switches the loop keyframes off. After 6 s with no input the planchette glides home, the class comes off and the loop starts again from home, so there is no jump (11.7).
- Taking over has no jump either: the first input reads where the loop has the planchette (its computed transform) and steering starts from there.
- The phone leads and the planchette follows: the drawn phone uses the same follow step at two and a half times the speed.
- A real phone starts steering only after it has tilted 8 percent of full tilt from where it was first held, and counts as still in use only while it moves 2 percent or more. So a phone lying on a table leaves the loop alone.
- Steering is ignored while the picture is off screen.
- The caption teaches at the moment of need. Script sets it to "Move the mouse. The phone tilts and the planchette follows." where there is a mouse, and to "Tilt this phone, or drag across the picture. The planchette follows." elsewhere. On the first input it becomes "It moves. Rest on a letter to write it down." While steering, the read-out shows the letters written so far and a dim dot for each empty place.
- The stage has `touch-action: pan-y`: a finger dragged sideways on the picture steers, and up and down still scrolls the page.
- Reduced motion: no loop, no glide. Each input places the planchette on `nearestLetter` of the target (11.8).
- Motion events are listened to from the start. The motion button is in the markup, hidden. Having `DeviceOrientationEvent.requestPermission` is not proof that a tap is needed (some browsers have it and send motion anyway), so script shows the button only when that function exists, the screen is a touch screen, and no motion reading has arrived by itself after one second (11.3). A reading that arrives later hides it again.
- Loader (11.10): the stage holds a small static block in `index.html` (the mark, a ring, "Setting the table."). `mountSeance` replaces it.

### Depth (12.1)

- A fixed haze layer behind everything: two very large soft pools of `--ink-3` and `--bone` at a few percent, drifting slowly with `transform` (opt-in). It is clipped by its own fixed box, so it cannot widen the page.
- Each section gets one pool of light behind its focal piece, and the hard top borders become hairlines that fade out at both ends.
- Cards and the code box sit on a soft shadow and lift a little on hover. The Last Ride card's glow is ember-tinted but faint; the one solid ember thing is still the button.

### Card pictures (12.2 to 12.4)

- `site/shots/clicker.png`: the presenter view of the running Clicker with the sample deck, 1280 x 720, taken from the dev server. Shown with `<img>` at 16:9, lazy, with width and height set so nothing jumps.
- Last Ride: `main.ts` looks for `site/shots/last-ride.{png,webp,jpg}` with `import.meta.glob`. If the file is there at build time it is swapped in over the drawn picture. If not, the drawn race from round 1 stays. One file, no code change.
- Both card pictures are 16:9 now, so the two cards match.

### Copy button and colours (12.5, 12.6)

`site/sample/copy.ts`: `copyLabel(state)` (pure) and `mountCopy(button, code)`, which copies the text the code box shows. States: idle "Copy", done "Copied", manual "Press Ctrl+C to copy". The button has `aria-live="polite"`. Keywords are ember mixed half way to bone, strings spectral mixed towards bone, comments `--bone-dim`.

### Reveals and press states (12.7, 12.8)

`main.ts` adds `reveal-on` to `<html>` only when `IntersectionObserver` exists, then marks each `.reveal` block `is-seen` when a tenth of it is in view. If the observer has reported nothing after 2.5 s, the class comes off again and everything shows. The hidden state is written only under `.reveal-on` inside the motion media query, so no script or reduced motion means a complete page. Only blocks below the first screen are marked `.reveal`; the first screen arrives with a short CSS-only rise instead. Press: `transform: scale(0.97)` with an 80 ms transition on buttons, quiet links and cards (0.99 for the large cards).

### Correctness properties, round 2

**Property 9: Steering keeps the window on the board.** For any tilt (any numbers, NaN included), `targetPose` is finite and its window lies inside the border; and `follow` from any pose inside the border towards any target inside it, for any frame time, stays inside and never moves away from the target. Validates 11.4.

**Property 10: The pointer and the device agree on sides.** For any pointer left of the middle `steer` is negative, right of it positive; for any `gamma`, `steer` has the sign of `gamma`; both are always in -1..1. Validates 11.1, 11.2.

**Property 11: The read-out only grows by letters rested on.** For any sequence of (letter or null, time step) pairs, `dwell` never holds more than eight letters, adds a letter only after 350 ms without a change, and adds it once per rest. Validates 11.5.

## First minute (issue #57)

### Where it goes (13.1, 13.5)

At 1280 x 720 the hero already fills the first screen: the board's caption ends at 677 px and the hero at 721 px. Three steps with words of 18 px cannot fit there too without shrinking the board. So the steps are the first section after the hero, `section#try`, and the hero's row of actions gets a third, dimmer link: "How to try it", with a small arrow pointing down, `href="#try"`. On a 375 px phone that link sits beside "Present with Clicker" on the second row, so the hero does not grow.

The page order is now: hero, `#try`, `#apps`, `#build`, footer. The skip link still goes to `#apps`.

### Markup

```html
<section class="section wrap" id="try" aria-labelledby="try-title">
  <div class="section-head reveal"> h2#try-title "Try it in one minute." + one sentence </div>
  <ol class="steps reveal" role="list">
    <li><span class="step-n" aria-hidden="true">1</span> <p class="step-do">...</p> <p class="step-more">...</p></li>
    (three of these)
  </ol>
  <div class="try-apps reveal">
    <div class="try-app try-ember">    <a class="try-go" href="/apps/last-ride/">Play Last Ride (arrow)</a> <p>what to expect</p></div>
    <div class="try-app try-spectral"> <a class="try-go" href="/apps/clicker/">Present with Clicker (arrow)</a> <p>what to expect</p></div>
  </div>
  <p class="try-note reveal">No phone to hand? ...</p>
</section>
```

- The list is a real `ol`, so the order is in the markup. The big numbers are drawn from `span.step-n` (hidden from screen readers, which already count the items). `role="list"` keeps the list a list where `list-style: none` would drop it.
- From 900 px up the three steps sit side by side, each with its number above a hairline. Below that they stack, number on the left.
- `a.try-go` looks like the card's `p.card-go`: a 48 px outlined pill in the app's accent, with the arrow that slides on hover. It is not `.button`, so ember is still filled once.

### Words (13.1 to 13.4, 13.8)

| Place | Words |
|---|---|
| Heading | Try it in one minute. |
| Beside it | You need a laptop and a phone. Nothing to install on either. |
| Step 1 | Open Last Ride on a laptop. / Its main button brings up a code to scan. |
| Step 2 | Scan the code with your phone camera. / The phone opens a page. No app, no account. |
| Step 3 | Tilt the phone to steer. / Hold it sideways, like a wheel. Shake it to boost. |
| Under "Play Last Ride" | A three-lap kart race in 3D, against seven rivals. |
| Under "Present with Clicker" | A slide remote with a laser pointer. A sample deck is ready to try. |
| No phone | No phone to hand? Each app lends you a ghost phone on the screen, and both also run from the keyboard. |

Elsewhere on the page: the Last Ride card says "A Halloween kart race in 3D."; "virtual phone" becomes "ghost phone" in the note under the cards and in the list by the code, to match the kit's pairing screen.

### The Last Ride picture (13.7)

Shot from the deployed page with headless Chrome at 1280 x 720, a few seconds into a race, with the kart, the road and the moon in view. Before it is kept, the script reads the WebGL renderer's name and the picture is looked at: a black frame, or a frame from a software renderer that looks wrong, is thrown away and the drawing stays. `main.ts` already swaps the file in (12.3), so the commit is one file.

### Sizes (13.6, 13.9)

Step numbers: display face, `clamp(3.5rem, 5vw, 4.5rem)` (56 px at 1280 px wide is the floor: 5vw is 64 px there). Step lines: display face, 1.5rem. Everything else is body size, 18 px from 900 px up. The text-size test in `tests/unit/site-style.test.ts` covers the new rules by itself.

### Tests

`tests/unit/site-style.test.ts`: the section follows the hero and comes before `#apps`; three steps in order; both app links with the hero's words and no second `.button`; the two lines of what to expect; the no-phone line; the hero link to `#try`; `.try-go` answers a press; the step number's size at 1280 px; no "virtual phone" left on the page. The link counts and the `h2` count go up by one.

## Kit first (issue #79)

### Order (14.1 to 14.8)

Hero, `#workshop`, `#build`, `#apps`, `#try`, footer. The apps come before the steps, so the steps read as "now try one of them". The skip link goes to `#workshop`.

Hero row: `a.button` "Build a controller" to `/kit/workshop/`, then `a.quiet` "Play Last Ride" and `a.quiet` "Present with Clicker". "How to try it" goes: with the longer first button the row would wrap at 1280 px. The note becomes "No phone? Borrow a ghost one. Everything here also runs from the keyboard."

Top bar: "Workshop" and "GitHub" at every width; "The apps" and "Code" from 700 px up (`.wide-only`, as before).

### The Workshop section (14.4, 14.5, 14.9)

```html
<section class="section wrap" id="workshop" aria-labelledby="workshop-title">
  <div class="section-head reveal"> h2#workshop-title "Design it. Try it. Copy it." + one sentence </div>
  <div class="kit-flow reveal">
    <a class="shot" href="/kit/workshop/" aria-label="Open the Workshop">
      <span class="shot-bar"> ring dot + "kit/workshop" in mono </span>
      <img class="shot-pic" src="/site/shots/workshop.png" width="1280" height="720" alt="..." />
    </a>
    <div class="kit-steps">
      <ol class="steps steps-stack" role="list"> three li, as in #try </ol>
      <a class="try-go" href="/kit/workshop/">Open the Workshop (arrow)</a>
    </div>
  </div>
</section>
```

- `a.shot` is framed like `.code`: the same border, radius, ink-2 ground, a top bar with a ring dot and a mono label, and a soft ember glow under it. Hover lights the border ember; a press sinks it to 0.99, like a card.
- From 900 px up the picture takes about three fifths of the row and the steps stack beside it, number on the left (`.steps-stack` keeps the phone layout of `.steps`). Below 900 px the steps go under the picture.
- `.kit-flow` sets `--accent: var(--ember)`, so `a.try-go` is the ember outline of 13.2, not a second filled button.

### Words (14.4, 14.6, 14.7)

| Place | Words |
|---|---|
| Beside the heading | The Workshop is a page in the kit. Lay out the phone, watch what your page receives, then take the code. |
| Step 1 | Pick the motions and buttons. / Start from a racing wheel, a slide remote or a blank phone. |
| Step 2 | Try it with your phone, or a ghost one. / Each tilt and tap shows up as your page would get it. |
| Step 3 | Copy the code into your page. / One `connect()` call and a few handlers. |
| `#build` heading | Or start from ten lines. |
| `#apps` beside the heading | The kit is the skeleton: pairing, motion and gestures in one small folder. These two examples are built on it, each in its own folder. They share the kit and nothing else. |
| `#try` beside the heading | Start with Last Ride. You need a laptop and a phone, and nothing to install on either. |

### Tests (14.1 to 14.12)

`tests/unit/site-style.test.ts`: the section order; the one ember button says "Build a controller" and opens `/kit/workshop/`; the hero row order and no "How to try it"; the nav order; the Workshop section's heading, picture link, image file (PNG, 1280 x 720), three steps and outlined link; the build heading and its two links; the skip link; `.shot` answers a press; reveal counts. The pictures at 1280 x 720, 1440 x 900 and 390 x 844 check 14.11.

### Spec first, Kiro files in the repo (14.13, 14.14)

`section#kiro` comes after `#try`, last before the footer: the heading, one line, then `ul.kiro-tiles` with three `a.kiro-tile` links (a large spectral count in `span.kiro-n[data-count]` and a name), then `a.quiet` "How Kiro was used". The tiles are framed like the code box (ink-2 ground, ink-3 border); hover lights the border spectral, and a press sinks them to 0.99. One column on a phone, three from 700 px up.

The counts are written in the markup. `tests/unit/site-style.test.ts` counts `.kiro/specs/*/`, `.kiro/steering/*.md` and `.kiro/hooks/*.json` and fails when they differ. Today: 17, 6 and 4. When the Workshop spec (`kit-workshop`) lands, specs becomes 18, and the test says so to whoever merges last.

## The try-it row (issue #100)

From 900 px up the three steps and the three app tiles share the same three columns, and only 44 px sat between them, so each tile read as the action for the step above it. `.try-apps` gets more space above it: 56 px on a phone and 80 px from 900 px up. That is about twice the 40 px gap between the columns, so the tiles read as a row of their own. Space only: the page's colours and rules stay as they are.
