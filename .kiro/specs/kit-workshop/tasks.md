# Tasks: kit-workshop

Work in order. Tick a box in the same commit as the work. After each task run `npx tsc --noEmit` and the workshop tests. Requirement numbers refer to `requirements.md`; property numbers to `design.md`.

## Pure pieces

- [ ] 1. Add `model.ts`: `Design`, actions, `presetDesign`, `reduceDesign`, `toLayout`, `slugFor`, with example tests (presets equal the sample layouts, blank, limits, ids follow labels). _Requirements: 1.2 to 1.5, 2.1 to 2.7_
  - [ ] 1.1 Property 1: always a valid layout. _Requirements: 2.4, 2.5, 2.6, 2.7_
  - [ ] 1.2 Property 4: edits stay local. _Requirements: 2.2, 2.3_
- [ ] 2. Add `codegen.ts`: `writeCode`, `layoutLiteral`, `readLayoutLiteral`, with an example test per preset and a test that the code type-checks against the kit. _Requirements: 6.1 to 6.4_
  - [ ] 2.1 Property 2: the code holds the layout. _Requirements: 6.1, 6.2_
  - [ ] 2.2 Property 3: handlers match the design. _Requirements: 6.3_
- [ ] 3. Add `log.ts`: `eventLine`, `logEvent`, with example tests. _Requirements: 5.3_
  - [ ] 3.1 Property 5: the event list stays short and in order. _Requirements: 5.3_
- [ ] 4. Add `copy.ts` with every visible word, and a test for the voice rules. _Requirements: 7.6_

## The page

- [ ] 5. Add `kit/workshop/index.html`, `main.ts`, `bridge.ts`, and the one build input in `vite.config.ts`. _Requirements: 7.7_
- [ ] 6. Add `frame.ts`: the pad loop inside the frame, attach, frames from the page, key presses. _Requirements: 3.1, 3.3, 3.7_
- [ ] 7. Add `hand.ts`: tilt drag and arrow keys, aim pad, shake button and space, through the ghost pose maths. _Requirements: 3.4 to 3.7_
- [ ] 8. Add `form.ts`, `meters.ts`, `page.ts`: the three columns, the preview pad, the real pad, the senders, the code tab with Copy. _Requirements: 1.1, 2.1 to 2.3, 3.2, 4.1 to 4.5, 5.1 to 5.4, 6.5, 6.6_
- [ ] 9. Add `kit/styles/workshop.css` and a test: tokens only, readable sizes, motion opt-in and only transform and opacity. _Requirements: 7.2 to 7.5_

## Checks

- [ ] 10. Pictures at 1280 x 720 (first load, each preset, a new button, tilt, shake, Copy, real phone pairing, a second tab as a phone) and one at 1440 x 900; measure text sizes; fix what is wrong. _Requirements: 7.1, 7.2_
