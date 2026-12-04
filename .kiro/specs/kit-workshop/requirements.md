# Requirements: kit-workshop (design a phone controller, try it, copy the code)

## Introduction

The kit is the main part of Hallowand. Today it is `connect()` plus a README. The Workshop is the kit's own page, at `/kit/workshop/`. On one screen a person designs a phone controller, tries it with a phone drawn on the page (or their real phone), watches what their page would receive, and copies the TypeScript that does it.

It lives under `kit/`. It is not a third app. It talks to phones only through the kit's public API (`connect`, `Pad`), so the code it shows is the code it runs. Kit internals may be used to draw the preview phone.

Sources: issue #74, `.kiro/steering/tech.md` (the contract), `design.md` (tokens, voice), `structure.md`, `.kiro/specs/kit-pad/` (the phone page), `.kiro/specs/kit-screen/` (connect and the ghost phone).

## Glossary

- **Design**: what the person is editing: app name, how the phone is held, accent, motions, buttons, read-outs.
- **Button**: a `ZoneSpec`. **Read-out**: a `DisplaySpec`. **Motion**: one of `tilt`, `point`, `shake`.
- **Preview phone**: the phone drawn in the middle of the page. It is the real pad code running in a frame.
- **Preview pad**: the `Pad` the Workshop gets from `connect()` for the preview phone.
- **Real pad**: the `Pad` the Workshop gets from `connect()` when a real phone joins.

## Requirement 1: Start from a preset

**User story:** As a first-time visitor, I want to start from a controller that already works, so that I see something useful at once.

1. WHEN the page opens THE Workshop SHALL load the "Racing wheel" preset.
2. THE Workshop SHALL offer three presets: "Racing wheel", "Slide remote" and "Blank".
3. WHEN "Racing wheel" is chosen THE design's layout SHALL equal `LAST_RIDE_LAYOUT` from `kit/src/pad/sample-layouts.ts`, and its app name SHALL be "Last Ride".
4. WHEN "Slide remote" is chosen THE design's layout SHALL equal `CLICKER_LAYOUT`, and its app name SHALL be "Clicker".
5. WHEN "Blank" is chosen THE design SHALL have one tap button, no read-outs, no motions, portrait, ember.

## Requirement 2: Edit the design

**User story:** As a developer, I want to change every part of the layout with a few clicks, so that I can shape the controller my app needs.

1. THE Workshop SHALL let the person change the app name, how the phone is held (portrait, landscape), the accent (ember, spectral), and switch each motion on or off.
2. THE Workshop SHALL let the person add and remove buttons, and change each button's label, place (`left`, `right`, `top`, `bottom`, `center`, `full`) and kind (`tap`, `hold`).
3. THE Workshop SHALL let the person add and remove read-outs, and change each read-out's label and kind (`text`, `number`, `meter`, `image`, `notes`).
4. WHATEVER edits are made, THE design SHALL always give a valid `PadLayout`: it passes the protocol's layout check, button ids are unique, read-out ids are unique, ids are short lowercase words, labels are not empty, and motions appear at most once each, in the order tilt, point, shake.
5. THE Workshop SHALL keep at most 6 buttons and at most 6 read-outs, labels to 16 characters and the app name to 24. An add past the limit SHALL change nothing.
6. WHEN a label is edited THE item's id SHALL follow the label (lowercase, words joined by `-`), kept unique.
7. IF a label or the app name is cleared THEN THE design SHALL keep a default ("Button", "Read-out", "My app") so the layout stays valid.

## Requirement 3: The preview phone

**User story:** As a developer, I want to see and hold the controller as a phone shows it, so that I know what players will get.

1. THE preview phone SHALL be drawn by the kit's real pad code (`kit/src/pad/` reducer, plan and view, and `pad.css`), in a frame sized like a phone held the way the design says.
2. WHEN the design changes THE Workshop SHALL send the new layout with `pad.layout()`, and the preview phone SHALL show it.
3. THE preview phone's buttons SHALL be pressable with the mouse, and with the number keys 1 to 6 (in layout order).
4. WHILE tilt is on THE person SHALL be able to tilt the preview phone by dragging the tilt control or holding the left and right arrow keys.
5. WHILE point is on THE person SHALL be able to aim by moving over or dragging in the aim pad.
6. WHILE shake is on THE person SHALL be able to shake with a button or the space bar.
7. Motion from the preview phone SHALL be made by the ghost phone's pose maths (`kit/src/screen/virtual-model.ts`) and SHALL travel through the pad reducer, the protocol and `connect()`'s session, the same path as a real phone's.

## Requirement 4: A real phone

**User story:** As a developer, I want to try my controller on my own phone, so that I can feel it.

1. WHEN "Use your real phone" is pressed THE Workshop SHALL call `connect()` with the current design, and the kit's pairing overlay SHALL show the QR code and room code.
2. WHEN a real phone joins THE Workshop SHALL say so, and that phone's events SHALL feed the same meters.
3. WHILE a real phone is joined THE Workshop SHALL send every later layout change to it with `pad.layout()`.
4. THE person SHALL be able to cancel pairing, and to let the real phone go, with one button.
5. WHERE the page was opened with `?dev=tabs` THE pairing SHALL work with a second tab of the same browser (the kit's own rule).

## Requirement 5: What your page gets

**User story:** As a developer, I want to see the events my code will receive, so that I know what to write.

1. THE Workshop SHALL show meters fed only by `pad.on(...)`: a steer bar and a pitch bar (-1..1) for `tilt`, a dot on a small screen (0..1) for `point`, a pulse with its strength for `shake`, and one lamp per button that lights on `down` and on `tap`.
2. THE Workshop SHALL show a meter only for a motion that is switched on.
3. THE Workshop SHALL show the last 5 events as short mono lines, such as `tilt { steer: 0.42, pitch: -0.10 }`. Tilt and point lines SHALL be thinned so the list stays readable.
4. THE Workshop SHALL let the person set a read-out's value (`pad.display`) and send a vibration (`pad.vibrate`), to both pads.

## Requirement 6: Your code

**User story:** As a developer, I want the full code for my design, so that I can paste it into my app.

1. THE Workshop SHALL show TypeScript that imports `connect` from the kit, calls `connect({ app, layout })` with the design's layout, and has one handler per chosen motion and one branch per button.
2. THE layout literal in the code SHALL parse back to exactly the design's layout.
3. THE code SHALL name a handler for every chosen motion and button and for none of the others.
4. THE code SHALL type-check against the kit.
5. WHEN Copy is pressed THE Workshop SHALL copy the code and the button SHALL say "Copied" for a moment.
6. THE Workshop SHALL say in three short lines where the code goes.

## Requirement 7: Look, voice and access

**User story:** As a judge with one minute, I want the page to be clear and handsome, so that I understand the kit at a glance.

1. At 1280 x 720 the three parts SHALL be visible without scrolling, and the code SHALL be one tab away.
2. Text a person must read SHALL be 18 px or more at 1280 x 720; code may be 15 to 16 px mono.
3. Colours, fonts and radii SHALL come only from `kit/styles/tokens.css`.
4. Only transform and opacity SHALL animate, and only inside `prefers-reduced-motion: no-preference`.
5. Every control SHALL be reachable by keyboard, have a label, and show a `--spectral` focus ring.
6. Copy SHALL follow `design.md`: sentence case, no exclamation marks, no emoji, one short line per step (12 words at most).
7. THE page title SHALL be "Workshop — Hallowand", with a short heading, one line under it, and links to home and the two apps.

## Requirement 8: The preview phone fits (issue #81)

**User story:** As a judge, I want the preview phone to look like a real one, so that nothing in it looks broken.

1. THE preview phone SHALL draw at the size of a small real phone: 360 x 720 upright, 720 x 340 sideways, scaled to fit.
2. A zone name of up to nine letters (like SPOTLIGHT) SHALL stay on one line in a 360 px phone, at 18 px or more.
3. THE sample values the preview shows SHALL be short enough for the big top read-out.
4. THE Design column SHALL keep 18 px text and use tighter spacing so more of it fits at 1280 x 720.
5. WHEN the address has `?start=wheel`, `?start=remote` or `?start=blank`, THE page SHALL open on that preset. No value or an unknown value SHALL open on Racing wheel, as before.

## Requirement 9: The kit from any page (issue #81)

**User story:** As someone with my own page, I want to import the kit from one address, so that I need no build step.

1. THE build SHALL write the kit's public entry to `/kit/hallowand.js`, with no hash in its name. Every other output name SHALL stay as before.
2. WHEN `/kit/hallowand.js` loads, it SHALL add the pairing screen's styles to the page once, with font addresses pointing at the site the module came from.
3. WHEN the kit is loaded from another origin than the page (or the page is a file), THE QR code and the typed address SHALL point at the phone page on the module's site. Same-origin pages SHALL behave as before.

## Requirement 10: The starter page (issue #81)

**User story:** As a stranger, I want one file to download and open, so that my design runs at once.

1. THE code tab SHALL offer "Download starter page" next to a line saying what it is, and keep Copy.
2. THE starter SHALL be one HTML file named `<app>-starter.html`, with one `<script type="module">` of plain JavaScript that imports from this site's `/kit/hallowand.js`.
3. THE starter SHALL hold the design's layout, a wisp that follows tilt or point and flares on shake, a lamp per button, and the last event as text.
4. No label SHALL be able to end the script or the title early.
5. THE starter's script SHALL be short (90 lines at most) and commented in plain sentences.

## Requirement 11: Code for any page (issue #92)

**User story:** As someone with my own page, I want the code tab to give me code that works there, so that I do not paste a broken import.

1. THE code tab SHALL show a two-way choice above the code: "Any page" and "This repo". "Any page" SHALL be chosen when the page opens.
2. WHEN "Any page" is chosen, THE code SHALL be plain JavaScript whose first line is `import { connect } from '<site>/kit/hallowand.js';`. `<site>` SHALL come from the same function the starter page uses.
3. WHEN "Any page" is chosen, THE steps SHALL say to paste the code inside `<script type="module">` on any HTML page, open the page, and scan the code. The label above the code SHALL be `your-page.html`.
4. WHEN "This repo" is chosen, THE code, the label (`main.ts`) and the three steps SHALL be as before.
5. Copy SHALL copy the code that is shown. The "Download starter page" part SHALL stay as it is.
6. THE choice SHALL use the existing segmented control style and tokens. Text SHALL be 16 px or more. Nothing SHALL scroll sideways at 1280 x 720 or 390 x 844, and at 1280 x 720 the Download button SHALL stay in view with the code tab open.

## Requirement 12: First-look fixes (issue #95)

**User story:** As a first-time visitor, I want the preview, the hint and the event list to match the design I chose, so that nothing looks stuck or wrong.

1. EACH text read-out of a preset SHALL have its own short sample value (for example Place "1st", Lap "1/3", Slide "2", Time "4:20"), and no sample SHALL be cut off on the preview phone. A read-out the user adds SHALL keep a neutral sample. THE copied code and the starter page SHALL use the same values, from one function.
2. A picture read-out SHALL show a sample picture on the preview phone, never a label with no value.
3. WHEN the layout changes, "Last events" SHALL drop every line the new layout cannot send: a motion that is off, or a button that is gone.
4. THE key hint under the phone SHALL follow the number of buttons: "press 1" for one, "press 1 or 2" for two, "press 1 to N" for more. With no buttons it SHALL have no key part.
5. THE three columns SHALL keep the same widths on both tabs, so the phone column does not move when the tab changes. At 1280 x 720 the Download button SHALL stay in view with the code tab open.
6. ON narrow screens (the one-column layout), THE stage SHALL be as tall as the phone needs, with room for its turn, and no taller than before.

## Requirement 13: The controls row fits, and pasted code survives any name (issue #102)

**User story:** As someone trying every motion, I want the controls under the phone to stay inside their column, and the code I paste to run whatever I called my app, so that nothing looks broken.

1. WITH Tilt, Point and Shake all on, EVERY control card SHALL sit inside the phone column at 1280 x 720, 1366 x 768 and 390 x 844. No card SHALL be cut, cover another panel, or make the page scroll sideways. Text in the cards SHALL stay 18 px.
2. WITH one or two motions on, THE row SHALL look as it did before.
3. THE shown code, in both forms, SHALL hold no `</script` (in any case) and no `<!--`, whatever the app name, button labels and read-out labels are. THE name and labels the phone shows SHALL be unchanged.
4. THE shown code and the starter page SHALL use one function for this.

## Requirement 14: The preview keeps a true neutral pose (issue #104)

**User story:** As someone switching motions on and off, I want the readings at rest to be the same whatever order I clicked in, so that the meters never look stuck.

1. WHEN a design change makes the ghost hand hold the preview phone differently (Point switched on or off, or the wheel turned between upright and sideways), THE preview SHALL take a new neutral pose from the new hold. At rest, tilt SHALL then read steer 0.00 and pitch 0.00, and point SHALL read x 0.50 y 0.50.
2. THE result SHALL NOT depend on the order of the clicks.
3. WHEN Point is switched off, THE aim SHALL go back to the middle, so the dot and the reading agree when Point comes back.
4. A real phone joined with "Use your real phone" SHALL NOT be re-centred by this. Nothing in the kit's session or gesture code SHALL change.

## Requirement 15: A design with Point is upright (issue #106)

**User story:** As someone adding Point to a sideways design, I want the Workshop to keep the pad in a hold the phone can read, so that no control in the preview is dead.

1. `.kiro/steering/sensors.md` says Point is for a phone held like a remote, top edge towards the screen, and a sideways pad is held like a wheel. A design in the Workshop SHALL NOT be Sideways and have Point at the same time, from any preset and any order of edits.
2. WHEN Point is switched on in a Sideways design, THE design SHALL become Upright.
3. WHILE Point is on, Sideways SHALL NOT be pickable, and a short line SHALL say why. WHEN Point goes off, Sideways SHALL be pickable again.
4. Nothing in the kit's types, session, gesture or ghost pose code SHALL change. A layout written by hand may still be sideways with Point.
5. THE Sideways option SHALL stay reachable by keyboard while it cannot be picked, and name the line that says why. THE focus ring on a Held or Accent option SHALL show whole, not cut by the box around the options.

## Requirement 16: Every focus ring shows whole (issue #108)

**User story:** As someone using the Workshop with a keyboard, I want to see the whole focus ring on every control, so that I always know where I am.

1. THE focus ring of the two tabs SHALL show whole. The column they sit in SHALL NOT cut it.
2. WHEN the Tab key scrolls the Design column, a panel or (in a narrow window) the page to a control, THE whole focus ring of that control SHALL be inside the scrolling area. A control taller than the window is left out.
3. This SHALL hold on Racing wheel and Slide remote, with a button's editor open, a read-out's editor open, the code tab open and the real phone card open, at 1280 x 720, 1440 x 900, 1920 x 1080, 1024 x 768 and 390 x 844.

## Requirement 17: Every control stays inside the Design column (issue #116)

**User story:** As someone designing a controller, I want every control in the Design column to keep the same space from the column's edge, so that the tool looks finished.

1. THE widest two-way switch beside a name (Accent: Ember, Spectral) SHALL fit the room its row gives it: the column's width, less its border, its side padding, the name and the space after the name.
2. In the running Workshop, no control in the Design column SHALL end past the column's side padding. This SHALL hold on Racing wheel, Slide remote and Blank at 1280 x 720, 1366 x 768, 1440 x 900, 1920 x 1080, 1024 x 768 and 390 x 844.
3. THE fix SHALL NOT change the width of the Design column, so the phone column keeps its size.
