# Requirements: clicker-view

The part of Clicker a person sees: the start screen, the presenter view, the laser, spotlight and ink, and the wiring that turns a phone into the remote. The deck state, notes, timer, ink model and PDF rendering belong to `clicker-logic` (issue #8); this spec only uses them.

Sources: GitHub issue #9; `product.md` (principles 1, 2, 3 and 5), `tech.md` (the kit contract), `structure.md` (pure logic apart from the DOM, apps import only `planchette`), `design.md` (tokens, motion, voice, accessibility); `.kiro/specs/clicker-logic/design.md` for the API this view calls.

Glossary

- **Stage**: the element that fills the window (or the screen in fullscreen) and holds the slide, the overlay and the chrome.
- **Stage point**: a position as `x`, `y` in 0..1 from the top-left of the stage. This is the same space as the kit's `point` event.
- **Slide rectangle**: where the slide sits inside the stage after it is fitted with its aspect ratio kept (letterboxed).
- **Slide coordinates**: `x`, `y` in 0..1 from the top-left of the slide rectangle, the space `clicker-logic` stores ink in.
- **Chrome**: the bar of controls and read-outs at the bottom of the stage.
- **Pad**: the object `connect()` resolves with (a real phone or the virtual phone).

## Requirement 1: Start screen

**User story:** As a presenter at an unknown computer, I want to drop in a PDF or try a sample, so that I am presenting within seconds.

1.1 WHEN the page loads, THE start screen SHALL show a drop area, a "Choose a PDF" control, a "Try the sample deck" control and the line "The file never leaves this computer."
1.2 WHEN a file is dropped anywhere on the start screen or chosen with the file control, THE app SHALL open it through the deck adapter and, on success, show the presenter view at slide 1.
1.3 WHEN "Try the sample deck" is used, THE app SHALL open the sample deck through the deck adapter and show the presenter view.
1.4 WHILE a file is dragged over the page, THE drop area SHALL show a visible "ready to drop" state that does not rely on colour alone.
1.5 WHILE a deck is opening, THE start screen SHALL say so and SHALL ignore further open requests.
1.6 IF a deck fails to open, THEN THE start screen SHALL stay usable and SHALL show one sentence that says what happened and what to do next, in the voice of `design.md`, announced with `role="alert"`.
1.7 IF a dropped file is not a PDF by type or name, THEN THE start screen SHALL show the message of 1.6 without calling the PDF loader.
1.8 THE start screen SHALL list the keys of Requirement 8 so a first-time visitor can see them before presenting.
1.9 THE app SHALL NOT send the file, its name or its contents over the network.
1.10 IF a file is dropped on the page while the presenter view is showing, THEN THE browser SHALL NOT leave the page.

## Requirement 2: Presenter view and slides

**User story:** As a presenter, I want the slide as large and sharp as the screen allows, so that the room can read it.

2.1 WHEN the presenter view opens, THE stage SHALL fill the window and SHALL draw the current slide fitted inside it with its aspect ratio kept and centred.
2.2 THE slide SHALL be rendered at the stage size multiplied by the device pixel ratio, capped at 2.
2.3 WHEN the stage changes size, the device pixel ratio changes, or fullscreen is entered or left, THE view SHALL re-render the current slide and resize the overlay to match.
2.4 WHEN the current slide changes, THE view SHALL cross-fade from the old slide to the new one in 240 ms using opacity only.
2.5 WHERE the user prefers reduced motion, THE view SHALL swap slides with no fade.
2.6 WHEN several slide changes arrive before a render finishes, THE view SHALL end on the last one requested. WHEN a slide change arrives while a cross-fade is still running, THE view SHALL finish that fade at once before drawing, so a canvas that is still visible is never redrawn and nothing flashes.
2.7 THE fitting of a slide into the stage SHALL be a pure function that returns a rectangle inside the stage for any positive stage size and aspect ratio.
2.8 IF a slide fails to render, THEN THE view SHALL keep the last drawn slide, stay responsive, and write one warning line prefixed `[planchette]`.
2.9 WHEN "Close deck" is used, THE app SHALL release the deck, close the pad and return to the start screen.

## Requirement 3: Laser

**User story:** As a presenter, I want a dot I can aim at anything on the screen, so that the room looks where I point.

3.1 WHEN a `point` event arrives from the pad or the mouse moves over the stage, THE laser SHALL move to that stage point. The laser SHALL be able to reach every part of the stage, including the letterbox bars.
3.2 THE laser dot SHALL be drawn in `--spectral` with a dark `--ink` outline, so that it is visible on white slides.
3.3 THE laser SHALL leave a soft trail of its recent positions that fades from the newest point to the oldest and disappears within 420 ms. The trail SHALL read as a soft glow (a will-o'-the-wisp), with a faint dark layer under it so it shows on a white slide.
3.4 THE trail SHALL hold at most 48 points and SHALL drop points older than its lifetime.
3.5 WHERE the user prefers reduced motion, THE laser SHALL be drawn with no trail.
3.6 WHEN a `point` event reports `onScreen: false`, or the mouse leaves the window, THE laser SHALL hide.
3.7 WHEN the laser has not moved for 3 seconds, THE laser SHALL fade out, and SHALL return at full strength on the next movement.
3.8 THE laser dot radius SHALL scale with the stage and stay between 6 and 16 CSS pixels.
3.9 THE mapping from a stage point to stage pixels SHALL clamp its input to 0..1 and SHALL ignore values that are not finite numbers.

## Requirement 4: Spotlight

**User story:** As a presenter, I want to dim everything except where I point, so that one detail has the room's attention.

4.1 WHILE the spotlight is on, THE view SHALL dim the whole stage except a soft-edged circle centred on the laser.
4.2 THE spotlight SHALL be on WHILE the pad's `spotlight` zone is held, and SHALL toggle WHEN `S` is pressed or the Spotlight control is used.
4.3 THE spotlight radius SHALL scale with the stage and with a user scale, and SHALL stay between 48 CSS pixels and half of the stage's shorter side.
4.4 WHEN `[` or `]` is pressed, THE user scale SHALL step down or up and SHALL stay between 0.5 and 2.5.
4.5 WHILE the spotlight is on and the laser is hidden, THE spotlight SHALL stay at the last laser position.

## Requirement 5: Ink

**User story:** As a presenter, I want to draw on the slide while I hold a button, so that I can circle or underline a point.

5.1 WHILE the pad's `ink` zone is held or the primary mouse button is held on the stage, THE view SHALL add the laser's positions to an ink stroke on the current slide.
5.2 WHEN the hold ends, THE view SHALL end the stroke and keep it.
5.3 THE view SHALL convert each stage point to slide coordinates before it is stored, clamped so that it never lies outside the slide rectangle.
5.4 THE view SHALL draw each slide's strokes over that slide only, with a dark under-stroke so that ink is visible on white and on dark slides.
5.5 WHEN `C` is pressed or the "Clear ink" control is used, THE view SHALL remove the current slide's strokes.
5.6 WHEN the slide changes while ink is held, THE view SHALL end the stroke on the old slide and continue on the new one.
5.7 WHEN every hold source (zone, mouse) has been released, THE view SHALL NOT be inking, whatever order the press and release events arrived in.
5.8 A press on the chrome or the notes panel SHALL NOT start a stroke.

## Requirement 6: Phone as the remote

**User story:** As a presenter, I want my phone to change slides, point, and show my notes, so that I can walk away from the laptop.

6.1 WHEN the presenter view opens, THE app SHALL call `connect()` from `planchette` with `app: "Clicker"` and a portrait layout: `gestures: ['point']`, `theme: 'spectral'`, zones `prev` (left, tap), `next` (right, tap), `spotlight` (bottom, hold), `ink` (top, hold), `recenter` (center, tap); display `slide` (text), `timer` (text), `next` (image), `notes` (notes).
6.2 WHEN a `zone` event arrives with phase `tap` for `prev`, `next` or `recenter`, THE app SHALL go to the previous slide, go to the next slide, or re-centre.
6.3 WHEN a `zone` event arrives with phase `down` or `up` for `spotlight` or `ink`, THE app SHALL start or stop that hold.
6.4 THE app SHALL ignore zone ids and phases it does not know.
6.5 WHEN the slide changes or the pad connects, THE app SHALL send `slide` as `"<n> / <count>"` (1-based), `notes` as that slide's note, and `next` as a thumbnail data URL of the following slide, or an empty string on the last slide. A thumbnail longer than `THUMBNAIL_MAX_CHARS` SHALL be sent as an empty string, because one message that is too big closes the connection.
6.6 WHILE the timer runs, THE app SHALL send `timer` as `mm:ss` whenever the text changes, and no more often.
6.7 IF `connect()` rejects, throws, or never resolves, THEN THE presenter view SHALL keep working with the keyboard and mouse, SHALL NOT show an error dialog, and SHALL write at most one warning line prefixed `[planchette]`.
6.8 THE chrome SHALL show a short phone status: "Waiting for a phone" while pairing, "Phone connected", "Calling the phone back" while reconnecting, and "No phone found" after `connect()` fails. The longer sentences of `design.md` belong to the kit's own overlay and toasts and are not repeated in the chrome. WHEN the pad reports `reconnecting` or `closed`, holds started by the pad SHALL be released.
6.9 WHILE no pad is connected, THE chrome SHALL offer a "Summon a phone" control that calls `connect()` again.
6.10 WHEN `Esc` is pressed while the pairing layer is showing, THE app SHALL hide the pairing layer so the slide can be presented with the keyboard and mouse.
6.11 THE app SHALL import the kit only from `planchette`.
6.12 WHEN the pad reports `closed`, THE app SHALL keep the pad and its handlers, because the kit's "Scan again" brings the same pad back, and SHALL send the read-outs again when it does. WHEN "Summon a phone" is used after the pad reported `closed`, THE app SHALL call `close()` on that pad before it calls `connect()` again.

## Requirement 7: Re-centre and the first-time hint

**User story:** As a presenter, I want to tell the pointer where straight ahead is, so that the dot lands where I aim.

7.1 WHEN `R` is pressed, the `recenter` zone is tapped or the Re-centre control is used, THE app SHALL call `pad.recenter()` if a pad is connected and SHALL move the laser to the centre of the stage.
7.2 WHILE a phone is connected and no re-centre has ever been done with a phone in this browser, THE view SHALL show a small hint, "Aim at the centre and tap re-centre.", in the bottom right corner above the chrome, with a target mark at the centre of the stage. WHILE no phone is connected, THE view SHALL show neither. The hint card SHALL never cover the middle of the slide.
7.3 WHEN a re-centre happens while the hint is showing, or the hint is dismissed with "Got it" or `Esc`, THE hint and the target mark SHALL go away and SHALL NOT be shown again in this browser. A re-centre with no phone connected SHALL NOT use the hint up.
7.4 IF browser storage is unavailable, THEN THE hint SHALL still work for the session and SHALL NOT throw.

## Requirement 8: Keyboard and mouse always work

**User story:** As a judge at a desk with no phone, I want every feature from the keyboard and mouse, so that I can try Clicker anyway.

8.1 THE keys SHALL be: `ArrowRight`, `ArrowDown`, `PageDown`, `Space`, `Enter` next; `ArrowLeft`, `ArrowUp`, `PageUp`, `Backspace` previous; `Home` first; `End` last; `F` fullscreen; `R` re-centre; `S` spotlight; `C` clear ink; `N` notes panel; `T` start or pause the timer; `[` and `]` spotlight size; `Esc` close the notes panel or the pairing layer.
8.2 THE key mapping SHALL be a pure function. Keys pressed with `Ctrl`, `Alt` or `Meta`, and keys typed into a text field, SHALL map to nothing (except `Esc`). A key that another handler has already taken (`event.defaultPrevented`, such as a number key the kit's virtual phone uses) SHALL map to nothing.
8.3 THE mouse SHALL move the laser and, while its primary button is held on the stage, draw ink.
8.4 Every control in the chrome and on the start screen SHALL be reachable with `Tab`, SHALL have a text label or `aria-label`, and SHALL show a focus ring in `--spectral`.
8.5 WHEN `F` is pressed or the Full screen control is used, THE stage SHALL enter or leave fullscreen. WHERE the browser has no fullscreen for elements, THE control SHALL be hidden and `F` SHALL do nothing.

## Requirement 9: Notes and timer on the screen side

**User story:** As a presenter, I want to paste my notes per slide and see how long I have talked.

9.1 WHEN `N` is pressed or the Notes control is used, THE view SHALL open a panel with a text area for the current slide's note.
9.2 WHEN the note text changes, THE app SHALL store it through the notes store, persist it with the deck's hash, and send it to the pad.
9.3 WHEN a deck opens, THE app SHALL load the notes saved for that deck's hash.
9.4 THE timer SHALL start when the presenter view opens, SHALL be shown in the chrome as `mm:ss` in `--font-mono`, and SHALL pause and resume with `T` or its control.
9.5 THE notes panel SHALL have previous and next slide controls that keep the text area focused, so notes for every slide can be typed or pasted before presenting without leaving the panel.
9.6 IF the browser will not store notes, or refuses to save them, THEN THE panel SHALL say so in one sentence and SHALL keep the notes for as long as the deck is open.
9.7 THE notes panel SHALL offer a "Forget my notes" control, because the presenter may be on someone else's computer. WHEN it is used and confirmed, THE app SHALL remove every set of notes it has stored in this browser (for every deck), SHALL clear the notes on screen and on the pad, and SHALL say "Notes forgotten."
9.8 Forgetting SHALL remove only stored keys that start with the notes key prefix of `clicker-logic`, SHALL leave every other stored value alone, and SHALL NOT throw.
9.9 IF the browser refuses to remove the notes, THEN THE panel SHALL say so and say what to do next.
9.10 WHEN the sample deck opens and no notes are saved for it in this browser, THE app SHALL start with the sample deck's built-in notes (`sampleDeckNotes()` of `clicker-sample-notes`). Notes the presenter saved SHALL win over the built-in ones.

## Requirement 10: Chrome that gets out of the way

**User story:** As a presenter, I want the controls to disappear while I talk, so that nothing sits over my slides.

10.1 THE chrome SHALL show for 4 seconds after the presenter view opens and after any key or control action, WHILE the pointer is in the bottom 14% of the stage, WHILE keyboard focus is inside it, and WHILE the notes panel is open; otherwise it SHALL be hidden.
10.2 THE decision of 10.1 SHALL be a pure function of those inputs.
10.3 THE chrome SHALL show the slide number as `n / count`, the timer, the phone status, and the controls of Requirements 4, 5, 7, 8 and 9.
10.4 Text a presenter must read SHALL be at least 18 CSS pixels at 1280 × 720.
10.5 WHERE the user prefers reduced motion, THE chrome, the hint and the panels SHALL appear and disappear with no transition.
10.6 THE app SHALL set `--pl-ghost-bottom` on the mount it gives to `connect()` to the height of the chrome plus 20 CSS pixels, so the kit's virtual phone sits above the chrome and covers none of its controls. THE chrome SHALL keep its full width and stay on one row at 1280 CSS pixels wide. WHILE the virtual phone is on the stage, THE hint SHALL sit to the left of it and THE notes panel SHALL open on the left edge, so the virtual phone covers neither.

## Requirement 11: Look and voice

11.1 Every colour and font SHALL come from `kit/styles/tokens.css` variables. Canvas code SHALL read them once through one module.
11.2 All copy SHALL follow `design.md`: sentence case, no exclamation marks, no emoji, never blame the user, numbers and keys in mono.
11.3 All art (the planchette mark, the laser, the target) SHALL be drawn in code.
11.4 Animations SHALL change only `transform` and `opacity`.
11.5 THE start screen SHALL carry the Halloween dressing: a full moon behind the heading with bats across it, a cobweb in the top right corner, low fog along the bottom, and a lit candle in the drop area. All of it SHALL be drawn in code from the tokens, SHALL be hidden from assistive technology, SHALL take no clicks, and SHALL stand still WHERE the user prefers reduced motion. THE presenter stage SHALL carry none of it.
11.6 THE start screen SHALL fit one 1280 × 720 window with no scroll, with every piece of text a person must read (key caps and their labels included) at 18 CSS pixels or more.

## Requirement 12: Structure

12.1 The pure helpers (geometry, trail, spotlight, colour parsing, key and zone mapping, holds, chrome visibility, pad layout and display text, hint state, forgetting notes) SHALL run in Node with no DOM and SHALL be covered by tests in `tests/unit/clicker-view*.test.ts` and `tests/property/clicker-view*.property.test.ts`.
12.2 Every import from `apps/clicker/src/logic/` and `apps/clicker/src/pdf/` SHALL be in the single file `apps/clicker/src/view/adapter.ts`.
12.3 THE adapter SHALL import the real `logic` and `pdf` modules of issue #8, and SHALL keep the `pdf` barrel (which pulls in pdf.js) behind a lazy `import()`. The stand-in that was used while issue #8 was not on `main` SHALL be gone.
12.4 THE code SHALL NOT use `any` in exported types, `@ts-ignore` or `console.log`.
12.5 `apps/clicker/README.md` SHALL say what Clicker is, how to run it, its controls and how it uses the kit.

## Requirement 13: Round 2, look and feel (issue #46)

The owner asked for a much stronger look on every screen. The tone of `.kiro/steering/design.md` does not change. Where a line here differs from Requirements 1 to 12, this one wins.

**User story:** As a presenter opening Clicker for the first time, I want every screen to answer me at once and show me one thing at a time, so that I trust it before I stand up to speak.

13.1 WHILE a deck is opening, THE drop area SHALL show a loader in place of its buttons: the planchette mark inside a ring of 24 marks that light up in order, one status line and a percent in mono. The status line SHALL be "Waking the reader." while the PDF reader code loads, "Reading your pages." while the file is read, and "Setting the first slide." after that. THE percent SHALL be a pure function of the stage and the time spent in it, SHALL never go down, SHALL stay under 100 until the deck is open, and SHALL be 100 when it is. IF opening fails, THEN the loader SHALL go, the buttons SHALL come back and the problem line SHALL say what to do.
13.2 WHILE the presenter view has not drawn its first slide, THE stage SHALL show the planchette mark and the line "Setting the first slide.", never an empty stage.
13.3 THE drop area SHALL be the one hero of the start screen, with one main button ("Choose a PDF") and one quieter action ("Try the sample deck"). WHILE a file is dragged over the page, THE drop area SHALL lift, its mark SHALL turn `--spectral`, a ring SHALL open out round the mark, and the title SHALL read "Let go. We have it."
13.4 THE start screen SHALL have depth: a vignette, a faint grain, and one soft glow behind the drop area. THE key list of 11.6 SHALL be replaced by three short steps (drop a PDF, scan the code with your phone, point and click) and the line "No phone? The keyboard and mouse do everything. Press ? in a deck for every key." THE start screen SHALL still fit 1280 x 720 with no scroll.
13.5 WHEN the slide changes, THE new slide SHALL fade in over 300 ms while it moves in by 2 percent of the stage width from the side it comes from: the right for a later slide, the left for an earlier one. Requirement 2.6 still holds. WHERE the user prefers reduced motion, the change SHALL be instant.
13.6 WHEN the spotlight turns on or off, THE dark SHALL close in or open out over 280 ms. How far it has come SHALL be a pure function of the time since the change, between 0 and 1, never going back. WHERE the user prefers reduced motion, the change SHALL be instant.
13.7 THE notes panel, the keys sheet and every card SHALL slide in over 260 ms and out over 180 ms, moving only `transform` and `opacity`. WHERE the user prefers reduced motion, they SHALL appear and go at once.
13.8 THE chrome SHALL show three groups, each on its own plaque: slides and time; tools; phone and screen. THE timer SHALL be the largest text in the chrome, in mono with tabular figures. THE chrome SHALL stay on one row at 1280 and at 1920 CSS pixels wide.
13.9 THE presenter view SHALL teach one control at a time, with one small card in the bottom right corner above the chrome, in this order: next slide, drawing, spotlight, notes. A card SHALL go for good, in this browser, when its control is used once or its "Got it" is pressed. A control that is used before its card shows SHALL never get a card. Only one card SHALL show at a time, and the re-centre hint of 7.2 comes first. Which lesson is next SHALL be a pure function of the lessons already done.
13.10 THE `?` key and a "Keys" control in the chrome SHALL open a sheet that lists every key. `Esc`, `?` or its "Done" SHALL close it, and focus SHALL go back to the stage.
13.11 WHEN the pad reports `connected`, THE stage SHALL show it: a `--spectral` ring opens out from the centre once the kit's overlay has lifted, and the phone status in the chrome carries a `--spectral` mark. THE first point that arrives from the phone after that SHALL land with a soft double pulse, so the presenter sees where the laser is.
13.12 THE laser trail SHALL thin and fade along its length with an ease-out curve. Ink strokes SHALL taper at both ends. The width of a stroke at each point SHALL be a pure function, between a floor above 0 and 1. A stroke SHALL take its points from one source: while the mouse draws, points from the phone wait; while a real phone draws, mouse points wait; and while the virtual phone is connected the laser follows the mouse itself, not the copy the virtual phone sends a moment later. Which source may lead SHALL be a pure function, and for any state at least one source may.
13.13 Every button SHALL answer: a hover state, a pressed state (scale 0.97 over 80 ms; a colour change only WHERE the user prefers reduced motion), and a 3 px `--spectral` focus ring with a 3 px offset.
13.14 Every button label, `aria-label`, role and class name that the tests, the phone layout or the kit use SHALL stay as it is. Any that must change SHALL be listed in the task notes.

## Requirement 14: Cards and the ghost phone keep off the slide (issue #75)

At 1280 x 720 with the virtual phone shown, the lesson cards sat in the middle of the slide and cut its text, the phone covered the right edge of the slide, and the cards came one after another, each with its own "Got it". Where a line here differs from Requirements 7, 10 and 13, this one wins.

**User story:** As a presenter, I want the slide to stay fully readable while Clicker teaches me and while the virtual phone is on screen, so that the room always sees my whole slide.

14.1 THE presenter view SHALL show at most one card at a time: the re-centre hint or one lesson card, never both. Which card shows SHALL be a pure function of the hint state, the pad, the lessons done and what else is open.
14.2 THE hint and the lesson card SHALL sit in the bottom left corner, above the chrome, with their text and their "Got it" on one row. THE card SHALL NOT cover any text of the sample deck's six slides at 1280 x 720, with the virtual phone shown or hidden.
14.3 WHEN "Got it" is pressed on a lesson card, THE presenter view SHALL put away that lesson and every lesson after it, in this browser. A control used for the first time still teaches its own lesson as in 13.9. The keys sheet of 13.10 still lists every key.
14.4 WHILE the pad is the virtual phone (`pad.kind === 'virtual'`), THE presenter view SHALL NOT show the re-centre hint or its target, because the mouse already aims.
14.5 WHILE the kit's virtual phone is shown (not hidden), THE slide, the ink and the laser SHALL be fitted into the space to the left of it, so the drawn slide ends left of the phone and its pills. WHEN the phone is hidden, THE slide SHALL use the whole stage again. This SHALL be done in Clicker's own files; `kit/**` does not change.
14.6 THE moon on the start screen SHALL be a soft glow that fades out with no hard edge.
14.7 THE sample deck's second slide SHALL break its body text into two lines with no one-word last line. Its fonts do not change.

## Requirement 15: The start screen points back to the kit (issue #85)

**User story:** As a judge, I want to learn that the phone remote I am about to use is kit code I can open and change, so that I see Clicker as an example of the kit.

15.1 THE start screen SHALL show one line under the "No phone?" line: "Built with the Hallowand kit. Open this controller in the Workshop." Only "Open this controller in the Workshop" SHALL be a link, to `/kit/workshop/?start=remote`. The words and the link come from one small pure module, `view/kit-line.ts`.
15.2 THE line SHALL be quieter than "Choose a PDF" and "Try the sample deck": plain text with an underlined link, no button shape, in the left column, away from the drop area.
15.3 THE line SHALL be 16 px or more, with the text in `--bone-dim` and the link in `--bone`, and the link SHALL have a visible focus ring and be at least 44 px tall.
15.4 THE line SHALL be part of the start screen only. WHILE a deck is open or being presented, THE line SHALL NOT be on the page: the presenter view does not draw it, and the start screen is removed when a deck opens.
15.5 ADDING the line SHALL keep the start screen inside 1280 x 720 and 1440 x 900 with no scroll, and SHALL cut nothing off at 390 x 844.

## Requirement 16: The notes help line is true with no phone (issue #100)

**User story:** As a presenter with no phone paired yet, I want the notes panel to say when my notes reach the phone, so that I am not told something that is not happening.

16.1 THE help line under the notes SHALL read "Shown on your phone when one is paired. Saved in this browser only.", which is true with and without a phone.
16.2 THE help line SHALL stay short: two lines at most in the panel at 1280 x 720, as before, and the panel's buttons SHALL stay clear of the bar.
