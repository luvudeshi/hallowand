# Requirements: kit-pad (the phone controller page)

## Introduction

The pad is the page a phone opens after it scans the QR code: `/kit/pad/?r=CODE`. Apps never write phone code. The pad joins the room, sends its capabilities, and renders whatever `PadLayout` the screen sends: zones to press, read-outs to glance at. It streams motion only when the layout asks for a gesture.

It must be usable without looking at it. Thumbs find zones by position, so the same area name always lands in the same place.

Sources: `.kiro/steering/tech.md` (contract, protocol), `sensors.md` (points 1, 5, 6, 7), `design.md` (tokens, voice), `.kiro/specs/kit-protocol/`, and the specs on `task/2-transport` and `task/3-gestures`.

## Glossary

- **Viewport**: the browser's visible area on the phone, in CSS pixels.
- **Stage**: the pad's own drawing area. It is the viewport, turned by 0, 90 or -90 degrees.
- **Safe rect**: the stage minus the phone's safe-area insets (notch, home bar).
- **Strip**: the status line at the top of the safe rect.
- **Panel**: the part of the stage that holds the read-outs.
- **Side**: which way a sideways phone is held, taken from the sign of `up[0]`. `1` means the top edge points to the user's left.
- **Link**: the state of the connection to the screen: `idle`, `joining`, `open`, `reconnecting`, `lost`, `ended`, `no-table`.

## Requirement 1: Room code and joining

**User story:** As someone who just scanned a QR code, I want the page to find the right table by itself, so that I do not type anything.

1. WHEN the page opens with `?r=` holding a valid room code (after `normaliseRoomCode`) THE pad SHALL start joining that room at once, before the first tap.
2. WHEN the page opens with no `r`, or with an `r` that is not a room code, THE pad SHALL show a five-letter input and a join button.
3. WHEN the person submits text that `normaliseRoomCode` accepts THE pad SHALL join that room.
4. IF the submitted text is not a room code, or the first join still fails with `peer-unavailable` or `timeout` after two more tries (1 s and 2 s later), THEN THE pad SHALL show the input again with "No table by that name. Check the five letters under the code." The extra tries are there because a reloaded phone page can ask in the moment between the screen dropping its old channel and hosting again.
5. WHERE the URL has `dev=tabs` THE pad SHALL join through the broadcast transport, so two tabs of one browser can pair.
6. Reading the URL SHALL be a pure function that never throws and returns either a valid room code or null.

## Requirement 2: The start tap

**User story:** As a phone user, I want one tap to switch everything on, so that I am playing in seconds.

1. WHILE the person has not tapped THE pad SHALL show one large button that reads "Tap to let the spirits feel your hand." with the small line "(this lets the page read motion)".
2. WHEN the button is pressed THE pad SHALL call `requestPermission()` inside that user gesture when `needsPermission()` is true, and SHALL treat motion as granted without asking when it is false.
3. WHEN the button is pressed THE pad SHALL request a screen wake lock, if the browser has one.
4. WHEN the page becomes visible again after being hidden THE pad SHALL request the wake lock again.
5. IF permission is denied, or no orientation data arrives, THEN THE pad SHALL keep working for taps and, WHERE the layout asks for a gesture, SHALL show "This phone keeps its secrets. Motion is switched off in its settings — you can still tap." The line SHALL have a row of its own under the status strip and SHALL NOT cover a read-out or a zone.
6. THE pad SHALL NOT depend on the Vibration, orientation lock, fullscreen or wake lock APIs. Each is feature-detected and skipped when missing.

## Requirement 3: Handshake

**User story:** As the screen side, I want to know what the phone can do before I send a layout.

1. WHEN the link is open and the person has tapped and the permission answer is known THE pad SHALL send `hello` with `v: PROTOCOL_VERSION`, `caps.vibrate` (true only if `navigator.vibrate` is a function) and `caps.motion` (true only if motion was granted).
2. THE pad SHALL send `hello` at most once per open channel, and SHALL send nothing else on a channel before its `hello`.
3. WHEN `welcome` arrives on an open link THE pad SHALL show the app name and the layout, and SHALL show "It moves." in the strip.
4. WHEN the channel re-opens after a drop THE pad SHALL send `hello` again and wait for a new `welcome`.

## Requirement 4: Placing zones

**User story:** As a player who is looking at the big screen, I want every zone to be huge and always in the same place, so that my thumbs find it blind.

1. THE pad SHALL place zones with a pure function of the layout, the stage size and the safe-area insets.
2. Zones with area `left` SHALL fill a column at the left edge, zones with area `right` a column at the right edge, and zones with area `top`, `center`, `full` and `bottom` SHALL stack between them in that order from top to bottom.
3. WHEN an area has no zone THE pad SHALL give its room to the areas that have one, so a lone zone of any area fills the whole pad.
4. WHEN several zones share a column THE pad SHALL split that column evenly, in layout order.
5. For any layout and any stage, no two zone rectangles SHALL overlap, every zone rectangle SHALL lie inside the stage, and any point SHALL hit at most one zone.
6. WHEN the layout has at least one zone, every point of the safe rect that is not in the strip or the panel SHALL hit exactly one zone (no dead gaps between zones).
7. Zones that touch the left, right or bottom edge of the safe rect SHALL extend to the stage edge, so a thumb at the very edge of the glass still hits.
8. For the Last Ride and Clicker reference layouts, on any stage of at least 360 by 640 CSS pixels (either way up) with insets up to 59 px, every zone SHALL be at least 96 px wide and 96 px tall inside the safe rect.
9. WHEN the layout has read-outs and the stage is taller than wide THE panel SHALL sit above the zones. WHEN the stage is wider than tall THE panel SHALL be a column between the `left` column and the middle stack, where thumbs resting on the edges do not cover it.
10. THE panel SHALL give way before zones do: its height on a tall stage is at most what is left after each zone row has 96 px.

## Requirement 5: Zone touches

**User story:** As an app developer, I want `down`, `up` and `tap` events that match what the thumbs did, with gas and brake able to be down together.

1. WHEN a pointer goes down THE pad SHALL find the zone under it with the hit test from requirement 4 and track that pointer until it goes up or is cancelled. Several pointers SHALL be tracked at the same time.
2. THE pad SHALL turn pointer phases into zone events with the zone helper from the gestures spec: `hold` zones give `down` and `up`; `tap` zones give `tap` only when released within 250 ms without leaving the zone.
3. THE pad SHALL send each zone event as a reliable `zone` message.
4. WHILE a pointer is down on a zone THE zone SHALL light up from the touch point in the theme accent. A `tap` zone SHALL go dark again when the pointer leaves it.
5. WHEN the page is hidden, the layout is replaced, or the stage turns THE pad SHALL release every tracked pointer and send `up` for each held `hold` zone.
6. WHEN the link closes THE pad SHALL forget every tracked pointer without sending.
7. For any sequence of pointer events followed by a release, the number of `down` messages SHALL equal the number of `up` messages for each `hold` zone.
8. Zones SHALL NOT scroll, select text, open the callout menu or zoom the page when touched.

## Requirement 6: Read-outs

**User story:** As a player, I want to glance at speed or my speaker notes on the phone.

1. THE pad SHALL render one read-out per `DisplaySpec`, with its `label` (or its `id` when there is no label): `text` and `number` as mono text, `meter` as a bar, `image` as a thumbnail, `notes` as a scrollable panel of large text.
2. WHEN a `display` message arrives THE pad SHALL update only the read-outs whose id is in the current layout, and SHALL ignore other keys.
3. A `meter` value SHALL be read as a fraction of full and clamped to 0..1 (the contract does not give a range; 0..1 is this spec's reading). A value that is not a finite number SHALL show as 0.
4. An `image` value SHALL be shown only if it is a string that starts with `data:image/`. Anything else SHALL show no picture, so the page never loads a remote address.
5. `notes` text SHALL be at least 20 px and SHALL scroll inside its own panel without moving the page.
6. WHEN a new layout arrives THE pad SHALL keep the values of read-outs whose id and kind are unchanged and drop the rest.

## Requirement 7: Turning for landscape layouts

**User story:** As a driver holding the phone sideways with rotation lock on, I want the labels to read upright.

1. WHEN the layout is `landscape` and the viewport is taller than wide THE pad SHALL turn its stage by 90 degrees when the side is `1` (`up[0] > 0`) and by -90 degrees when the side is `-1`.
2. WHEN the layout is `portrait`, or the viewport is already wider than tall, THE pad SHALL NOT turn the stage.
3. THE side SHALL change only when `|up[0]|` is at least 0.35, so a phone lying flat or held upright does not flip the page. Before any frame the side is `1`.
4. Pointer positions SHALL be mapped from the viewport to the stage by a pure function that is exact and reversible for all three rotations.
5. Safe-area insets SHALL turn with the stage, so the notch is avoided on whichever stage edge it lands.

## Requirement 8: Motion

**User story:** As a presenter, I do not want my phone streaming sensor data when the app only needs taps.

1. THE pad SHALL send `motion` messages only while the link is open, `hello` has been sent, a layout is shown, and that layout lists at least one gesture.
2. THE pad SHALL send `motion` with `reliable: false`, and every other message reliable.
3. THE pad SHALL read sensors only while motion is granted and the layout either lists a gesture or is `landscape` (the side is needed to turn the stage). Otherwise it SHALL stop reading.
4. THE pad SHALL forward frames from `readMotion` unchanged (60 per second cap, `seq` and `up` come from the sensors module).

## Requirement 9: Messages from the screen

**User story:** As the screen side, I want the phone to do what it is told and never fall over.

1. The page's handling of events SHALL be a pure reducer `(model, event) → [model, effects]` that never throws for any decoded message in any state.
2. WHEN `layout` arrives after `welcome` THE pad SHALL replace the layout.
3. WHEN `vibrate` arrives and `navigator.vibrate` exists THE pad SHALL vibrate with the pattern made safe: finite, whole, non-negative numbers, each at most 5000 ms, at most 32 entries. Where it does not exist THE pad SHALL do nothing.
4. WHEN `ping` arrives THE pad SHALL answer `pong` with the same `t`.
5. WHEN `bye` arrives THE pad SHALL close the channel, stop reading sensors, and show a closing message. It SHALL NOT try to reconnect.
6. Messages that only a phone sends (`hello`, `motion`, `zone`, `pong`), and `layout`, `display` and `vibrate` before `welcome`, SHALL be ignored.
7. Text that `decode` rejects SHALL be dropped without any change on screen.

## Requirement 10: Status and reconnecting

**User story:** As a user whose connection blinked, I want the page to say so and fix itself.

1. WHEN the channel closes without a `bye` THE pad SHALL show "The spirits wandered off. Hold on — calling them back." and join again after 1 s, then 2 s, then 4 s five more times (23 s of waiting in all, a little longer than the screen side's 20 s, so the phone is never the first to give up).
5. Every join after the first SHALL use a new transport object and a join timeout of 4 s, and SHALL be retried on any failure, `timeout` and `peer-unavailable` included. A returning phone that the screen turns away only finds out by timeout, and a closed transport stays closed.
2. WHEN a rejoin succeeds THE pad SHALL go back to the pad with the new `welcome`.
3. IF every rejoin fails, or the first join fails for a reason other than a wrong code, THEN THE pad SHALL show "No answer from the other side. Scan again, or use the virtual phone." with a button that starts over.
4. THE status text SHALL sit in an element with `role="status"` so screen readers announce it.

## Requirement 11: Look and feel

**User story:** As a judge, I want the phone to look like part of the same séance table.

1. All colours, fonts and radii SHALL come from `kit/styles/tokens.css` variables. `kit/styles/pad.css` SHALL contain no colour literal.
2. THE pad SHALL support the themes `ember` (default) and `spectral`, which set the accent used for glows, meters and the start button.
3. Zone labels SHALL be `--font-mono`, uppercase, at least 18 px, on a solid `--ink` plaque so they stay readable while the zone is lit. Each zone SHALL also say `hold` or `tap` in words.
4. Text SHALL meet these floors: read-out values 20 px, notes 20 px, labels and hints 14 px. Every text pair used SHALL have a contrast of at least 4.5:1, computed from the tokens in a test.
5. THE page SHALL respect safe-area insets, SHALL NOT scroll or bounce, and SHALL animate only opacity and transform, inside `prefers-reduced-motion: no-preference`.
6. All copy SHALL follow the voice table in `design.md` word for word where the table has a line.

## Requirement 12: Boundaries and quality

1. Everything except `main.ts`, `view.ts` and `demo.ts` SHALL run in Node with no DOM.
2. Every use of code owned by another issue (transports, sensors, zone helper) SHALL go through `kit/src/pad/kit-adapter.ts`.
3. THE code SHALL use no `any`, no `@ts-ignore` and no console output other than one-line `[planchette]` warnings.
4. Every property in `design.md` SHALL have a fast-check test with at least 200 runs that names the property and the requirement.
5. WHERE the URL has `demo=last-ride` or `demo=clicker` THE pad SHALL run against a small in-page stand-in screen that speaks the real protocol, so the page can be looked at with no second device.

## Look and feel pass (issue #38)

The owner looked at the pad and said it "looks so basic". Requirements 13 to 16 are that pass. They change how the pad looks and when motion starts. They do not change what is sent to the screen. Where they differ from requirements 2.1, 6.1 and 11.4 above, these newer ones win.

## Requirement 13: Motion on by default

**User story:** As an Android or desktop user, I want the pad to work the moment it opens, so that I never tap a screen that asks for nothing.

1. WHERE `needsPermission()` is false THE pad SHALL NOT show the start tap. It SHALL treat motion as granted from the first event, ask for the wake lock at once, and send `hello` as soon as the link opens.
2. WHERE `needsPermission()` is true THE pad SHALL keep the one start tap of requirement 2, because Safari only allows the request inside a tap. The whole screen SHALL be the tap target.
3. THE choice SHALL be made in the reducer from one field of the `start` event (`needsTap`), so both paths are tested without a browser. A `start` without the field SHALL behave as before (tap needed).
4. THE `hello` message, its `caps`, and every later message SHALL be the same on both paths.
5. IF no orientation data arrives on the no-tap path THEN THE pad SHALL fall back as in requirement 2.5.

## Requirement 14: The page feels your hand

**User story:** As a player, I want to see the pad react when I move the phone, so that I trust it is reading my hand.

1. WHERE the layout lists `tilt` and has a read-out panel THE pad SHALL draw a curved horizon with a planchette on it that slides and leans with the steer angle.
2. WHERE the layout lists `point` THE pad SHALL draw a small wisp over the zones that drifts with changes of aim and settles back to the middle when the phone is still.
3. WHERE the layout lists `shake` THE pad SHALL show a short jolt each time a frame is strong enough to count as a shake (the kit's `shakeStep` with `DEFAULT_TUNING`).
4. THE feedback SHALL be worked out by a pure function from the motion frames the pad already reads. Its outputs SHALL be finite and inside -1..1 for any frame.
5. THE feedback SHALL be drawn with `transform` and `opacity` only, at most once per animation frame, and SHALL NOT add a message to the wire.
6. WHILE no motion frame has arrived THE feedback SHALL rest in the middle. In `?demo=` only, a mouse MAY move it, so the page can be looked at on a desktop. THE pad SHALL NOT claim motion works when it does not: the "keeps its secrets" line still shows.
7. WHERE the person prefers reduced motion THE jolt SHALL be a still change of colour, with no movement.

## Requirement 15: Zones that look like things to press

**User story:** As a player, I want each zone to look like an object, so that I know what it does before I read it.

1. A pure function SHALL choose a glyph and a shape for a zone from its id and label, ignoring case, spaces and hyphens: `gas` a flame on a slab; `brake` a tombstone on a slab; `next` an arrow on a leading slab; `back` or `prev` an arrow on a quiet slab; `spotlight` an eye on a round seal; `ink` a quill on a round seal; `recenter` or `re-centre` a planchette charm. Any other zone SHALL get a plain slab and no glyph.
2. THE dress SHALL NOT change a zone's rectangle, its hit area, its `role`, its `aria-label`, its `data-zone` and `data-mode`, or its label text.
3. WHILE a zone is lit THE pad SHALL show a bloom from the touch point, light the glyph in the accent, and press the face in. The change SHALL start within 100 ms.
4. WHILE the link is down THE zones SHALL look dimmed under the reconnecting notice.
5. Every glyph SHALL be drawn in code. No image file.

## Requirement 16: Read-outs with hierarchy, in one world

**User story:** As a player, I want one big number and a few small ones, so that one glance is enough.

1. THE first read-out of the layout SHALL be the hero unless its kind is `notes` or `image`. Its value SHALL be split at the first space: the head is set large in `--font-display`, the rest small beside it.
2. A `text` read-out that is not the hero and whose value reads "N / M" or "N of M" with M from 2 to 6 SHALL also show M lanterns with N lit. The text stays.
3. A `meter` SHALL be drawn as a vial that fills from the bottom. At 1 it SHALL flare and, where motion is allowed, bubble.
4. A read-out whose id or label is `status` SHALL be one calm line with no label.
5. `notes` SHALL read like a paper cue card: `--font-display`, at least 20 px, ink on bone, line height at least 1.4, scrolling inside the card. An `image` SHALL sit in a small frame.
6. Text that does not fit SHALL end with an ellipsis. No text on the pad SHALL be under 16 px.
7. THE status strip SHALL show the link as a flame: filled when connected, an outline that gutters while calling back. The words stay, so colour and shape are never the only sign.
8. THE code, tap, wait, lost and ended screens SHALL share the stage's background (candle glow, engraved board marks, all from tokens, gradients and inline SVG).
9. WHEN the pad first appears it SHALL play one entrance of at most 400 ms. A new layout or a resize SHALL NOT replay it. Reduced motion gets none.

## Round 2 (issue #38): never frozen, a clear arrival

### Requirement 17: The way in never looks frozen

**User story:** As a player who just scanned the code, I want to see that the page is working, so that I do not scan again.

1. THE wait screen SHALL show a loader: the planchette mark inside a ring, and one status line in our voice under the title.
2. THE status line and the ring SHALL follow the real steps: knocking (joining the table), knocking again (a retry), the table has heard (link open, layout not yet here). The ring SHALL show one third, one third, and two thirds. No step is invented.
3. WHERE motion is allowed THE ring SHALL turn (transform only). With reduced motion it is still, and the status line still changes.
4. THE code, tap, wait, lost and ended screens SHALL each appear with one transition of 200 to 400 ms (opacity and transform only). With reduced motion the change is instant and complete.

### Requirement 18: The moment of connection

**User story:** As a player, I want to see the moment my phone becomes the controller, so that I trust it.

1. WHEN the pad first appears THE page SHALL show "It moves." on a solid plaque over the pad for about 1.5 s, then remove it. It SHALL NOT take touches, and it SHALL NOT show again for a new layout, a resize or a reconnect.
2. WITH reduced motion THE plaque SHALL appear and leave without animation.
3. THE plaque SHALL show only when the link is open and the screen has welcomed the phone. The demo screens count: they send a real welcome.

### Requirement 19: Fire in the vial

1. THE meter's fill SHALL carry a flame at its surface that rises with the level (transform only) and flickers where motion is allowed.
2. AT 0 the flame SHALL NOT show. The level itself stays readable from the fill and the tick marks alone.
