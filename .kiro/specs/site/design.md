# Design: site

Implements `requirements.md` in this folder. One static page. All words, links and card pictures are plain HTML in `index.html`, so the page reads without script (2.13). Script adds the two parts that are easier to keep correct in code: the hero illustration and the code sample.

## Design read

Reading this as: a one-page landing page for hackathon judges and web developers, with a candle-lit seance table language, leaning toward a quiet dark editorial page.

- First reflex rejected: a centred hero over a purple glow with three feature cards.
- Second reflex rejected: plastic Halloween (pumpkins, dripping letters, orange on purple).
- What is left: a dark table top, a spirit board drawn in thin bone lines, one candle, one ember button.

Dials (1 to 10): variance 6, motion 4, density 3.

First-time lens: in the first ten seconds a judge reads one sentence, sees a phone move a planchette, and sees one button. In the first minute they find two cards and open an app. The code sample and footer are for the developer who scrolls.

## Files

```
index.html                     words, links, card pictures (static SVG), mount points
site/main.ts                   entry: fonts, mounts the illustration and the sample, tab icon
site/site.css                  every style for the page; colours only through tokens; linked from index.html
site/hero/board.ts             pure: board size, where each letter sits
site/hero/seance.ts            pure: the timeline, the phone pose, keyframe text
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
| Top bar | `header` | wordmark "Planchette" on the left; "GitHub" link on the right |
| Hero | `section.hero` | `h1`, lede, ember button "Play Last Ride", quiet link "Present with Clicker", note "No phone? Borrow a ghost one."; the illustration in a `figure` |
| Apps | `section#apps` | `h2` "One skeleton, two apps", the Skeleton Crew paragraph, two cards |
| Build | `section#build` | `h2` "Build a third in ten lines", two sentences, the code box, a link to the kit folder |
| Footer | `footer` | GitHub, MIT licence, phone page, "Nothing leaves the room." |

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

An SVG with `viewBox="0 0 640 560"`, built once by `site/hero/render.ts`. Back to front: candle glow, the board (tilted 2 degrees), the planchette on the board, the candle, the phone.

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

Where things sit in the picture is one constant, `SCENE` in `seance.ts`: the board's corner at `(40, 24)`, the candle at `(92, 452)` in front of the board's lower left corner, and the phone at `(552, 452)`, drawn at 0.85 size so it covers the board's lower right corner and no letter.

## The cards

Each card is an `article` with a picture, a mono label ("Play" or "Work"), an `h3` that holds the link, one sentence, the gestures and the folder. The link's `::after` is stretched over the card, so the whole card is one target and its name for a screen reader is just the app's name (3.6). The pictures are static SVG in `index.html`: a ghost in a coffin kart on a moonlit graveyard road for Last Ride (the kart race in `product.md`), and a slide with a laser dot and an aimed phone for Clicker.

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

## Error handling

- `spell` and `tokenise` accept any string and never throw.
- `glyphFor` returns `null` for anything that is not one letter on the board.
- If a mount point is missing from `index.html`, `main.ts` skips that part and writes nothing to the console. The static page is still complete.
- No network, no storage, no `connect()` (9.3).

## Testing strategy

- `tests/unit/site-hero.test.ts`: 26 distinct glyphs inside the border, at least 30 px apart; `glyphFor` examples; `spell('IT MOVES')` lands on I, T, M, O, V, E, S and lasts 8 to 12 seconds; `restPose` is the S glyph; `keyframesCss` exact text for a small case.
- `tests/unit/site-sample.test.ts`: the sample has exactly ten lines, none over 72 characters, one import and it is from `planchette`, it calls `connect(`; `tokenise` examples (keyword, string, template string, comment, call).
- `tests/unit/site-style.test.ts`: reads `index.html`, `site/site.css` and every `site/**/*.ts` as text. No colour value outside tokens (6.1); every `var(--x)` names a token that exists; the colour pairs above meet their floors; `site.css` puts every `animation` inside the reduced-motion media query and animates only transform and opacity; the copy in `index.html` has no exclamation mark, em dash or placeholder (6.6); the links required by 1.4, 1.5, 3.2, 5.1 to 5.3 are present.
- `tests/property/site.property.test.ts`: properties 1 to 7.
- Type check: `npx tsc --noEmit` covers the sample against the contract (4.2).
- By hand, in a browser, at 390 x 844, 1280 x 720 and 1920 x 1080, with and without reduced motion: layout, the first screen, focus rings by Tab, no sideways scroll. Listed in the pull request under what was looked at.

## Assumptions about work that has not landed

- The apps will be served at `/apps/last-ride/` and `/apps/clicker/` and the phone page at `/kit/pad/` (the Vite entries in `vite.config.ts` and `tech.md`). The page only links to them.
- `connect()` keeps the signature in `kit/src/types.ts`. The page never calls it. Only the sample is typed against it.
- The kit folder on GitHub is `kit/` on the `main` branch.
