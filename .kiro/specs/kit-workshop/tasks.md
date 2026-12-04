# Tasks: kit-workshop

Work in order. Tick a box in the same commit as the work. After each task run `npx tsc --noEmit` and the workshop tests. Requirement numbers refer to `requirements.md`; property numbers to `design.md`.

## Pure pieces

- [x] 1. Add `model.ts`: `Design`, actions, `presetDesign`, `reduceDesign`, `toLayout`, `slugFor`, with example tests (presets equal the sample layouts, blank, limits, ids follow labels). _Requirements: 1.2 to 1.5, 2.1 to 2.7_
  - [x] 1.1 Property 1: always a valid layout. _Requirements: 2.4, 2.5, 2.6, 2.7_
  - [x] 1.2 Property 4: edits stay local. _Requirements: 2.2, 2.3_
- [x] 2. Add `codegen.ts`: `writeCode`, `layoutLiteral`, `readLayoutLiteral`, with an example test per preset and a test that the code type-checks against the kit. _Requirements: 6.1 to 6.4_
  - [x] 2.1 Property 2: the code holds the layout. _Requirements: 6.1, 6.2_
  - [x] 2.2 Property 3: handlers match the design. _Requirements: 6.3_
- [x] 3. Add `log.ts`: `eventLine`, `logEvent`, with example tests. _Requirements: 5.3_
  - [x] 3.1 Property 5: the event list stays short and in order. _Requirements: 5.3_
- [x] 4. Add `copy.ts` with every visible word, and a test for the voice rules. _Requirements: 7.6_

## The page

- [x] 5. Add `kit/workshop/index.html`, `main.ts`, `bridge.ts`, and the one build input in `vite.config.ts`. _Requirements: 7.7_
- [x] 6. Add `frame.ts`: the pad loop inside the frame, attach, frames from the page, key presses. _Requirements: 3.1, 3.3, 3.7_
- [x] 7. Add `hand.ts`: tilt drag and arrow keys, aim pad, shake button and space, through the ghost pose maths. _Requirements: 3.4 to 3.7_
- [x] 8. Add `form.ts`, `meters.ts`, `page.ts`: the three columns, the preview pad, the real pad, the senders, the code tab with Copy. _Requirements: 1.1, 2.1 to 2.3, 3.2, 4.1 to 4.5, 5.1 to 5.4, 6.5, 6.6_
- [x] 9. Add `kit/styles/workshop.css` and a test: tokens only, readable sizes, motion opt-in and only transform and opacity. _Requirements: 7.2 to 7.5_

## Checks

- [x] 10. Pictures at 1280 x 720 (first load, each preset, a new button, tilt, shake, Copy, real phone pairing, a second tab as a phone) and one at 1440 x 900; measure text sizes; fix what is wrong. _Requirements: 7.1, 7.2_

## Issue #81: the kit from any page

- [x] 11. Add `kit/src/standalone.ts` and `standalone-css.ts`, one build input and a fixed file name for it in `vite.config.ts`, and tests. _Requirements: 9.1, 9.2_
- [x] 12. Add `kit/src/screen/pair-origin.ts` and use it on the origin line of `kit/src/screen/index.ts`, with tests. _Requirements: 9.3_
- [x] 13. Add `starter.ts`, the Download button and its help line, with tests and property 6. _Requirements: 10.1 to 10.5_
- [x] 14. Size the preview like a real phone, fit zone names in `pad.css`, shorter sample values, tighter Design column. _Requirements: 8.1 to 8.4_
- [x] 15. Open on a preset from `?start=`, parsed by a pure function with a test. _Requirements: 8.5_
- [x] 16. Build, serve `dist`, download the starter, open it from disk: pairing styles, QR address, ghost phone, a second tab as a phone. _Requirements: 9, 10_

## Issue #92: code for any page

- [x] 17. Add `kitModuleUrl` to `starter.ts` and use it for the starter and the code tab. _Requirements: 11.2_
- [x] 18. Add `codeForm` and the "Any page" and "This repo" copy, with unit tests for both forms and property 7. _Requirements: 11.2 to 11.4_
- [x] 19. Add the choice to the code bar in `page.ts`, with Copy copying the shown code, and its styles in `workshop.css`. _Requirements: 11.1, 11.5, 11.6_
- [x] 20. Paste the "Any page" code from the running Workshop into an empty HTML file, open it from disk, and check pairing and the ghost phone. Pictures at 1280 x 720 and 390 x 844 of both choices. _Requirements: 11_

## Issue #95: first-look fixes

- [x] 21. Sample values per read-out id in `codegen.ts`, used by the code, the starter and the preview; a sample picture for picture read-outs on the preview. _Requirements: 12.1, 12.2_
- [x] 22. Drop stale lines from "Last events" when the layout changes (`log.ts`, `meters.ts`). _Requirements: 12.3_
- [x] 23. Build the key hint from the button count (`copy.ts`, `page.ts`). _Requirements: 12.4_
- [x] 24. One set of column widths for both tabs in `workshop.css`. _Requirements: 12.5_
- [x] 25. Stage height from the phone on narrow screens (`stage.ts`, `page.ts`). _Requirements: 12.6_
- [x] 26. Pictures at 1280 x 720 and 390 x 844 of wheel, remote and Blank; measure cut read-outs, the Phone heading on both tabs and the hint. _Requirements: 12_

## Issue #102: the controls row and pasted code

- [x] 27. In `workshop.css`, make the three-motion row share the column: equal cards that can shrink, a track and a pad that shrink with them. A style test for the rules. _Requirements: 13.1, 13.2_
- [x] 28. Move `safeScript` to `codegen.ts`, return `writeCode` through it, and re-export it from `starter.ts`. Unit tests for both forms and property 8. _Requirements: 13.3, 13.4_
- [x] 29. Measure the row against its column with all three motions at 1280 x 720, 1366 x 768, 1440 x 810, 1920 x 1080, 1024 x 768 and 390 x 844, and with the wheel and remote presets, before and after. Pictures of the three-motion row. _Requirements: 13.1, 13.2_
- [x] 30. Paste the "Any page" code for an app named with `</script>` into an empty HTML file, open it from disk, and check pairing and the ghost phone. _Requirements: 13.3_

## Issue #104: a true neutral pose

- [x] 31. Add `hold.ts` with `holdFor`, `holdChanged`, `startSettle` and `settleStep`, with unit tests and property 9. _Requirements: 14.1, 14.2_
- [x] 32. In `page.ts`, start the count in `apply` when the hold changed and re-centre the preview pad from a `raw` listener. Leave the real pad alone. _Requirements: 14.1, 14.4_
- [x] 33. In `hand.ts`, put the aim back in the middle when Point goes off. _Requirements: 14.3_
- [x] 34. Read the meters at rest in the running Workshop for each click order, before and after, and check that the aim pad and the tilt track still move the readings. _Requirements: 14_

## Issue #106: a design with Point is upright

- [x] 35. In `model.ts`, add `sidewaysAllowed`, make Point switch the design upright and refuse Sideways while Point is on, with unit tests and property 10. _Requirements: 15.1, 15.2_
- [x] 36. In `form.ts`, `copy.ts` and `workshop.css`, disable Sideways while Point is on and show the line that says why. Draw the focus ring of a two-way switch inside the option. _Requirements: 15.3, 15.5_
- [x] 37. In the running Workshop, check Racing wheel then Point (upright pad, tilt track reads steer 1.00 and -1.00), the note, the disabled option and the keyboard, with pictures at 1280 x 720 and 1440 x 900. _Requirements: 15_

## Issue #108: every focus ring shows whole

- [x] 38. In `workshop.css`, draw the tab's focus ring inside the tab and give the Design column, the panels and the page `scroll-padding`, with unit tests. _Requirements: 16.1, 16.2_
- [x] 39. Press Tab through the running Workshop in each state and size of 16.3, before and after, and count the cut rings. _Requirements: 16.3_

## Issue #116: the Accent switch fits its row

- [x] 40. In `workshop.css`, give the Design column 14 px side padding and the options of a two-way switch 8 px side padding with 5 px after the dot. A style test that adds up the room and the switch from the rules. _Requirements: 17.1, 17.3_
- [x] 41. Measure every control in the Design column against the column's padding at the sizes of 17.2, before and after, and rerun the controls row and focus ring checks. _Requirements: 17.2, 17.3_
