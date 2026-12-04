# Design: kit-workshop

## Overview

One page, `/kit/workshop/`, three columns at 1280 x 720:

| Design (left) | Phone (middle) | What your page gets / Your code (right, two tabs) |
|---|---|---|
| presets, name, held, accent, motions, buttons, read-outs | the real pad in a phone-sized frame, hand controls under it, "Use your real phone" | meters, last 5 events, two senders / the code, Copy, three lines |

The page is a workbench: a dark table, the phone lying in a pool of warm light in the middle, tools on the left, gauges on the right. Same tokens, type and grain as the landing page and the pairing overlay.

## Architecture

```
kit/workshop/index.html            one entry; ?frame=phone runs the preview phone inside the frame
kit/src/workshop/
  model.ts      pure   Design, actions, reducer, presets, toLayout
  codegen.ts    pure   Design → TypeScript text
  log.ts        pure   event → short line, the thinned list of 5
  copy.ts       pure   every visible word
  bridge.ts     types  what the page and the frame say to each other
  main.ts       DOM    reads ?frame and loads page.ts or frame.ts
  page.ts       DOM    builds the page, holds the design, runs both pads
  form.ts       DOM    the Design column
  meters.ts     DOM    the meters, the event list, the senders
  hand.ts       DOM    tilt, aim and shake controls; ghost pose maths → MotionFrames
  frame.ts      DOM    inside the frame: the pad reducer + view loop, as kit/src/pad/main.ts does
kit/styles/workshop.css
```

### How the preview phone is wired

1. `page.ts` makes an iframe at `/kit/workshop/?frame=phone`. `frame.ts` runs there with `pad.css`, so the pad's own styles and viewport maths apply to a phone-sized box (portrait 300 x 600, landscape 600 x 300, scaled to fit the column with a CSS transform).
2. `page.ts` calls the public `connect({ app, layout, mount: hiddenBox, virtual: false, transport })`. The `transport` is the Workshop's own: its `host(room)` makes a `loopbackPair()` and hands the phone end to the frame. Nothing else is special: the session, recognisers and Pad are the ones every app gets.
3. In the frame, the pad reducer starts with that room and `needsTap: false`. Its `join` effect gets the phone end. It says hello, gets the layout, draws it, and sends zone events from real pointer events in the frame.
4. `hand.ts` turns drags and keys into `GhostInput`, steps `ghostStep` / `ghostFrame` / `ghostSent` from `kit/src/screen/virtual-model.ts` each animation frame, and gives the frame to the pad reducer as a `frame` event. The reducer sends `motion` messages, and the pad's own "feel" (horizon, wisp) moves too.
5. Each design change calls `pad.layout(toLayout(design))` on the preview pad and, when joined, on the real pad. A new app name reconnects the preview pad (the app name is only sent in `welcome`), after a short pause in typing.

### The real phone

"Use your real phone" calls `connect({ app, layout, mount: realBox, virtual: false })` with no transport, so the kit picks PeerJS, or the broadcast transport with `?dev=tabs`, exactly as for an app. The overlay draws inside `realBox`, which covers the phone and meter columns while pairing. A Cancel button closes that pad. Once joined, the real pad's events feed the same meters, and every edit is sent to it.

## Components and interfaces

```ts
// model.ts
export type Motion = 'tilt' | 'point' | 'shake';
export type PresetId = 'wheel' | 'remote' | 'blank';
export interface Design {
  readonly app: string;
  readonly orientation: PadLayout['orientation'];
  readonly theme: 'ember' | 'spectral';
  readonly gestures: readonly Motion[];
  readonly zones: readonly ZoneSpec[];
  readonly display: readonly DisplaySpec[];
}
export type DesignAction =
  | { type: 'preset'; preset: PresetId }
  | { type: 'app'; name: string }
  | { type: 'orientation'; value: PadLayout['orientation'] }
  | { type: 'theme'; value: 'ember' | 'spectral' }
  | { type: 'motion'; motion: Motion; on: boolean }
  | { type: 'add-zone' }
  | { type: 'remove-zone'; index: number }
  | { type: 'zone-label'; index: number; label: string }
  | { type: 'zone-area'; index: number; area: ZoneSpec['area'] }
  | { type: 'zone-mode'; index: number; mode: ZoneSpec['mode'] }
  | { type: 'add-readout' }
  | { type: 'remove-readout'; index: number }
  | { type: 'readout-label'; index: number; label: string }
  | { type: 'readout-kind'; index: number; kind: DisplaySpec['kind'] };
export const MAX_ZONES = 6, MAX_READOUTS = 6, MAX_LABEL = 16, MAX_APP = 24;
export function presetDesign(preset: PresetId): Design;
export function reduceDesign(design: Design, action: DesignAction): Design;   // never throws
export function toLayout(design: Design): PadLayout;
export function slugFor(label: string, taken: readonly string[], fallback: string): string;

// codegen.ts
export interface CodeOptions { kitImport?: string }  // default KIT_IMPORT
export const KIT_IMPORT = 'hallowand';
export function writeCode(design: Design, options?: CodeOptions): string;
export function layoutLiteral(layout: PadLayout, indent?: string): string;     // a TS object literal
export function readLayoutLiteral(code: string): string | null;               // for tests: the literal's text

// log.ts
export type LoggedEvent =
  | { event: 'tilt'; payload: PadEvents['tilt'] } | { event: 'point'; payload: PadEvents['point'] }
  | { event: 'shake'; payload: PadEvents['shake'] } | { event: 'zone'; payload: PadEvents['zone'] }
  | { event: 'status'; payload: PadStatus };
export function eventLine(e: LoggedEvent): string;                 // "tilt { steer: 0.42, pitch: -0.10 }"
export interface EventLog { readonly lines: readonly { id: number; text: string }[]; readonly lastAt: Record<string, number>; readonly next: number }
export function logEvent(log: EventLog, e: LoggedEvent, now: number): EventLog; // tilt and point at most every 250 ms
export const LOG_SIZE = 5;

// bridge.ts
export interface FrameApi { attach(channel: Channel, room: string): void; frame(frame: MotionFrame): void; press(index: number, down: boolean): void }
export interface PageApi { ready(api: FrameApi): void; key(event: { key: string; down: boolean; repeat: boolean }): void }
export const BRIDGE_KEY = '__hallowandWorkshop';
```

## Data models

`Design` is the whole state of the left column. `toLayout` always returns `{ orientation, gestures, title: app, theme, zones, display }` (`display` left out when empty), so the presets compare equal to the sample layouts with `toEqual`.

Ids: a new button is "Button" / `button`, then `button-2` and so on. A label edit re-derives the id from the label: lowercase letters and digits, other runs become `-`, trimmed, at most 16 characters; empty becomes the fallback; a clash gets `-2`, `-3`. Read-outs work the same with "Read-out" / `readout`.

## Correctness properties

1. **Always a valid layout.** For any start preset and any sequence of actions (including bad indexes, long, empty or odd labels), `toLayout` passes the protocol's layout check (`decode` of a `layout` message gives the same layout back), ids are unique and match `/^[a-z0-9]+(-[a-z0-9]+)*$/`, labels are 1 to 16 characters, there are at most 6 buttons and 6 read-outs, and motions are a subsequence of tilt, point, shake. _Validates 2.4, 2.5, 2.6, 2.7._
2. **The code holds the layout.** For any reachable design, the layout literal inside `writeCode(design)` reads back to exactly `toLayout(design)`. _Validates 6.1, 6.2._
3. **Handlers match the design.** For any reachable design, the code has `pad.on('tilt'` / `'point'` / `'shake'` exactly for the chosen motions, `pad.on('zone'` exactly when there is a button, and a `case '<id>'` for every button id and no other. _Validates 6.3._
4. **Edits stay local.** For any design and any edit to one button or read-out, every other button and read-out is unchanged. _Validates 2.2, 2.3._
5. **The event list stays short and in order.** For any sequence of events and times, the log holds at most 5 lines, newest first, and ids rise. _Validates 5.3._
6. **The starter runs as written.** For any reachable design, the starter script parses as a module body, its layout reads back to exactly `toLayout(design)`, and the page has exactly one closing script tag. _Validates 10.2 to 10.4._

Example tests: presets equal `LAST_RIDE_LAYOUT` and `CLICKER_LAYOUT`; the blank preset; limits; `eventLine` for each event; the code for each preset and an edited design type-checks with the repo's `tsc` against `kit/src/index.ts`; `workshop.css` uses tokens only and animates only transform and opacity.

## The hosted module and the starter (issue #81)

- `kit/src/standalone.ts` re-exports `kit/src/index.ts` and puts `kit.css` (which pulls in the tokens and fonts) into one `<style data-hallowand-kit>` tag. `rebaseCssUrls` points `url(/...)` at the module's own origin, so fonts load on any page. The browser fetches only the Latin font files it needs.
- `vite.config.ts` adds the input `hallowand`, keeps entry exports (`preserveEntrySignatures: 'exports-only'`) and names that one entry `kit/hallowand.js`. Other names keep the default `assets/[name]-[hash].js`. The module imports its shared chunks by relative path, so it works from any origin that may read the site (the live site sends `Access-Control-Allow-Origin: *`).
- `pairOrigin(pageOrigin, import.meta.url)` picks the phone page's origin: the module's when it is http or https and differs from the page's; otherwise the page's, as before.
- `starter.ts` writes the page from the same `layoutLiteral` as the code tab. The Workshop passes its own origin plus `/kit/hallowand.js` (the source entry in development).
- `startPreset(search)` reads `?start=wheel|remote|blank` from the address; anything else gives `wheel`.

## Code for any page (issue #92)

- `kitModuleUrl(origin, dev)` in `starter.ts` is the one place that works out the kit's address: `origin + '/kit/hallowand.js'`, or the source entry `/kit/src/standalone.ts` in development. The starter page and the "Any page" code both use it.
- `writeCode(design, { kitImport })` already writes plain JavaScript: no types, no TypeScript-only syntax. "Any page" passes the kit's address as `kitImport`; "This repo" passes nothing and keeps `KIT_IMPORT`. So both forms share one writer, and the layout and handlers are the same.
- `codeForm(form, design, kitUrl)` returns `{ code, file, where }` for the chosen form. It is pure, so tests cover both forms. `page.ts` keeps the chosen form, paints that code, and Copy copies it.
- The choice is a `ws-seg` segmented control in the code bar, next to the file label. No new colours.
- Property 7. **Both forms carry the same design.** For any reachable design, the "Any page" code parses as a module body, imports from the given address, and its layout reads back to exactly `toLayout(design)`; it differs from the "This repo" code only in the import line. _Validates 11.2, 11.4._

## Controls row and pasted code (issue #102)

- `hand.ts` already writes the number of shown motions on the row as `data-parts`. The fix is in `workshop.css` only. With `data-parts='3'` each card is `flex: 1 1 0` with `min-width: 0`, capped at `max-content`, with 8 px side padding and an 8 px gap. The tilt track and the aim pad keep their sizes but take `max-width: 100%`, and each card's inner grid column is `minmax(0, 1fr)`, so they shrink with the card. The Shake button gets 10 px side padding so the word fits a third of a 318 px column.
- Why not wrap to a second row: at 1280 x 720 the page does not scroll, so a second row would take about 80 px from the preview phone. Shrinking the track and the pad costs nothing there. The arrow keys and Space still work at any size.
- With one or two motions nothing changes, because every new rule is under `[data-parts='3']` or is a `max-width` that only bites when the card is narrower than its content.
- `safeScript` moves from `starter.ts` to `codegen.ts`, and `writeCode` returns through it. `starter.ts` re-exports it, so the starter and the shown code share it. In a JavaScript string `<\/` reads as `</` and `<\!` as `<!`, so the layout still reads back exactly (properties 2 and 7 keep passing). A button label also lands in a line comment, where the extra backslash is harmless.
- Property 8. **Pasted code never ends its own script tag.** For any reachable design, plus names and labels that hold `</script>`, `</SCRIPT` or `<!--`, neither form of the code matches `/<\/script/i` or holds `<!--`, the code still parses as a module body, and its layout reads back to exactly `toLayout(design)`. _Validates 13.3._

## A true neutral pose after the hold changes (issue #104)

- The ghost pose maths holds the phone flat when the layout has Point (the remote pose) and upright otherwise (the wheel pose, by orientation). The kit takes its neutral pose from the first frame and keeps it when only the motions change, which is right for a real phone. In the Workshop the hand jumps from one hold to the other, so the old neutral pose made pitch read 1.00 and the pointer sit at the edge.
- `hold.ts` (pure): `holdFor(layout)` names the hold (`remote`, `wheel-portrait`, `wheel-landscape`), and `holdChanged(before, after)` compares two layouts. `startSettle()` and `settleStep()` count `SETTLE_FRAMES` (3) frames down and say, once, when to re-centre. The wait lets a frame from the old hold that is still on its way arrive first, so it cannot become the neutral pose.
- `page.ts`: `apply` starts the count when the hold changed. A `raw` listener on the preview pad steps it and calls `pad.recenter()` on the frame that ends the wait. `recenter()` is the kit's public call, so nothing in the session changes. The real pad is left alone.
- `hand.ts`: with Point off, the aim goes back to null (the middle) and the dot to the middle of its pad.
- Property 9. **The hold names the pose, and the preview re-centres once per change.** For any two layouts, the ghost frames at rest have the same angles exactly when `holdChanged` is false. For any run of hold changes and frames, `settleStep` says "re-centre" once for each change that is followed by at least 3 frames, on the third frame, and never otherwise. _Validates 14.1, 14.2._

## A design with Point is upright (issue #106)

- Point reads `alpha` and `beta` with the phone's top edge towards the screen. A sideways pad reads steer along the phone's long axis, for a phone held like a wheel. With both, the ghost's flat remote hold rolls on an axis that sideways tilt does not read: the tilt track gave steer 0.00, and aiming up and down moved steer instead.
- `model.ts`: `sidewaysAllowed(design)` is true when the design has no Point. In `reduceDesign`, switching Point on sets the orientation to `portrait`, and an `orientation` edit to `landscape` is refused while Point is on. The presets already fit the rule (the wheel has no Point, the remote is upright).
- `form.ts`: the Sideways option is disabled while `sidewaysAllowed` is false, and a note under the motions says "Point holds the phone like a remote, so the pad stays upright." The option names the note with `aria-describedby`.
- `workshop.css`: an option marked `aria-disabled` in a two-way switch has its word dimmed (the colour only, so its focus ring stays at full strength) and has no pointer. It is not given the `disabled` attribute, so the Tab key still reaches it. The focus ring of every option in a two-way switch is drawn inside the option (`outline-offset: -3px`), because the box around the options has `overflow: hidden` and cut a ring drawn outside.
- The hold changes from sideways wheel to remote when this happens, so the preview re-centres (issue #104).
- Property 10. **No reachable design is sideways with Point.** For any preset and any run of edits, the design is not both `landscape` and pointing; switching Point on always gives `portrait`; and with Point off, an orientation edit is applied as given. _Validates 15.1, 15.2, 15.3._

## Every focus ring shows whole (issue #108)

- The ring is 3 px wide and 2 px away from its control, so it needs 5 px of room on every side.
- A tab sits 1 px from the top and one side of its column, and the column has `overflow: hidden`. `.ws-tab:focus-visible` draws the ring inside the tab (`outline-offset: -3px`), as the two-way switches do.
- The Design column and each panel scroll. When Tab moved to a control at the edge, the browser scrolled just far enough to show the control, not its ring. `scroll-padding: 8px` on `.ws-col--design` and `.ws-panel` makes it leave room. In a narrow window the columns stack and the page scrolls instead, so `html` gets the same.
- Checked by a script that presses Tab through the page in each state and compares each ring with the boxes that can cut it. No test can see this without a browser, so the unit tests only hold the four rules in place.


## Every control stays inside the Design column (issue #116)

- A row in the basics group is a name (88 px), a space (8 px) and the control. With a 320 px column, a 1 px border and 16 px side padding, the control had 190 px. The Accent switch was 203 px, so it ended 14 px past the padding.
- The column is not made wider: at 1366 px that took 16 px from the phone column, the aim hint wrapped and the preview phone shrank. The room comes from padding instead.
- `.ws-col--design` gets 14 px side padding, the same as the panels on the right (194 px for the control). `.ws-seg__opt` gets 8 px side padding and 5 px after the dot (the switch is 191 px).
- The style test adds up both numbers from the rules. The one number it cannot read from the CSS is the width of the dots and words, which is measured in Chrome and kept as a constant in the test.

## Error handling

- `reduceDesign` never throws; a bad action returns the design unchanged.
- `connect()` rejecting: the preview shows "The phone would not wake. Reload to try again." and the form keeps working. A real phone that drops: the kit's own overlay and toast speak; the Workshop shows "Real phone: away" and keeps the preview.
- Clipboard refused: the code is selected instead and the button says "Press Ctrl+C".

## Testing strategy

Unit tests in `tests/unit/kit-workshop*.test.ts`, property tests in `tests/property/kit-workshop*.property.test.ts`, fast-check with `numRuns: 200` or more. No test touches the DOM or the network. The DOM files are checked by pictures at 1280 x 720 and 1440 x 900.

## Assumptions

- The `hallowand` import alias (#71) is on `main`, so `KIT_IMPORT` is `'hallowand'`. The older name `planchette` still resolves. One constant changes it.
- `kit/src/pad/main.ts` runs on import, so `frame.ts` repeats its small loop (start, join, send, pointer, resize) instead of importing it. `frame.ts` reads motion from the page, never from sensors.
