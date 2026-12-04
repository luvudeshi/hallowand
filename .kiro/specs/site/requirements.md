# Requirements: site

The landing page at the root of the site (`index.html` and `site/`). It is the first thing a judge opens. It must say what Planchette is in one sentence, show the idea moving, send people to the two apps, and show that building a third app takes ten lines.

Sources: issue #10 and the owner's notes after the first look at the running page (more Halloween, a larger phone, 18 px labels), `product.md` (principles, the two applications), `tech.md` (the kit contract, pairing URL), `structure.md` (`index.html`, `site/main.ts`), `design.md` (tokens, layout and motion, voice, accessibility, assets), `AGENTS.md` §4 and §6.

Glossary
- **Hero**: the first screen of the page: the headline, the lede, the call to action and the illustration.
- **Illustration**: the picture in the hero. A spirit board, a planchette that glides over it, a phone that tilts, and a candle, with a jack-o'-lantern, a cobweb, three bats and low fog around them. Drawn as SVG by `site/hero/`.
- **Board word**: the word the planchette spells. It is `IT MOVES`, the line `design.md` gives for the connected moment.
- **Timeline**: the list of poses the planchette passes through in one loop, each with a time between 0 and 1.
- **Sample**: the file `site/sample/build-your-own.ts`, shown on the page as text.
- **Still version**: what the illustration shows when motion is not allowed: the planchette at rest on the last letter of the board word, with every letter of the read-out lit, the bats parked by the board's moon, and the flames, the jack-o'-lantern and the fog still.

## Requirement 1: Say what it is

**User story:** As a judge with three minutes, I want to know what Planchette is from the first screen, so that I know what I am about to try.

1.1 THE page SHALL show one `h1` sentence that says what Planchette is: it turns any phone into a motion controller for any web page.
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

5.1 THE footer SHALL link to `https://github.com/luvudeshi/planchette`.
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
