# Requirements: site

The landing page at the root of the site (`index.html` and `site/`). It is the first thing a judge opens. It must say what Hallowand is in one sentence, show the idea moving, send people to the two apps, and show that building a third app takes ten lines.

Sources: issue #10 and the owner's notes after the first look at the running page (more Halloween, a larger phone, 18 px labels), `product.md` (principles, the two applications), `tech.md` (the kit contract, pairing URL), `structure.md` (`index.html`, `site/main.ts`), `design.md` (tokens, layout and motion, voice, accessibility, assets), `AGENTS.md` §4 and §6.

Glossary
- **Hero**: the first screen of the page: the headline, the lede, the call to action and the illustration.
- **Illustration**: the picture in the hero. A spirit board, a planchette that glides over it, a phone that tilts, and a candle, with a jack-o'-lantern, a cobweb, three bats and low fog around them. Drawn as SVG by `site/hero/`.
- **Board word**: the word the planchette spells. It is `IT MOVES`, the line `design.md` gives for the connected moment.
- **Timeline**: the list of poses the planchette passes through in one loop, each with a time between 0 and 1.
- **Sample**: the file `site/sample/build-your-own.ts`, shown on the page as text.
- **Still version**: what the illustration shows when motion is not allowed: the planchette at rest on the last letter of the board word, with every letter of the read-out lit, the bats parked by the board's moon, and the flames, the jack-o'-lantern and the fog still.

## Requirement 1: Say what it is

**User story:** As a judge with three minutes, I want to know what Hallowand is from the first screen, so that I know what I am about to try.

1.1 THE page SHALL show one `h1` sentence that says what Hallowand is: it turns any phone into a motion controller for any web page.
1.2 THE hero SHALL show, besides the headline, at most three more text pieces: a lede, the call to action row and one short note.
1.3 THE lede SHALL say how it works in plain words: scan a code with the phone camera, then tilt, point or tap; no app, no account, no server of ours.
1.4 THE hero SHALL hold exactly one ember call to action, and it SHALL link to `/apps/last-ride/`.
1.5 THE hero SHALL offer a second, quieter link to `/apps/clicker/`.
1.6 WHEN the page is 1280 px wide and 720 px tall, THE headline, the lede and the call to action SHALL be visible without scrolling.

## Requirement 2: The illustration

**User story:** As a visitor, I want to see a phone move a planchette, so that I understand the idea before I read anything.

2.1 THE illustration SHALL show a spirit board with the letters A to Z on two arcs, a planchette with a round window, a phone and a candle.
2.2 THE illustration SHALL be drawn in code as SVG. THE page SHALL load no image file for it.
2.3 WHILE motion is allowed, THE planchette SHALL glide from letter to letter and spell the board word, then return to where it started, in a loop with no jump.
2.4 WHEN the planchette rests on a letter, THE centre of its window SHALL be the centre of that letter.
2.5 WHILE the planchette moves, ITS window SHALL stay inside the border of the board.
2.6 WHILE the planchette moves, THE phone SHALL tilt to the side the planchette is on: right of the board's centre tilts right, left tilts left, and the tilt never passes the maximum angle.
2.7 WHEN the planchette reaches a letter, THE read-out under the board SHALL light that letter, and keep it lit until the loop ends.
2.8 WHEN a letter repeats in the board word, THE planchette SHALL leave the letter and come back to it, so the repeat can be seen.
2.9 THE animation SHALL change only `transform` and `opacity`.
2.10 IF the visitor prefers reduced motion, THEN THE page SHALL show the still version and SHALL run no animation.
2.11 WHILE the illustration is off screen, ITS animation SHALL be paused.
2.12 THE illustration SHALL carry a text label for screen readers that says what it shows, and its parts SHALL be hidden from them.
2.13 IF the script does not run, THEN THE rest of the page (headline, links, cards, footer) SHALL still be readable and usable.
2.14 THE phone SHALL be large enough to read at a glance: more than half as tall as the board. AT every tilt IT SHALL cover no letter and no digit of the board, and SHALL stay inside the picture.

## Requirement 3: Two apps, one skeleton

**User story:** As a judge in the Skeleton Crew category, I want to see that two different apps are built on one small kit, and open each with one click.

3.1 THE page SHALL explain the Skeleton Crew idea in plain words: one small kit (the skeleton) and two very different apps built on it, each in its own folder.
3.2 THE page SHALL show one card for Last Ride that links to `/apps/last-ride/` and one card for Clicker that links to `/apps/clicker/`.
3.3 EACH card SHALL say what the app is in one sentence, which gestures it uses, and which folder it lives in.
3.4 EACH card SHALL carry a small picture of its app drawn in code.
3.5 THE Last Ride card SHALL use the ember accent and THE Clicker card SHALL use the spectral accent, and each SHALL also be told apart by its name and picture, not by colour alone.
3.6 EACH whole card SHALL be one link, at least 44 px tall, with a visible focus ring.
3.7 THE page SHALL say that every app works with no phone, in the voice of `design.md` ("No phone? Borrow a ghost one.").

## Requirement 4: Build your own

**User story:** As a developer, I want to see the smallest working program, so that I can judge how much the kit does for me.

4.1 THE page SHALL show the sample: a program of exactly ten lines that imports `connect` from `planchette` and calls it.
4.2 THE sample SHALL live in one TypeScript file that the project's type check covers, so that a sample that does not match `kit/src/types.ts` fails `npm run typecheck`.
4.3 THE page SHALL show the text of that file and no other copy of it.
4.4 THE sample SHALL import from `planchette` only.
4.5 NO line of the sample SHALL be longer than 72 characters.
4.6 WHEN the page colours the sample, THE text shown SHALL be the sample's text, character for character.
4.7 IF the sample is wider than its box, THEN THE box SHALL scroll sideways by itself, SHALL be reachable by keyboard, and THE page SHALL NOT scroll sideways.
4.8 THE section SHALL say in one or two sentences what `connect()` does for the developer, and link to the kit folder on GitHub.

## Requirement 5: Footer

**User story:** As a judge, I want to find the source and the licence.

5.1 THE footer SHALL link to `https://github.com/luvudeshi/hallowand`.
5.2 THE footer SHALL name the MIT licence and link to the `LICENSE` file in the repository.
5.3 THE footer SHALL link to the phone page `/kit/pad/` for a visitor who already has a room code.
5.4 THE footer SHALL say that nothing leaves the room: motion goes from phone to screen directly.

## Requirement 6: Look and voice

**User story:** As the owner of the look, I want the page to follow `design.md` exactly.

6.1 THE page SHALL take every colour and font family from the variables in `kit/styles/tokens.css`. NO file in `site/` and NOT `index.html` SHALL write a colour value.
6.2 THE page SHALL set headings in `--font-display`, body text and controls in `--font-ui`, and code, room codes and folder names in `--font-mono`, with the fonts imported from the `@fontsource` packages in `site/main.ts`.
6.3 THE page background SHALL be `--ink` with a faint vignette and grain, and text SHALL be `--bone` or `--bone-dim`.
6.4 EVERY text and background pair the page uses SHALL have a contrast ratio of at least 4.5 to 1, and body text SHALL have at least 7 to 1.
6.5 THE page SHALL NOT set `--bone-dim` text smaller than 14 px.
6.6 ALL copy SHALL be in sentence case, with no exclamation mark, no emoji and no em dash, and SHALL never blame the visitor.
6.7 Text SHALL be left-aligned. Glows SHALL be soft. Motion SHALL last 240 to 400 ms for controls and use the curve in `--ease`.

## Requirement 7: Every screen size

**User story:** As a judge who may open the page on a phone, I want it to work there as well as on a laptop or a projector.

7.1 WHEN the page is 390 px wide, THE page SHALL lay its parts in one column and SHALL NOT scroll sideways.
7.2 WHEN the page is 1280 px or 1920 px wide, THE hero SHALL show the text on the left and the illustration on the right.
7.3 WHEN the page is 1280 px wide and 720 px tall, EVERY heading, paragraph, link, label and piece of code SHALL be 18 px or larger. This includes the card labels, the gesture lists, the folder names and code inside a sentence.
7.4 WHEN the page is 390 px wide, body text SHALL be 17 px or larger and every link or button SHALL be at least 44 px tall.
7.5 THE page SHALL keep its content within 1200 px and SHALL centre that column on wider screens.

## Requirement 8: Keyboard and screen readers

**User story:** As a keyboard user, I want to reach everything and see where I am.

8.1 EVERY link and the code box SHALL be reachable with Tab, in reading order.
8.2 WHEN an element has keyboard focus, THE page SHALL show a 3 px `--spectral` outline around it.
8.3 THE page SHALL offer a "Skip to the apps" link as its first focusable element.
8.4 THE page SHALL use one `h1`, an `h2` for each section, and `header`, `main` and `footer` landmarks.

## Requirement 9: Boundaries

**User story:** As a teammate, I want the landing page to stay in its own files.

9.1 THIS work SHALL change only `index.html`, `site/**`, `tests/unit/site*.test.ts`, `tests/property/site*.property.test.ts` and `.kiro/specs/site/**`.
9.2 THE page SHALL NOT import kit internals. It SHALL import only `kit/styles/tokens.css`, and the sample SHALL import only `planchette`.
9.3 THE page SHALL NOT call `connect()`, open a network connection, or write to the console.
9.4 THE geometry, timeline, keyframe text and code colouring SHALL be pure modules with no DOM, so they can be tested in Node.

## Requirement 10: Halloween

**User story:** As the owner of the look, I want the page to read as Halloween at first sight, not only as dark and elegant, and still be tasteful.

10.1 THE illustration SHALL show a small carved jack-o'-lantern beside the candle. WHILE motion is allowed, ITS glow SHALL flicker in step with the candle.
10.2 THE illustration SHALL show three small bats. WHILE motion is allowed, EACH bat SHALL cross the upper right of the picture now and then, SHALL take at least 5 seconds to cross, and SHALL be out of sight for more than half of its loop.
10.3 IF the visitor prefers reduced motion, THEN THE bats SHALL be parked by the board's moon, where they cover no letter and no word, and the flames, the jack-o'-lantern and the fog SHALL be still.
10.4 THE board's border SHALL carry a thin cobweb in one corner that covers no letter and no word.
10.5 THE illustration SHALL show low fog along its bottom edge. WHILE motion is allowed, THE fog SHALL drift slowly.
10.6 THE Last Ride picture SHALL read as a kart race: three rival karts ahead on the road that can be told apart (a witch, a skeleton, a pumpkin head), jack-o'-lantern markers down both kerbs, a haunted mansion with lit windows on the ridge, and bats across the moon.
10.7 THE Clicker picture SHALL stay calm and carry one small Halloween touch.
10.8 THE footer SHALL show a row of three small lit candles, hidden from screen readers.
10.9 THE page SHALL add one more dry line near the cards, in the voice of `design.md`.
10.10 ALL of this SHALL be drawn in code with token colours (6.1), SHALL animate only `transform` and `opacity` (2.9), and SHALL leave one focal element per screen.

## Round 2: look and feel (issue #44)

The owner asked for a much stronger look on every screen. The tone in `design.md` does not change. Where a line below disagrees with an earlier requirement, the line below wins, and it says so.

### Requirement 11: The hero is real

**User story:** As a judge with five seconds, I want to move something myself and see the phone move the planchette, so that I believe the idea before I read a word.

11.1 WHEN the visitor moves the mouse or drags a finger anywhere on the page, THE drawn phone SHALL tilt towards the pointer and THE planchette SHALL move over the board to match. Left of the window's middle tilts left, right tilts right.
11.2 WHEN the page is open on a phone that reports its own motion, THE drawn phone and the planchette SHALL follow the real tilt of that phone.
11.3 THE page SHALL ask for motion access only where the browser needs a tap for it, with one quiet button in the words of `design.md`: "Tap to let the spirits feel your hand." and the small line "(this lets the page read motion)". IF access is refused, THEN the page SHALL say what still works.
11.4 WHILE the visitor steers, THE planchette's window SHALL stay inside the board's border, THE phone SHALL never tilt past the maximum angle, and 2.14 SHALL still hold.
11.5 WHEN the window rests on a letter for 350 ms, THE read-out SHALL add that letter. THE read-out SHALL keep the last eight letters.
11.6 WHEN the visitor first steers, THE caption SHALL say "It moves." within 200 ms, and then how to write a letter down. BEFORE that, THE caption SHALL say how to steer with what the visitor has: a mouse, or a phone and a finger.
11.7 WHEN nobody has steered for 6 seconds, THE planchette SHALL glide home and the loop of 2.3 SHALL start again.
11.8 IF the visitor prefers reduced motion, THEN steering SHALL place the planchette on the nearest letter at once, with no glide, and with no input the still version SHALL show.
11.9 THE steering maths (pointer to tilt, device tilt to tilt, tilt to board position, the follow step, the letter under the window, the read-out) SHALL be pure modules with no DOM.
11.10 WHILE the illustration has not been drawn yet, THE stage SHALL show the planchette mark, a ring and one line in our voice. It SHALL never be an empty box.

### Requirement 12: Depth, pictures, copy button, reveals

**User story:** As a judge, I want a page that feels made: light with depth, real pictures of the apps, controls that answer.

12.1 NO section SHALL be a flat dark band. THE page SHALL layer a vignette, a faint grain, a slow haze and one warm glow behind the thing that matters in each section. Ember SHALL still be spent on one button.
12.2 THE Clicker card SHALL show a real picture of the running app, kept at `site/shots/clicker.png` (1280 x 720). This replaces 3.4 and 10.7 for that card.
12.3 THE Last Ride card SHALL show the file `site/shots/last-ride.png` (or `.webp`, `.jpg`; 1280 x 720) WHEN that file exists. Until then IT SHALL show the drawn picture of 10.6. NO markup SHALL pretend to be a picture of the running app.
12.4 EACH card SHALL have one clear button-like line that opens the app, and the whole card SHALL still be one link (3.6).
12.5 THE code box SHALL have a "Copy" button. WHEN it is pressed, THE ten lines SHALL go to the clipboard and the button SHALL say "Copied" for 2 seconds. IF the clipboard is not available, THEN THE page SHALL select the code and say "Press Ctrl+C to copy".
12.6 THE sample's colours SHALL be gentle: tints of the token colours mixed towards `--bone`, no full-strength ember in the code.
12.7 WHILE motion is allowed and the script has run, EACH section SHALL fade and rise into place as it scrolls into view, in 400 ms or less, once. WITHOUT script or with reduced motion, everything SHALL be visible from the start. IF the browser has not reported what is in view within 2.5 seconds, THEN everything SHALL be shown. NOTHING on the first screen SHALL wait for a reveal.
12.8 EVERY link and button SHALL answer a press (scale 0.97 in 80 ms where motion is allowed), and SHALL have a hover state and the 3 px focus ring of 8.2.
12.9 WHEN the page is 375 px or 320 px wide, IT SHALL NOT scroll sideways and every link or button SHALL be at least 44 px tall.
12.10 THE ids, classes, labels and links that the round 1 tests use SHALL stay. Any that change SHALL be listed in the pull request.

## First minute (issue #57)

A judge has a few minutes and nobody to ask. The page must say what to do, in order, on the first screen or right under it.

### Requirement 13: Try it in one minute

**User story:** As a judge who has never seen the project, I want the page to tell me what to do, in order, so that I am racing within a minute without asking anyone.

13.1 DIRECTLY after the hero, THE page SHALL have a section "Try it in one minute." with three numbered steps, in this order: open Last Ride on a laptop; scan the code with the phone camera; tilt the phone to steer.
13.2 THE section SHALL offer the two ways in again, with the same words as the hero: "Play Last Ride" and "Present with Clicker". Ember SHALL still be spent on one button (12.1), so these two are outlined.
13.3 UNDER each of the two, ONE line SHALL say what to expect: a three-lap kart race in 3D; a slide remote with a laser pointer and a sample deck.
13.4 ONE line SHALL tell people with no phone that each app lends a ghost phone and also runs from the keyboard.
13.5 THE section SHALL NOT push the live board out of the first screen at 1280 x 720 (1.6). THE hero SHALL have a small link "How to try it" that jumps to the section.
13.6 EVERY word in the section SHALL be 18 px or more at 1280 x 720, and each step number 56 px or more.
13.7 THE Last Ride card SHALL show a real picture of the 3D race, kept at `site/shots/last-ride.png` (1280 x 720) and shot from the deployed page. IF no good picture can be taken, THEN the slot SHALL keep the drawing (12.3). A black or wrong-looking picture SHALL NOT be committed.
13.8 THE page's words SHALL match what the apps do now: Last Ride is a 3D kart race; the phone on loan is called the ghost phone; the phone step comes first in both apps.
13.9 12.7 to 12.9 SHALL hold for the new section: it reveals once, every link answers a press and shows the focus ring, nothing scrolls sideways at 375 px or 320 px, and every link is at least 44 px tall.

## Kit first (issue #79)

The owner asked for the kit to lead the page, with the two apps shown as examples built with it. The kit's Workshop (`/kit/workshop/`, issue #74) is a page where you design a phone controller, try it live and copy the code. Same look, same tokens, same voice. Where a line below disagrees with an earlier requirement, the line below wins, and it says so.

### Requirement 14: Lead with the kit and the Workshop

**User story:** As a judge, I want the first thing I am offered to be the kit itself, so that I see the entry is a kit for any page and the two apps are examples of it.

14.1 THE hero's one ember call to action SHALL say "Build a controller" and link to `/kit/workshop/`. This replaces 1.4. "Play Last Ride" and "Present with Clicker" SHALL follow it, in that order, as quiet links (1.5 still holds).
14.2 THE hero SHALL keep the headline, the lede, the live board and the line "No phone? Borrow a ghost one." THE hero SHALL drop the "How to try it" link. This replaces the last sentence of 13.5.
14.3 THE top bar SHALL offer, in this order: "Workshop" (`/kit/workshop/`), "The apps" (`#apps`), "Code" (`#build`), "GitHub". "Workshop" and "GitHub" SHALL show at every width.
14.4 DIRECTLY after the hero, THE page SHALL have a section `#workshop` with the heading "Design it. Try it. Copy it.", a large real picture of the Workshop kept at `site/shots/workshop.png` (1280 x 720), three numbered steps in the style of 13.1 ("Pick the motions and buttons.", "Try it with your phone, or a ghost one.", "Copy the code into your page."), each with at most one short line under it, and an "Open the Workshop" link.
14.5 THE whole Workshop picture SHALL be one link to `/kit/workshop/`, with a text label, a visible focus ring, a hover state and a press state (12.8), inside a frame in the style of the code box.
14.6 THE ten-line sample (`#build`) SHALL come third, right after `#workshop`, with the heading "Or start from ten lines." and an "Open the Workshop" link next to "Read the kit on GitHub".
14.7 "One skeleton, two apps." (`#apps`) and "Try it in one minute." (`#try`) SHALL come after `#build`, in that order, and SHALL read as examples built with the kit. This replaces "directly after the hero" in 13.1.
14.8 THE skip link SHALL say "Skip to the Workshop" and go to `#workshop`. This replaces the words of 8.3; it is still the first focusable element.
14.9 THE one filled ember button SHALL stay the hero's (12.1). "Open the Workshop" SHALL be outlined in ember, like the app links of 13.2.
14.10 EVERY section SHALL be fully visible when the reveal script does not run (12.7).
14.11 WHEN the page is 1280 x 720 or 1440 x 900, THE headline and "Build a controller" SHALL be visible without scrolling, and THE top of the "Design it. Try it. Copy it." heading SHALL be on screen after one scroll of one window height. NO text SHALL be under 16 px, body text SHALL stay 18 px from 900 px up, nothing SHALL overlap and the page SHALL NOT scroll sideways. AT 390 x 844, nothing SHALL be cut off or overlap.
14.12 THE words SHALL follow `design.md`: sentence case, no exclamation marks, no em dashes, no marketing words.
14.13 THE last section before the footer SHALL be `#kiro`, with the heading "Spec first. The Kiro files are in the repo." and one line: "Every feature starts as a spec in the repo's .kiro folder. The steering docs pin the kit's API and the sensor maths. Hooks guard the contract and keep secrets out." IT SHALL say only what is true of the files, and SHALL NOT say who or what tool wrote which part (that is in `docs/kiro.md`).
14.14 THE section SHALL show three plain tiles in the page's style, each one link into the public repo: "Specs" (`.kiro/specs`), "Steering docs" (`.kiro/steering`) and "Hooks" (`.kiro/hooks`), each with its count, and one text link "How Kiro was used" to `docs/kiro.md`. THE counts SHALL be the number of folders in `.kiro/specs`, of `.md` files in `.kiro/steering` and of `.json` files in `.kiro/hooks`. IF a count on the page differs from the files, THEN a test SHALL fail.

## Requirement 15: The ghost phone is one click away (issue #95)

15.1 IN the hero line "No phone? Borrow a ghost one.", THE words "Borrow a ghost one" SHALL be a link to `/kit/workshop/`, underlined like the page's other text links, with the page's focus ring.

## Requirement 16: The try-it buttons read as their own row (issue #100)

16.1 IN `section#try`, THE row with "Play Last Ride", "Present with Clicker" and "No phone to hand?" SHALL stand apart from the three numbered steps above it, so "Present with Clicker" does not read as the action for step 2. THE space above the row SHALL be larger than before (44 px): 72 px or more from 900 px up, where the steps and the row share three columns, and 56 px or more below that.
16.2 THE change SHALL use spacing only: no new colour, rule or box. AT 1280 x 720 and 390 x 844 nothing SHALL overlap, be cut off or scroll sideways.

## Requirement 17: The hero is a staggered headline over a maple talking board (issue #118)

17.1 THE hero SHALL hold, in this order, one h1 "Turn any phone into a motion controller for any web page." set as two block lines (the second right-aligned from 900 px up), a `.hero-text` block (the buttons and the note, unchanged, with the actions stacked so "Build a controller" comes first), and the seance picture. THE hero SHALL hold no lede and no list of facts.
17.2 FROM 900 px up, THE headline SHALL span the top row, with the text block and the picture below it in two columns (1 : 2.2), the text block bottom-aligned. BELOW 900 px, THE order on screen SHALL be headline, picture, text.
17.3 THE spirit board SHALL be drawn as a lit maple board: a maple face and umber marks, both mixed from tokens with `color-mix`, digits in the display face, a dark planchette, and one soft ember glow behind the board.
17.4 THE change SHALL use only tokens from `tokens.css`, keep every font size at 18 px or more at 1280 px wide, add no ember background (12.1), and leave the motion rules and the other sections as they were.

## Requirement 18: Fewer template tells below the hero (issue #118)

18.1 NO link SHALL carry an arrow, drawn or typed. Links keep their words only. The `.arrow` rules, in the motion block too, SHALL go.
18.2 THE app cards SHALL have no eyebrow label ("Play", "Work").
18.3 IN the app cards' details list, THE terms (Gestures, Folder) SHALL be set in the UI face, in sentence case, in `--bone-dim`. THE folder value SHALL be in a `code` element.
18.4 THE `#kiro` section SHALL replace its three tiles with one plain sentence: "The .kiro folder in the repo holds 19 specs, 6 steering docs and 4 hooks." Each count and its noun SHALL be a link to the same repo folder as before, and the numbers SHALL stay the real counts (14.14). This replaces the tiles of 14.14.
18.5 AT 900 px and up, EVERY section head SHALL stay one column: the heading, then its paragraph under it, at most 38rem wide, 14 px apart, left aligned.
18.6 THE change SHALL use only tokens, keep every font size at 18 px or more at 1280 px wide, and keep one `.button`.


## Requirement 19: The talking board is the hero (issue #120)

Design plan, reviewed against the brief before building. Subject: a kit that makes a phone the planchette for any web page. Vernacular: a Victorian talking board printed on maple, read by candlelight. Palette: the table (`--ink`), maple (mixed from tokens), umber ink, bone for text on the table, ember only for the one button and the flame, spectral only for the planchette's window. Type: Fraunces for everything printed on the board and for headings; IBM Plex Sans for reading. Boldness is spent in one place: the board.

19.1 THE hero SHALL be one `.table` holding the h1 and the seance figure, followed by `.hero-text` (the actions and the note). THE h1 SHALL hold the name, "Hallowand", in a `.maker` span and the claim, "Turn any phone into a motion controller for any web page.", in a `.claim` span. This replaces 17.1 and 17.2.
19.2 FROM 900 px up, THE name and the claim SHALL be printed on the board, centred in the band between YES and NO and above the letters, in umber, leaning with the board (`SCENE.board.tiltDeg`), the way board makers printed their name. Their place and size come from `PRINT` in `site/hero/board.ts`, in board units, turned into shares of the table's width (container units). THE moon and its stars SHALL go, to make room.
19.3 THE scene SHALL be wide (920 x 470): the candle and the pumpkin left of the board, the phone right of it, on the same table. THE table SHALL be as wide as the page but short enough that the board and the actions fit the first screen. THE actions and the caption SHALL be centred under the board. BELOW 900 px, THE name and the claim SHALL be set above the board in bone.
19.4 THE bats SHALL park between the printed name and NO, above every letter.
19.5 BELOW THE hero, THE page SHALL be quieter: no rule or glow between sections; step numbers set at the size of the step's words, in `--bone-dim`; the app cards without a box (no border, fill or shadow on the card, the picture keeps its corners); the cards' links underlined like the page's other text links; the Workshop picture without its file-name bar.
19.6 THE change SHALL use only tokens, keep one `.button`, keep every font size at 18 px or more at 1280 px wide (a share of the table's width counts as nothing, so the floor is held by `max()`), and nothing SHALL overlap or scroll sideways at 1440 x 900, 1280 x 720 and 390 x 844.

## Requirement 20: The hero turns through three scenes (issue #124)

**User story:** As a visitor, I want the first picture to show what the kit is for, so I see it drives games and talks as well as a spirit board.

1. THE claim SHALL read "Turn any phone into a motion controller for any web page, game, or app."
2. THE hero picture SHALL turn through three scenes, each 5 to 10 seconds: the spirit board, a slide deck with a magic wand pointer, and a small kart race. Each is drawn on the same maple board, with the small phone on the right showing that app's controls.
3. WHEN the visitor steers the board or the picture is off screen, THE turning SHALL wait. WHEN the visitor clicks a scene's dot, THE hero SHALL show that scene and stop turning.
4. WHEN the visitor asks for reduced motion, THE scenes SHALL change without a fade and nothing inside them SHALL move.
