# Last Ride view: requirements

## Introduction

Last Ride is a Halloween kart race. The player drives a small coffin-shaped kart, with a friendly white
ghost at the wheel, against seven rival racers over three laps of a haunted road, and steers by tilting a
phone like a wheel. The driving rules live in `apps/last-ride/src/logic/` (issue #6, spec `last-ride-logic`).
The race rules (rivals, place, laps, countdown, drift, soul boost, finish) live in `apps/last-ride/src/race/`
(issue #16, spec `last-ride-race`). This spec covers everything the player sees, hears and touches: the
canvas renderer, the HUD, the title, pause, finish and game over screens, keyboard and phone input,
synthesised sound, and the frame loop.

The look is fixed by `.kiro/steering/design.md`: a candle-lit seance table, not a plastic Halloween shop.
It is Halloween everywhere, but handsome: rich, moody and cinematic, never clip-art. Aubergine night, a huge
low harvest moon, ember lanterns and jack-o'-lanterns, spectral wisps, soft fog in layers, slow parallax.
All art is drawn in code and every character is original. All colours come from `kit/styles/tokens.css`
or from tints mixed from those tokens.

Words used below:

- **the view**: the code in `apps/last-ride/src/view/`, `apps/last-ride/src/audio/` and `apps/last-ride/src/main.ts`.
- **the race**: `createRace(seed)` and `stepRace(state, input, dt)` from issue #16, which wrap `createGame`
  and `step` from issue #6. `RaceState.game` is the untouched `GameState`.
- **the snapshot**: the view's own read-only picture of one race state (`RideSnapshot`). Only the adapter
  file knows how to make one from a `RaceState`.
- **the pad**: the `Pad` object that `connect()` from `planchette` resolves with (a real phone or the virtual phone).
- **reduced motion**: the browser reports `prefers-reduced-motion: reduce`.

## Requirements

### Requirement 1: The road and the night

**User story:** As a player, I want to see a haunted road stretching to the horizon under a harvest moon,
so that I can read the bends ahead and feel that I am racing through a Halloween night.

#### Acceptance criteria

1. WHILE a snapshot exists THE SYSTEM SHALL draw the road as a strip of segments projected from a chase
   camera close behind the player's kart to at least 150 metres ahead, with three lanes, lane marks and
   kerbs.
2. WHEN two points on the road are projected THE SYSTEM SHALL place the further one no lower on the screen
   and no wider than the nearer one.
3. WHEN the kart moves sideways THE SYSTEM SHALL move the road the other way on screen, so that the camera
   follows the kart.
4. WHEN the road ahead bends THE SYSTEM SHALL bend the drawn road the same way, using the logic's own
   curvature for each distance.
5. WHILE the kart drives through a bend THE SYSTEM SHALL scroll the horizon layers slowly against the bend,
   each layer at its own rate. The layers shall show hills, a haunted mansion with lit windows, a crooked
   church on the ridge, a graveyard and dead trees.
6. THE SYSTEM SHALL fade the road, the roadside and every object into fog with distance, and the fog shall
   never get thinner as distance grows.
7. THE SYSTEM SHALL draw a huge low harvest moon with a soft halo, faint stars, bats crossing the moon, a
   witch crossing the sky now and then, ground fog drifting in layers, and a headlight cone ahead of the kart.
8. THE SYSTEM SHALL split each lap into four sections of equal length, in this order: graveyard, pumpkin
   field, dead forest, mansion gates. Each section shall have its own dense roadside scenery: leaning
   headstones and iron fences; pumpkins and scarecrows; dead trees with hanging lanterns and
   will-o'-the-wisps; gate pillars, hedges and candle posts.
9. THE SYSTEM SHALL place roadside scenery by a fixed rule of the road position, never on the road itself,
   so that the same stretch of road looks the same on every lap and every run.
10. THE SYSTEM SHALL mark both kerbs with rows of glowing jack-o'-lanterns.
11. WHEN a lap line is in view THE SYSTEM SHALL draw a finish arch made of bones over the road there, with
    floating candles beside it.

### Requirement 2: Karts, rivals, obstacles and lanterns

**User story:** As a player, I want to tell at a glance which kart is mine, who each rival is, what is a
hazard and what is a pickup, so that I can race, dodge and collect.

#### Acceptance criteria

1. THE SYSTEM SHALL draw the player's kart from behind: a small coffin-shaped kart driven by a friendly
   little white ghost, at the lateral position the snapshot gives, leaning a little into the steering.
2. WHEN the snapshot lists a rival ahead of the camera THE SYSTEM SHALL draw it at its road position as one
   of seven characters, each in its own coffin kart with its own accent and its own outline: witch,
   skeleton, pumpkin-head, vampire, mummy, scarecrow, reaper.
3. WHEN the snapshot lists an obstacle ahead of the camera THE SYSTEM SHALL draw it at its road position:
   a pumpkin, a fallen headstone, a drifting ghost or a lantern, each with its own shape.
4. WHEN an object is further away THE SYSTEM SHALL draw it no larger than a nearer one of the same kind,
   and THE SYSTEM SHALL draw objects from far to near so that nearer ones cover further ones.
5. WHEN a hazard is marked `spent` THE SYSTEM SHALL draw it knocked over and dimmed.
6. WHILE the kart is invulnerable THE SYSTEM SHALL show it by a steady change of the kart (a dimmed body
   with a spectral outline), not by colour alone and not by fast flashing.
7. WHILE the player drifts THE SYSTEM SHALL draw the kart angled into the drift with sparks at the rear
   wheels, and the sparks shall be bone at boost tier 1, ember at tier 2 and spectral at tier 3.
8. WHILE a boost burst is active THE SYSTEM SHALL draw a flame trail behind the kart and speed lines at the
   edges of the screen.
9. WHEN the brake is held THE SYSTEM SHALL brighten the tail lights.
10. THE SYSTEM SHALL draw every shape in code. It shall load no image, sprite or audio file, and no
    character shall copy another game's character, logo or mascot.

### Requirement 3: The HUD

**User story:** As a player, I want to read my place, lap, time, boost, speed, lives and lanterns without
looking away from the road, so that I know how the race is going.

#### Acceptance criteria

1. WHILE a race is in progress THE SYSTEM SHALL show a large place badge with the ordinal ("3rd") and the
   number of racers ("of 8").
2. WHILE a race is in progress THE SYSTEM SHALL show the lap as "2 / 3" and the race time in the mono font
   as minutes, seconds and hundredths.
3. WHILE a race is in progress THE SYSTEM SHALL show a boost meter split into three tiers that fills with
   the boost charge, with the tier also given as a number of lit marks.
4. WHILE a race is in progress THE SYSTEM SHALL show the speed in kilometres per hour, the lives as three
   candles (a lit candle for each life left, a snuffed candle with a wisp of smoke for each life lost), and
   the number of lanterns collected.
5. WHILE a race is in progress THE SYSTEM SHALL show a thin progress strip with one mark for each of the
   eight racers at its place along the current lap, the player's mark larger than the rest.
6. THE SYSTEM SHALL keep every HUD plaque fully inside the canvas, and no two plaques shall overlap, at any
   canvas size of 480 by 270 CSS pixels or more.
7. WHERE the canvas is 1280 by 720 CSS pixels or larger THE SYSTEM SHALL draw every HUD label and number at
   18 pixels or more. At smaller sizes no HUD text shall be smaller than 12 pixels.
8. THE SYSTEM SHALL draw HUD text on a solid dark plaque, numbers in the mono font, labels in the UI font,
   and THE SYSTEM SHALL fit each text inside its plaque.
9. IF a number from the snapshot is not finite THEN THE SYSTEM SHALL show 0 in its place.
10. WHILE the countdown runs THE SYSTEM SHALL show it as large numerals in the middle of the screen, then
    "Go" for a moment.
11. THE SYSTEM SHALL draw a cobweb in each top corner of the HUD, behind the plaques.

### Requirement 4: Title, pause, finish and game over

**User story:** As a player, I want clear start, pause and end screens, so that I always know what to press
next and how well I did.

#### Acceptance criteria

1. WHEN the page opens THE SYSTEM SHALL show a title screen over the live scene with the name of the game,
   one line on the keyboard, a start button, a button to summon the phone, and a sound button. Once a
   phone is connected it SHALL also show one line on how to drive with the phone.
2. WHEN the player presses Enter, presses the start button, or presses the gas zone on the pad while the
   title screen is shown THE SYSTEM SHALL start a new race.
3. WHEN the player presses P or Escape during a race THE SYSTEM SHALL pause, and the same key or the
   resume button shall carry on.
4. WHEN the page loses focus or is hidden during a race THE SYSTEM SHALL pause.
5. WHEN the race reports a finish THE SYSTEM SHALL show the place, the race time, the best time, whether
   this is a new best, a results table of all eight racers by name in place order, and a button to ride
   again. A racer still on the road SHALL be shown as "still riding".
6. WHEN the logic reports game over THE SYSTEM SHALL show that the candles are out, the distance covered,
   and a button to ride again.
7. THE SYSTEM SHALL keep the best time and the best score in `localStorage` under one key. The stored best
   time shall never go up and the stored best score shall never go down.
8. IF `localStorage` cannot be read or written, or holds something unreadable, THEN THE SYSTEM SHALL carry
   on with the records held in memory only.
9. WHEN an end screen has been shown for less than 0.8 seconds THE SYSTEM SHALL ignore the gas zone, the
   Enter key and the R key, so that a held input cannot skip the result.
10. THE SYSTEM SHALL make every button reachable by keyboard, with a visible focus ring in `--spectral`.
11. WHEN the player presses R or a "Ride again" button THE SYSTEM SHALL start a new race at once. The
    control SHALL be offered during a race, on the pause screen and on both end screens, because a parked
    player never ends a race. On the title screen R SHALL do nothing.
12. WHILE a race is in progress THE SYSTEM SHALL show small "Pause" and "Ride again" buttons that name
    their keys, placed where they cover no HUD plaque.

### Requirement 5: Keyboard

**User story:** As a judge at a desk with no phone, I want to drive with the keyboard, so that I can try the
game at once.

#### Acceptance criteria

1. WHILE Left or A is held THE SYSTEM SHALL steer left, and WHILE Right or D is held it SHALL steer right.
2. WHILE Up or W is held THE SYSTEM SHALL apply the gas, and WHILE Down or S is held it SHALL brake.
3. WHEN a steering key is pressed or released THE SYSTEM SHALL ease the steering towards its target instead
   of jumping, and the eased value shall stay within -1..1.
4. WHEN Space or Shift is pressed THE SYSTEM SHALL ask the race to spend the soul boost.
5. WHEN the page loses focus THE SYSTEM SHALL treat every key as released.
6. THE SYSTEM SHALL accept the keyboard at all times, whether or not a pad is connected.
7. WHEN M is pressed THE SYSTEM SHALL switch the sound off or on.
8. WHEN Enter or Space is pressed while a button has the focus THE SYSTEM SHALL leave the key to that
   button, so that one press never does two things.
9. WHEN a key press was already taken by the kit's ghost phone (the event says `defaultPrevented`) THE
   SYSTEM SHALL ignore that press, so that no key steers or boosts twice. The ghost phone takes the arrow
   keys, A and D (its tilt), Space (its shake) and 1 and 2 (brake and gas). Every other key SHALL still
   drive the game.

### Requirement 6: Phone

**User story:** As a player, I want to hold my phone sideways like a steering wheel, so that tilting it
steers the kart and a shake fires the boost.

#### Acceptance criteria

1. WHEN the player presses "Summon your phone" THE SYSTEM SHALL call `connect()` from `planchette`, with
   app name "Last Ride", its own pairing layer as the mount, and a landscape layout: gestures
   `['tilt', 'shake']`; zone `brake` (left, hold) and zone `gas` (right, hold); displays `place` (text),
   `lap` (text), `speed` (text), `boost` (meter, labelled "Soul boost") and `status` (text). It SHALL not
   call `connect()` again while it holds a pad or is asking for one.
2. WHEN the pad sends a `tilt` event THE SYSTEM SHALL use its `steer` value as the steering input.
3. WHILE the pad's `gas` zone is held THE SYSTEM SHALL apply the gas, and WHILE its `brake` zone is held it
   SHALL brake.
4. WHEN the pad sends a `shake` event THE SYSTEM SHALL ask the race to spend the soul boost.
5. WHILE a pad is connected THE SYSTEM SHALL send `place` ("3rd of 8"), `lap` ("Lap 2 / 3"), `speed`
   ("142 km/h"), `boost` (a fraction 0..1) and `status` to it with `pad.display()`, no more than 10 times
   a second, and only the values that changed.
6. WHEN the logic reports a `hit` event THE SYSTEM SHALL call `pad.vibrate(80)`. WHEN the race reports a
   `boost` event THE SYSTEM SHALL call `pad.vibrate([40, 60, 40])`. WHEN the race reports a `bump` event
   THE SYSTEM SHALL call `pad.vibrate(30)`.
7. WHEN the pad's status becomes `reconnecting` or `closed` THE SYSTEM SHALL release the pad's gas, brake
   and steering, and pause a race in progress. On `closed` it SHALL keep the pad and its handlers and show
   the pairing layer again, because the kit's "Scan again" revives the same pad.
8. IF `connect()` throws, rejects or never resolves THEN THE SYSTEM SHALL keep running with the keyboard,
   and shall tell the player in one sentence that the keyboard drives.
9. THE SYSTEM SHALL add the keyboard and pad steering together and clamp the sum to -1..1. Gas is on when
   either source asks for it, and so are the brake and the boost.
10. WHILE the kit's pairing screen is up THE SYSTEM SHALL show its own button "Drive with the keyboard
    instead" above it, which puts the pairing layer away and hands the focus back to the game.
11. WHEN the pad's gas zone is pressed on the title screen, the pause screen or an end screen THE SYSTEM
    SHALL start or carry on the race, as Enter does.
12. WHEN the countdown ends THE SYSTEM SHALL call `pad.recenter()`, so that the way the phone is held at
    the start means straight ahead.
13. THE SYSTEM SHALL place the kit's ghost phone on the right edge above the speed plaque, clear of every
    HUD plaque, by setting `--pl-ghost-right` and `--pl-ghost-bottom` on the pairing layer.

### Requirement 7: Sound

**User story:** As a player, I want to hear the engine, the lanterns, the bumps and the boost, so that the
race feels alive, but only after I have acted.

#### Acceptance criteria

1. THE SYSTEM SHALL make no sound and create no audio context before the first key press, pointer press or
   pad zone press.
2. WHILE a race is in progress and sound is on THE SYSTEM SHALL play an engine hum whose pitch rises with
   speed and stays within a fixed range.
3. WHEN the logic reports a `lantern` event THE SYSTEM SHALL play a soft chime.
4. WHEN the logic reports a `hit` event THE SYSTEM SHALL play a low thud.
5. WHEN the race reports a `countdown` event THE SYSTEM SHALL play a short low tick, and a higher one on `go`.
6. WHEN the race reports a `boost` event THE SYSTEM SHALL play a rising whoosh, louder for a higher tier.
7. WHEN the race reports `lap` THE SYSTEM SHALL play a two-note bell, WHEN it reports `finish` a short
   rising phrase, and WHEN the logic reports `gameover` a slow low bell.
8. WHILE the game is paused, on the title screen or ended THE SYSTEM SHALL fade the engine out.
9. THE SYSTEM SHALL synthesise every sound with Web Audio.
10. IF Web Audio is missing or the context cannot start THEN THE SYSTEM SHALL carry on silently.
11. WHEN the race reports a `charge` event THE SYSTEM SHALL play a short note, higher for a higher
    tier, and WHEN it reports a `bump` event a short dull knock.
12. THE SYSTEM SHALL remember the sound choice in `localStorage` and carry on without it if storage is
    blocked.

### Requirement 8: The frame loop

**User story:** As a player, I want the game to run smoothly and at the same pace on any screen, so that it
feels fair.

#### Acceptance criteria

1. THE SYSTEM SHALL draw with `requestAnimationFrame` and advance the race in fixed steps of 1/60 second.
2. WHEN a frame takes long THE SYSTEM SHALL run at most 5 race steps for it and drop the rest of the time,
   so that the game can never fall into a catch-up spiral.
3. THE SYSTEM SHALL draw between two race states by blending the distance, the kart position and each
   rival's position, so that motion stays smooth on screens faster than 60 Hz. It SHALL never blend a new
   race with the old one.
4. THE SYSTEM SHALL pass every event of every race step to sound, vibration and the screens exactly once.
5. THE SYSTEM SHALL draw static art (sky, moon, horizon layers, roadside scenery, rival karts) once into
   cached bitmaps and reuse them until the canvas size or pixel ratio changes.
6. THE SYSTEM SHALL hold 60 frames per second on a mid-range laptop at 1280 by 720.

### Requirement 9: Size and pixel ratio

**User story:** As a player on any screen, I want the game to fill the window and stay sharp, so that it
looks right on a laptop, a TV or a projector.

#### Acceptance criteria

1. WHEN the window size or the device pixel ratio changes THE SYSTEM SHALL resize the canvas backing store
   to match and redraw.
2. THE SYSTEM SHALL cap the pixel ratio at 2 and the backing store at a fixed pixel budget, and the backing
   store shall always be at least 1 by 1 pixel.
3. THE SYSTEM SHALL lay out the scene and the HUD from the CSS size of the canvas, so that nothing depends
   on the pixel ratio.

### Requirement 10: Reduced motion and access

**User story:** As a player who is sensitive to motion, I want the game to stay calm, so that I can still
play it.

#### Acceptance criteria

1. WHERE reduced motion is on THE SYSTEM SHALL not shake the screen, not scroll the horizon layers, not bob
   the kart, not fly bats or the witch, and not animate overlay transitions.
2. WHERE reduced motion is on THE SYSTEM SHALL show a boost as a steady glow that cross-fades in and out,
   with no speed lines and no moving flame.
3. WHERE reduced motion is off THE SYSTEM SHALL keep any screen shake under 10 CSS pixels and under half a
   second.
4. THE SYSTEM SHALL announce the start, a hit, a pause, a new lap and the end of a race in a polite live
   region.
5. THE SYSTEM SHALL not rely on colour alone for lives, boost tier, place, hazards, pickups or the
   invulnerable state.

### Requirement 11: Look and voice

**User story:** As a judge, I want the game to look and read like the rest of Hallowand, so that the entry
feels like one thing.

#### Acceptance criteria

1. THE SYSTEM SHALL take every colour from the tokens in `kit/styles/tokens.css`, or from a mix of two
   tokens. The canvas code shall mirror the tokens in one constants file that names `tokens.css`.
2. THE SYSTEM SHALL use `--font-display` for the title, `--font-ui` for copy and `--font-mono` for numbers.
3. THE SYSTEM SHALL draw all text a player must read at 18 pixels or more at 1280 by 720.
4. THE SYSTEM SHALL write copy in sentence case, with no exclamation marks, no emoji, and never blaming
   the player. Every message about a problem shall also say what to do.
5. THE SYSTEM SHALL name no other game anywhere in its text, code or documents.

### Requirement 12: Boundaries

**User story:** As a teammate, I want the view to touch other people's code in one place, so that a rename
costs one edit.

#### Acceptance criteria

1. THE SYSTEM SHALL import the game logic and the race layer in exactly one file,
   `apps/last-ride/src/view/logic.ts`, which turns a race state into the view's own snapshot.
2. THE SYSTEM SHALL import the kit only through `planchette`, and shall import nothing from `apps/clicker`.
3. THE SYSTEM SHALL keep projection, roadside rules, HUD layout and formatting, input mapping, the loop
   accumulator, the screen state machine, record keeping, effect maths and tone maths free of the DOM, so
   that they run in Node.
4. THE SYSTEM SHALL run on the real logic (issue #6) and the real race layer (issue #16), with no stand-in
   left in `view/`. The adapter SHALL make each race with `createRace(seed, { lapLength: 550 })` (about a
   minute), read events from `RaceState.events`, show `RaceState.displaySpeed` as the speed, and place each
   rival at its own `z` and `x`.

### Requirement 13: The app explains itself

**User story:** As a newcomer opening `apps/last-ride/`, I want a short README, so that I know what the app
is and how to run it.

#### Acceptance criteria

1. THE SYSTEM SHALL ship `apps/last-ride/README.md` that says what the game is, how to run it, the
   controls for phone and keyboard, and how it uses the kit.

## Round 2: HUD, title, loader and results (issue #47)

Round 2 changes only what is drawn on top of the world. The world itself may be the 2D road of this spec
or the 3D scene of `.kiro/specs/last-ride-3d/`, so every word of the HUD sits on a solid plaque. The
earlier requirements stay in force unless a criterion below says otherwise.

### Requirement 14: Loader

**User story:** As a player, I want to see that the game is getting ready, so that I never look at a blank
or frozen page.

#### Acceptance criteria

1. WHEN the page opens THE SYSTEM SHALL show a loader over everything else: the planchette mark, a ring
   that fills with progress, a percent in the mono font and one status line in our voice.
2. THE SYSTEM SHALL offer one function that sets the loader's progress from 0 to 1 (with an optional
   status line) and one that finishes it, so that the code that builds the world can drive it.
3. IF the progress given is not finite or lies outside 0..1 THEN THE SYSTEM SHALL clamp it, and the ring
   SHALL never run backwards while the loader is up.
4. WHEN the loader finishes THE SYSTEM SHALL fade it away in 320 ms with opacity only. WHERE the user
   prefers reduced motion THE SYSTEM SHALL remove it at once.
5. IF nobody reports progress for 15 seconds THEN THE SYSTEM SHALL finish the loader by itself, so that a
   stuck step cannot hide the game for good.

### Requirement 15: Title, round 2

**User story:** As a first-time player, I want one obvious button and a short hint of the keys, so that I
am racing within seconds.

#### Acceptance criteria

1. THE SYSTEM SHALL show one main button ("Start the race"), and "Summon your phone" and the sound button
   in a quieter style beside it.
2. THE SYSTEM SHALL show the keys as one compact strip (steer, gas, brake, boost), with an "All controls"
   button that opens the full list in place and closes it again.
3. THE SYSTEM SHALL set the title text on a dark gradient that keeps it readable over a moving scene, and
   the title column SHALL stay left of the player's kart at 1280 by 720 and at 1920 by 1080.
4. WHEN a phone is connected THE SYSTEM SHALL replace the key strip with the phone's controls.
5. THE SYSTEM SHALL keep the ids, labels and aria labels of the round 1 buttons.

### Requirement 16: HUD for a 3D race

**User story:** As a player, I want to read my place, speed and boost at a glance from the corners of the
screen, so that the middle stays clear for the road.

#### Acceptance criteria

1. THE SYSTEM SHALL show the place badge as the ordinal with "of 8" in lettering of 56 px or more at
   1280 by 720. WHEN the place changes THE SYSTEM SHALL pop the badge for 0.45 s (a scale that settles to
   1). WHERE reduced motion is on THE SYSTEM SHALL mark the change with a still outline and no scale.
2. THE SYSTEM SHALL show lap and time at the top centre and the candles for lives at the top right.
3. THE SYSTEM SHALL show the speed as a dial at the bottom right: an arc from 0 to the top speed with the
   number and "km/h" inside it.
4. THE SYSTEM SHALL wrap the soul boost around the dial as an arc of three tiers that fills with the
   charge. WHEN the charge is full THE SYSTEM SHALL draw a glow on the arc and write "Full" beside it, so
   that the state does not rest on colour alone.
5. THE SYSTEM SHALL show a strip at the bottom centre with one mark for each of the eight racers along
   the current lap. Every mark SHALL lie inside the strip, a racer further along the lap SHALL never be
   drawn left of one behind it, and the player's mark SHALL be larger and drawn last.
6. THE SYSTEM SHALL keep every plaque out of the middle third of the screen (the centre block, a third
   wide and a third tall). Only the countdown and hint cards may appear there or beside it, and only for
   a short time.
7. THE SYSTEM SHALL keep every plaque inside the canvas with no two overlapping at 1024 by 576, 1280 by
   720 and 1920 by 1080, and every HUD word SHALL be 18 px or more from 1280 by 720 up.
8. THE SYSTEM SHALL draw every HUD word in `--bone` on a plaque of `--ink` at 0.92 opacity, which keeps
   8:1 contrast over any scene colour (12:1 or more over pure white). `--bone-dim` and `--ember` do not
   reach 8:1 even on solid `--ink`, so they are used for marks and rules, never for HUD words.
9. THE SYSTEM SHALL keep the signatures of `drawHud`, `drawCountdown` and `layoutHud`; new arguments are
   optional.

### Requirement 17: Hint cards at the moment of need

**User story:** As a first-time player, I want each control explained when it first matters, so that I do
not have to read a list before the race.

#### Acceptance criteria

1. WHEN the kart is in its first bend at speed THE SYSTEM SHALL show the card "Hold a hard turn to drift".
2. WHEN the soul boost first fills a tier THE SYSTEM SHALL show the card "Shake to spend it" if a phone
   is driving, or "Press Space to spend it" on the keyboard.
3. WHEN the first sharp bend is a short way ahead and the kart is fast THE SYSTEM SHALL show a brake card.
4. WHEN the player gains a place THE SYSTEM SHALL show a line that names the racer just passed ("Passed
   Rattle"), at most once for each rival in a race.
5. THE SYSTEM SHALL show each card at most once in a race, never two cards at once, and each for no
   longer than 4 seconds of race time, with a gap of 0.5 s or more before the next.
6. WHEN the player does what a card teaches THE SYSTEM SHALL put the card away within 0.8 s.
7. THE SYSTEM SHALL draw the card on a solid plaque at the right edge, below the top row, where it never
   covers the player's kart or another plaque.
8. THE SYSTEM SHALL decide which card shows in a pure function of the snapshots, timed on the race clock,
   so that a paused race holds its card.

### Requirement 18: Countdown with weight

**User story:** As a player, I want the start to feel like a start, so that I know the exact moment to go.

#### Acceptance criteria

1. WHILE the countdown runs THE SYSTEM SHALL draw each numeral very large on a dark disc, scaled down and
   faded in on its beat, with a ring that closes over the second and three candles that light one per beat.
2. WHEN the race starts THE SYSTEM SHALL show "Go" in `--spectral` for 0.9 s with a ring that opens out.
3. WHERE reduced motion is on THE SYSTEM SHALL show plain numerals and "Go" with no scaling and no moving
   ring.

### Requirement 19: Pause and results, round 2

**User story:** As a player, I want calm pause and end screens that tell me how it went and what to press.

#### Acceptance criteria

1. WHILE paused THE SYSTEM SHALL show a plaque with "Paused", one line, and three controls: carry on (the
   main button), ride again and sound.
2. WHEN the race is finished THE SYSTEM SHALL show the finishing order of all eight with times, the
   player's row marked by an outline and the word "You", the race time and best time, one line in our
   voice that fits the place (first, the podium, mid-pack, the back), and one main button, "Ride again".
3. WHEN the candles go out THE SYSTEM SHALL show the distance, one line in our voice and "Ride again".
4. WHEN an end screen or the pause screen opens THE SYSTEM SHALL move keyboard focus to its main button.
5. THE SYSTEM SHALL write every line in sentence case with no exclamation mark and no blame.

### Requirement 20: Buttons and motion

**User story:** As a player, I want every button to answer my press, and no motion I did not ask for.

#### Acceptance criteria

1. THE SYSTEM SHALL give every DOM button a hover state, a press state (scale 0.97 in 80 ms) and a 3 px
   focus ring in `--spectral` with a 3 px offset.
2. THE SYSTEM SHALL animate only transform and opacity, and only inside
   `@media (prefers-reduced-motion: no-preference)`. With reduced motion every change is instant and
   complete.
3. WHEN a panel opens THE SYSTEM SHALL bring it in over 280 ms.
4. THE SYSTEM SHALL keep the phone read-outs `place`, `lap`, `speed`, `boost` and `status` with the same
   ids and formats as round 1.

## First minute: phone first, clear choices (issue #57)

A judge has a few minutes and nobody to ask. The page must lead them to a controller first, tell them
their choices plainly, and then say how to drive with the one they picked. Nothing here changes the
race, the HUD or the kit.

### Requirement 21: The title leads to the controller

**User story:** As someone who has never seen this, I want the first button to take me to the phone
step, so that I find out the phone is the wheel before I race.

#### Acceptance criteria

1. THE SYSTEM SHALL give the title one main button, "Choose your controller", and WHEN it is pressed
   THE SYSTEM SHALL open the controller step, not the race.
2. THE SYSTEM SHALL show three numbered steps under the title: scan, hold like a wheel, race.
3. WHEN a pad is already connected and the title's main button is pressed THE SYSTEM SHALL go straight
   to the how-to card.
4. THE SYSTEM SHALL list the C key (view) and the V key (night look) under "All controls".

### Requirement 22: One choice of controller

**User story:** As a judge, I want to see my three ways to drive at once, each in one sentence.

#### Acceptance criteria

1. THE SYSTEM SHALL show the kit's pairing overlay as the hero of the controller step, with its QR code
   and its "No phone? Borrow a ghost one." button.
2. THE SYSTEM SHALL show one line over the overlay that names the three choices: a phone, a ghost
   phone, or the keyboard. The button "Drive with the keyboard instead" sits right under the kit's own
   button, so the two read as one list. The kit's files do not change.
3. THE SYSTEM SHALL never hide the keyboard button while the controller step is open, and SHALL put
   keyboard focus on it, so three presses of Enter reach the race.
4. WHILE the controller step is open THE SYSTEM SHALL hide the screen under it from the keyboard and
   from screen readers.

### Requirement 23: How to drive

**User story:** As a judge, I want three lines on how to drive with what I chose, then one button.

#### Acceptance criteria

1. WHEN a phone connects, the ghost phone is borrowed or the keyboard is chosen THE SYSTEM SHALL show
   one "How to drive" card for that controller.
2. THE SYSTEM SHALL give the card at most three lines, each with a small drawn icon and text of 18 px
   or more, in sentence case with no exclamation mark.
3. THE SYSTEM SHALL word the phone card to match the pad: held sideways, tilt to steer, Gas on the
   right, Brake on the left, shake for the soul boost.
4. THE SYSTEM SHALL word the ghost phone card to match its keys: left and right arrows, 1 for Brake,
   2 for Gas, Space to shake.
5. THE SYSTEM SHALL give the card one main button with keyboard focus on it: "Start the race", or
   "Carry on" when a race is paused under it. Enter presses it. Holding Gas on a pad does the same.
6. THE SYSTEM SHALL offer "Change controller" on the card as a quiet button.
7. IF no phone can be asked for THEN THE SYSTEM SHALL show the keyboard card with one line that says so.

### Requirement 24: Results lead somewhere

**User story:** As a judge who has finished a race, I want to know what to do next.

#### Acceptance criteria

1. THE SYSTEM SHALL keep "Ride again" as the one main button on both end screens.
2. THE SYSTEM SHALL offer "Change controller", which opens the controller step again.
3. THE SYSTEM SHALL offer two links: "Try Clicker next" to `/apps/clicker/` and "Home" to `/`.

### Requirement 25: Never far from the race

**User story:** As someone with no phone, I want to be racing in three presses.

#### Acceptance criteria

1. THE SYSTEM SHALL reach the race from the title in at most three presses with the keyboard, and in at
   most three with the ghost phone.
2. THE SYSTEM SHALL keep the steps as a pure reducer (`setup.ts`), with the controller step and the
   how-to card as a layer over the screens, so the screen reducer does not change.
3. WHEN a race starts or is carried on THE SYSTEM SHALL close the layer.

### Requirement 26: The loader tells the truth

**User story:** As a visitor, I want the loader to stay until the road can be drawn.

#### Acceptance criteria

1. THE SYSTEM SHALL feed the loader in honest steps around the start of the 3D world: before it is
   built, after it is built, and after its first frame is drawn.
2. THE SYSTEM SHALL give each step a line in the house voice, then finish the loader.
3. IF the world cannot start THEN THE SYSTEM SHALL still finish the loader.
4. IF the page gets no animation frame (a tab in the background) THEN THE SYSTEM SHALL carry on after a
   short wait, so the loader does not stay up.

### Requirement 27: Short lines, and a name

**User story:** As a judge, I want to take in each screen in about three seconds.

#### Acceptance criteria

1. THE SYSTEM SHALL keep every line of the title, the controller step and the how-to card to twelve
   words at most, with at most three steps on a screen. Icons carry the rest.
2. THE SYSTEM SHALL call the player's character Kiro, the ghost in the coffin kart, at most once on a
   screen: in the title's line and in the how-to card's first line.
3. THE SYSTEM SHALL mark the player's row of the results from the row's `player` flag, never from the
   name in it.
4. WHEN "All controls" is open THE SYSTEM SHALL put the three steps away, so the title still fits a
   screen 720 px high.
5. THE SYSTEM SHALL call the product Hallowand in any new words. A planchette is still the pointer on a
   spirit board, and code names do not change.

### Requirement 28: The how-to card costs no press

**User story:** As a judge with one minute, I want the race to start as soon as I have chosen how to
drive.

#### Acceptance criteria

1. WHEN the keyboard is chosen, the ghost phone is borrowed or a phone connects, and no race is held,
   THE SYSTEM SHALL start the countdown by itself. This replaces the button of Requirement 23.5 on
   that path, and makes the keyboard and the ghost phone two presses from the title, not three.
2. THE SYSTEM SHALL show the how-to lines for that controller over the countdown, in a corner that
   covers neither the kart nor the count, and SHALL fade them between one and two seconds after "Go".
3. THE SYSTEM SHALL give each of those lines a drawing and four words at most.
4. WHEN a phone or the ghost phone connects THE SYSTEM SHALL wait for the kit's "It moves." to lift
   before the countdown starts, and never longer than two seconds.
5. WHILE a race is held (paused) THE SYSTEM SHALL keep the card with its "Carry on" button, and IF no
   phone can be asked for THEN THE SYSTEM SHALL keep the keyboard card with its note and its button.
6. THE SYSTEM SHALL read the lines out in the live region, and SHALL take no click from the race with
   the card.

### Correctness properties, first minute

- **Property 27: The setup layer.** For any sequence of setup actions: the step is always one of
  `none`, `choose`, `howto`; `howto` always names a controller; `go` always ends in `none`; and from
  `none`, the keyboard path (`open`, `keys`, `go`) and the ghost path (`open`, `pad` virtual, `go`)
  reach the race in three actions.

### Requirement 29: HUD final look (issue #70)

**User story:** As a player, I want every HUD plaque to say what it counts and every hint to mean one thing, so that I never have to guess during a race.

#### Acceptance criteria

1. THE SYSTEM SHALL label the candles plaque "Lives" and the lantern plaque "Lanterns", at 18 px or more at 1280 by 720, in the same font and colour as the Lap and Time labels.
2. THE SYSTEM SHALL keep each label and its picture or count inside its own plaque, and SHALL not move any plaque, so no plaque overlaps another or the hint card.
3. THE SYSTEM SHALL draw the brake hint as a down chevron over a bar, never as two upright bars (the pause sign).
4. WHILE a soul boost is running THE SYSTEM SHALL show no hint card.
5. THE SYSTEM SHALL write the drift hint as "Drift" over "Hold a hard turn", so the word is said once.

### Requirement 30: The game points back to the kit (issue #85)

**User story:** As a judge who has just played, I want to learn that the phone controller I used is kit code I can open and change, so that I see the game as an example of the kit.

#### Acceptance criteria

1. THE title screen (`#title`), under its buttons, and both end screens (`#finished`, `#over`) SHALL each show one line: "Built with the Hallowand kit. Open this controller in the Workshop." Only "Open this controller in the Workshop" SHALL be a link, to `/kit/workshop/?start=wheel`.
2. THE line SHALL be quieter than the main actions: plain text with an underlined link, no button shape, after "Choose your controller" and after "Ride again" and "Change controller".
3. THE line SHALL be 16 px or more, with the text in `--bone-dim` (4.5:1 or more on the panel's ink) and the link in `--bone`, and the link SHALL have the visible focus ring of the other links and be at least 44 px tall.
4. THE line SHALL live only inside those three panels, so it is not shown during the countdown, the race, the pause panel or the how-to card.
5. WHEN the full list of controls is open on the title, THE line SHALL be put away with the steps and the note, so the title still fits the screen.
6. ADDING the line SHALL NOT move the title's or the end screens' buttons off screen at 1280 by 720 or 1440 by 900.

### Requirement 31: First-look words (issue #100)

**User story:** As a first-time player with no phone, I want every word on the HUD and the how-to card to be complete and written the same way, so that nothing looks half drawn or odd.

#### Acceptance criteria

1. WHILE the soul boost is below tier 1 and not boosting, THE Soul boost plaque SHALL show the word "Not ready" in the place of the other boost words ("Tier 1", "Tier 2", "Full", "Boosting"), so the empty pips never stand alone and colour is not the only signal. Below tier 1 a boost cannot be spent, and the charge comes back from drifts and lanterns, so the word is true whether the charge is zero or partly back.
2. THE word SHALL fit the plaque beside the pips at 18 px or more at every HUD size, and SHALL NOT be cut at 1280 by 720.
3. THE how-to card and the line under its button SHALL use sentence case for the pedals: "Right thumb holds gas.", "Hold 2 for gas." and "Or hold gas on the phone.", the same as the keyboard card's "Hold W for gas.". The pad's own button labels ("Gas", "Brake") stay as they are.
