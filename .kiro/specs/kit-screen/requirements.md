# Requirements: kit-screen

The screen side of the kit: `connect(options): Promise<Pad>`, the pairing overlay, the reconnect rules and the virtual phone. This is the only thing an app calls.

Sources: `tech.md` (the kit contract, Protocol, Rooms and pairing), `product.md` (principles 1, 3 and 5), `design.md` (pairing overlay, Voice, Accessibility), `sensors.md` (Tilt, Point, Shake), `structure.md` (pure logic is separate from the DOM), the `kit-protocol`, `kit-transport` and `kit-gestures` specs.

Glossary

- **Session**: the pure state machine that turns received text and app calls into events and messages.
- **Driver**: the code around the session that owns the transport, the timers and the screen UI.
- **Greeted**: a channel on which a valid `hello` has arrived.
- **Held zone**: a `hold` zone whose `down` was emitted and whose `up` was not yet.
- **Ghost phone**: the virtual phone. Its copy name comes from `design.md`.
- **Wheel pose / remote pose**: the two neutral poses of the ghost phone (upright like a steering wheel; flat like a TV remote).

## Requirement 1: Public entry point

**User story:** As an app developer, I want one function and the contract types, so that I never import kit internals.

1.1 THE module `kit/src/index.ts` SHALL export `connect(options: ConnectOptions): Promise<Pad>` and everything exported by `kit/src/types.ts`, and nothing else.
1.2 THE `connect` function SHALL return a promise in every case and SHALL NOT throw synchronously.
1.3 WHEN `options.tuning` is given, THE system SHALL merge it over `DEFAULT_TUNING`.
1.4 WHERE no `document` exists (tests in Node), THE `connect` function SHALL run without any screen UI.
1.5 THE screen-side modules SHALL reach the gesture and transport modules through one adapter file, `kit/src/screen/deps.ts`.

## Requirement 2: Room and hosting

**User story:** As a person with a phone, I want the screen to be ready to pair the moment the page opens.

2.1 WHEN `connect` is called, THE system SHALL make a room code with `newRoomCode()` and call `host(room)` on the transport.
2.2 WHERE `options.transport` is given, THE system SHALL use it. Otherwise it SHALL use the broadcast transport WHEN the page address has `?dev=tabs`, and the peer transport in every other case.
2.3 IF `host()` rejects with the code `unavailable-id` before any phone has paired, THEN THE system SHALL make a new room code, show it and host again.
2.4 IF `host()` rejects for any other reason before any phone has paired, THEN THE system SHALL retry on the schedule in 8.3 and, WHEN the schedule gives up, SHALL show the gave-up state in 4.6. Only failures in a row count: a `host()` call that waited 10 s or more before it failed starts a new count.
2.5 THE system SHALL pair one phone at a time. WHEN a newer channel replaces an older one, THE system SHALL close the older one and ignore anything it delivers afterwards.

## Requirement 3: Pairing overlay

**User story:** As a first-time user, I want to see what to scan and what to do if I have no phone, in one glance.

3.1 WHEN `connect` is called in a browser, THE system SHALL draw the pairing overlay inside `options.mount`, or inside `document.body` when no mount is given.
3.2 THE overlay SHALL show a QR code of `pairUrl(origin, room)` inside a planchette-shaped frame: a rounded teardrop with a circular window.
3.3 THE overlay SHALL show the room code in the mono font, beside the frame on a wide mount and under it on a narrow one, and the line "Scan to summon your phone."
3.4 WHERE `options.virtual` is not `false`, THE overlay SHALL show a button with the text "No phone? Borrow a ghost one."
3.5 THE QR code SHALL be dark modules on a light ground with a quiet zone of at least 2 modules, and SHALL fit wholly inside the circular window.
3.6 THE overlay SHALL be usable at 1280x720 and at 1024x600 without scrolling, with text of 18 px or more at 1280x720.
3.7 Every control in the overlay SHALL be reachable by keyboard and SHALL show a focus ring in `--spectral`.
3.8 THE overlay styles SHALL use only variables from `kit/styles/tokens.css` for colour and type.
3.9 WHERE the page address has `?dev=tabs`, THE overlay SHALL also show a link that opens the pad page for this room in a new tab.
3.10 THE room code and the words SHALL be on screen with the overlay's first paint. They SHALL NOT wait for the QR code or for an animation. The QR code SHALL fill in when it is ready.

## Requirement 4: Connecting and status

**User story:** As an app developer, I want a `Pad` as soon as a phone is there, and honest status after that.

4.1 WHEN a valid `hello` arrives on a channel, THE system SHALL send `welcome` with `PROTOCOL_VERSION`, `options.app` and the current layout, and SHALL then send the remembered display values, if any.
4.2 WHEN the first `hello` arrives, THE system SHALL resolve the promise with a `Pad` whose `status` is `connected` and whose `kind` is `phone` for a real transport and `virtual` for the ghost phone.
4.3 WHEN the phone connects, THE overlay SHALL show "It moves.", light the frame's window in `--spectral`, and lift away in 400 ms.
4.4 WHILE the user prefers reduced motion, THE overlay SHALL cross-fade and SHALL NOT move.
4.5 WHEN the channel closes while the status is `connected`, THE system SHALL set the status to `reconnecting`, emit `status`, and show "The spirits wandered off. Hold on — calling them back."
4.6 WHEN reconnecting gives up, THE system SHALL set the status to `closed`, emit `status`, and show "No answer from the other side. Scan again, or use the virtual phone." with a "Scan again" button and, WHERE `options.virtual` is not `false`, the ghost phone button.
4.7 WHEN a `hello` arrives while the status is `reconnecting` or `closed`, THE system SHALL set the status to `connected` and emit `status` on the same `Pad`.
4.8 WHEN "Scan again" is pressed, THE system SHALL make a new room code, show the pairing overlay again and host on it.
4.9 THE `status` event SHALL fire only when the status changes.
4.10 IF text arrives that `decode` rejects, THEN THE system SHALL ignore it, except that a `hello` with the wrong version SHALL be answered with `bye`.
4.11 WHILE a channel is not greeted, THE system SHALL ignore `motion`, `zone` and `pong` messages on it.
4.12 WHEN `connect` is called again on a mount whose earlier `Pad` has given up (status `closed`), THE system SHALL close that earlier `Pad` and remove its overlay before drawing the new one. An earlier `Pad` that is connected or reconnecting SHALL be left alone.

## Requirement 5: Motion pipeline

**User story:** As an app developer, I want only the gestures I asked for, in documented ranges.

5.1 WHEN a `motion` message arrives on a greeted channel, THE system SHALL pass its frame to `acceptMotion` and SHALL drop the frame when it is not accepted.
5.2 WHEN a `hello` arrives, THE system SHALL reset the last sequence number to `NO_SEQ`.
5.3 FOR every accepted frame, THE system SHALL emit `raw` with the frame, then run the recognisers named in `layout.gestures`, in the order tilt, point, shake, and emit each event they return.
5.4 THE system SHALL NOT run a recogniser that is not named in `layout.gestures`.
5.5 THE system SHALL calibrate on the first accepted frame after each `hello`, by calling `calibrate(frame, layout)`.
5.6 Every emitted `tilt` SHALL have `steer` and `pitch` within -1..1, every `point` SHALL have `x` and `y` within 0..1, and every `shake` SHALL have `strength` within 0..1.
5.7 WHEN `Pad.recenter()` is called and a frame has been accepted, THE system SHALL calibrate against the latest accepted frame. WHEN no frame has been accepted yet, it SHALL calibrate on the next one.
5.8 WHERE the pad is the ghost phone, `Pad.recenter()` SHALL calibrate against the ghost phone's neutral pose, so that the dot stays under the mouse.

## Requirement 6: Zones

**User story:** As a game developer, I never want a gas pedal stuck on.

6.1 WHEN a `zone` message arrives whose `id` is not in the current layout, THE system SHALL drop it.
6.2 FOR a `tap` zone, THE system SHALL emit only `tap`. FOR a `hold` zone, THE system SHALL emit only `down` and `up`.
6.3 FOR a `hold` zone, THE system SHALL emit `down` only when the zone is not held, and `up` only when it is held, so that `down` and `up` alternate.
6.4 WHEN the channel closes, WHEN the layout is replaced, or WHEN `Pad.close()` is called, THE system SHALL emit `up` for every held zone.

## Requirement 7: Pad methods

**User story:** As an app developer, I want the `Pad` to behave exactly as the contract says.

7.1 WHEN `Pad.on(event, handler)` is called, THE system SHALL call the handler for each later event of that kind, and SHALL return a function that stops those calls.
7.2 IF a handler throws, THEN THE system SHALL write one `[planchette]` warning and SHALL still call the other handlers.
7.3 WHEN `Pad.layout(layout)` is called, THE system SHALL use the new layout for recognisers and zones at once, send `layout` when connected, and send it in `welcome` at the next `hello`.
7.4 WHEN `Pad.layout(layout)` changes the orientation, THE system SHALL calibrate again on the next frame.
7.5 WHEN `Pad.display(patch)` is called, THE system SHALL remember the values and, when connected, send a `display` message that holds only the values that changed.
7.6 WHEN `Pad.vibrate(pattern)` is called, THE system SHALL send `vibrate` only when connected and the phone's `hello` said `caps.vibrate` is true. In every other case it SHALL do nothing.
7.7 IF a vibrate pattern holds a value that is not a finite number of 0 or more, THEN THE system SHALL do nothing.
7.8 WHEN `Pad.close()` is called, THE system SHALL release held zones (6.4), emit `status` `closed` if the status was not already `closed`, send `bye`, close the channel, stop the ghost phone, remove its UI and clear its timers.
7.9 After `Pad.close()` has returned, THE system SHALL NOT call any handler again, and every `Pad` method SHALL do nothing.
7.10 THE `Pad` methods SHALL NOT throw.

## Requirement 8: Reconnect and liveness

**User story:** As a presenter whose phone went to sleep, I want the screen to wait for it, and to tell me when it stops waiting.

8.1 WHEN the status becomes `reconnecting`, THE system SHALL host again on the same room code.
8.2 THE system SHALL make hosting attempts 1 s, 3 s and 7 s after the drop (waits of 1 s, 2 s, 4 s), and then every 4 s. An attempt is skipped while an earlier `host()` call is still waiting for a phone.
8.3 WHEN 20 s have passed since the drop with no `hello`, THE system SHALL give up (4.6).
8.4 WHILE connected, THE system SHALL send `ping` every 2 s.
8.5 IF three pings in a row go out with no message of any kind received in between, and at least one `pong` was received on this channel earlier, THEN THE system SHALL close the channel and treat it as dropped.
8.6 All timers SHALL go through an injected clock, so that tests use fake time.

## Requirement 9: Ghost phone

**User story:** As a judge at a desk with no phone, I want to try both apps with the keyboard and the mouse.

9.1 WHEN the ghost phone button is pressed, THE system SHALL start a ghost phone that joins through a loopback transport and speaks the same protocol as a real phone: `hello`, `motion`, `zone`, `pong`.
9.2 THE ghost phone SHALL be drawn as a small phone in the bottom right corner of the mount, showing the layout's zones and display values.
9.3 WHERE the layout names `tilt`, the Left and Right arrow keys and the A and D keys SHALL tilt the ghost phone. Holding a key SHALL move the steer angle towards `steerMaxDeg`; letting go SHALL bring it back to 0.
9.4 WHERE the layout names `point`, the mouse position over the mount SHALL set where the ghost phone aims, so that the `point` event follows the mouse.
9.5 WHERE the layout names `shake`, the Space key SHALL send one frame whose acceleration is above `shakeThreshold`.
9.6 THE number keys 1 to 9 SHALL press the zones in layout order. A `hold` zone SHALL send `down` on key down and `up` on key up. A `tap` zone SHALL send `tap` on key down. Key repeat SHALL be ignored.
9.7 THE ghost phone SHALL label each zone with its key and SHALL list the other keys it listens to, in text of 18 px or more for the keys.
9.8 THE ghost phone's frames SHALL be consistent: `up` equals `upVector(beta, gamma)`, `seq` rises by 1 per frame, and all fields are finite.
9.9 WHILE the keyboard focus is in a text field, THE ghost phone SHALL ignore keys.
9.10 WHEN the ghost phone receives `vibrate`, it SHALL show a short buzz on its drawing. It SHALL report `caps.vibrate` as true.
9.11 WHEN the window loses focus, THE ghost phone SHALL release every held key and zone.
9.12 THE app SHALL be able to move the ghost phone with the CSS custom properties `--pl-ghost-right`, `--pl-ghost-bottom`, `--pl-ghost-left` and `--pl-ghost-top` on the mount. With none set it sits 20 px from the right and bottom edges.
9.13 THE ghost phone SHALL have a "Hide the ghost phone" control. Hidden, only a small tab that says "Show the ghost phone" SHALL stay, and the keys SHALL go on working.
9.14 No text on the ghost phone SHALL be smaller than 12 px. A zone label too long for its zone SHALL wrap at a space or a hyphen.

## Requirement 10: Module rules

10.1 THE modules `session.ts`, `pipeline.ts`, `emitter.ts`, `reconnect.ts`, `virtual-model.ts`, `qr.ts` and `copy.ts` SHALL be pure: no DOM, no timers, no network.
10.2 THE screen-side code SHALL use no `any` in exported types, no `@ts-ignore`, and no console output except one-line `[planchette]` warnings.
10.3 Tests SHALL run in Node with no DOM and no network, and SHALL fake every timer.
10.4 Every property in `design.md` SHALL have a fast-check test with 200 runs or more that names the property and the requirement.
10.5 All user-facing text SHALL live in `kit/src/screen/copy.ts` and SHALL match the Voice table in `design.md` where the table has a line for that moment.

## Requirement 11: Round 2, look and feel (issue #45)

**User story:** As a first-time person at the screen, I want to see at a glance what to do, and to see clearly the moment my phone joins.

The owner asked on 4 December for a much stronger look on every screen. The tone in `design.md` and the public API do not change.

11.1 THE pairing overlay SHALL list three steps, "Scan", "Tilt" and "Done", each with one short line. The step the person is on SHALL be marked by its shape and weight, not by colour alone.
11.2 WHILE the QR code is not drawn yet, THE window of the frame SHALL show a loader: the planchette mark, a ring and the line "Setting the table." WHERE motion is allowed the ring SHALL turn, and the loader SHALL wait 300 ms before it shows, so a fast load does not flash.
11.3 IF the QR code cannot be drawn, THEN THE window SHALL say so and point to the room code.
11.4 WHEN the phone connects, THE window SHALL show "It moves." on `--spectral` within 200 ms. WHERE motion is allowed the planchette SHALL turn once and one ring SHALL leave the window. Step 1 SHALL show as done and step 2 as the next thing to do.
11.5 THE overlay SHALL leave in 400 ms, using transform and opacity only.
11.6 WHILE the user prefers reduced motion, every change of state SHALL be instant and complete. Nothing SHALL drift, turn or fade.
11.7 THE overlay SHALL have depth: a warm light behind the planchette, slow fog, grain and a vignette. The QR code SHALL stay dark on light at its round 1 size (3.5 holds).
11.8 THE reconnecting notice SHALL be a solid plaque with text of 18 px or more at 8:1 contrast or better, SHALL carry the loader mark, and SHALL say what to do: "Keep the phone page open."
11.9 THE gave-up state SHALL show the frame with a dark window, the line from the Voice table, and the ways on as buttons with one main button.
11.10 THE ghost phone SHALL look like a small phone: a bezel, a speaker slit and a soft glow from its screen. Its size SHALL stay 208 by 368 px (368 by 208 px in landscape).
11.11 THE ghost phone SHALL teach its keys on its own screen: the steer keys, the shake key and the mouse, each only when the layout names that gesture. A steer key SHALL light while it is held.
11.12 A zone that is pressed SHALL answer at once with the accent fill, a ring and a glow, and its key cap SHALL sink.
11.13 THE card under the ghost phone SHALL show each key hint until that control is first used, then drop it. WHEN no hint is left the card SHALL go.
11.14 Every button SHALL have a hover state, a pressed state (scale 0.97 in 80 ms where motion is allowed) and the 3 px focus ring.
11.15 Every class name, every `data-pl-*` attribute and the `--pl-ghost-*` custom properties of round 1 SHALL stay as they are. A test SHALL check this from the source files.
11.16 `kit.css` SHALL hold no colour of its own, SHALL animate only transform and opacity, and SHALL put every animation and transition inside `@media (prefers-reduced-motion: no-preference)`. A test SHALL check this from the file.

## Requirement 12: Ghost phone final look (issue #70)

**User story:** As a player with no phone, I want the ghost phone's words to be big enough to read and never drawn on top of each other, so that I can follow it at a glance during a race.

12.1 THE ghost phone SHALL never draw one line of its screen over another. IF a read-out wraps THEN the rows under it SHALL move down, not overlap.
12.2 THE ghost phone SHALL show its keys once: in the card next to the phone. The key strip on the phone's own screen SHALL not show. (This replaces the on-screen strip of 11.11.)
12.3 THE hide button, the read-outs and the zone labels SHALL be 16 px or more. The hide button SHALL be in sentence case, as its copy is written.
12.4 IF the words no longer fit the screen THEN THE ghost phone SHALL drop a row (the app name in landscape) rather than shrink the text.
12.5 THE ghost phone SHALL keep its size of 208 by 368 px (368 by 208 px in landscape), so Clicker's layout around it does not move.
12.6 THE pairing address SHALL stay on one line and never break inside a word.

## Requirement 13: Name the real motion (issue #95)

**User story:** As a player, I want the pairing card to tell me the motion this app uses, so that I do not tilt a phone the app never reads.

13.1 THE second step on the pairing card SHALL name the motion the layout uses: "Tilt" if it has tilt, else "Point" if it has point, else "Shake" if it has shake. WITH no motion it SHALL say "Move the phone".
13.2 THE public API and `kit/src/types.ts` SHALL NOT change. The overlay SHALL learn the motions from the layout the kit already holds.
