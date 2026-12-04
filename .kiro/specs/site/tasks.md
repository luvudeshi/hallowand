# Tasks: site

Requirements: `requirements.md`. Design: `design.md`. After each task: tick it, run `npx tsc --noEmit` and the site tests, commit with a message ending in `(#10)`.

- [x] 1. Board geometry in `site/hero/board.ts`: `BOARD`, `LETTERS`, `HOME`, `boardGlyphs`, `glyphFor`. _Requirements: 2.1, 2.4, 9.4_
- [x] 2. Timeline in `site/hero/seance.ts`: `BOARD_WORD`, `spell`, `restPose`, `phonePose`. _Requirements: 2.3 to 2.8, 9.4_
  - [x] 2.1 `keyframesCss` and `seanceCss`: keyframe text for the planchette, the phone and the read-out, inside the reduced-motion media query. _Requirements: 2.7, 2.9, 2.10_
- [x] 3. Unit tests `tests/unit/site-hero.test.ts`. _Requirements: 2.1, 2.3, 2.4, 2.9_
- [x] 4. Property tests in `tests/property/site.property.test.ts`: Property 1 (the loop closes), Property 2 (lands on each letter), Property 3 (the window never leaves the board), Property 4 (a repeated letter is seen twice), Property 5 (the phone follows), Property 6 (only transform and opacity). _Requirements: 2.3 to 2.10, 6.1_
- [x] 5. The sample `site/sample/build-your-own.ts`, ten lines against the real contract. _Requirements: 4.1, 4.2, 4.4, 4.5_
- [x] 6. `tokenise` in `site/sample/highlight.ts`. _Requirements: 4.6, 9.4_
- [x] 7. Unit tests `tests/unit/site-sample.test.ts` and Property 7 (colouring is lossless). _Requirements: 4.1, 4.4, 4.5, 4.6_
- [x] 8. `index.html`: skip link, top bar, hero text and mount points, the two cards with their pictures, the build section, the footer. _Requirements: 1.1 to 1.5, 2.12, 2.13, 3.1 to 3.7, 4.8, 5.1 to 5.4, 8.3, 8.4_
- [x] 9. `site/site.css`: tokens only, type scale, hero, cards, code box, footer, focus ring, grain and vignette, the three window sizes, reduced motion. _Requirements: 1.6, 3.5, 3.6, 4.7, 6.1 to 6.7, 7.1 to 7.5, 8.2_
- [x] 10. `site/hero/render.ts`, `site/sample/render.ts` and `site/main.ts`: fonts, styles, mount the illustration and the sample, pause off screen. _Requirements: 2.1, 2.2, 2.10 to 2.12, 4.3, 6.2, 9.2, 9.3_
- [x] 11. Unit tests `tests/unit/site-style.test.ts`: no colour outside tokens, every `var()` has a token, contrast floors, motion rules, copy rules, required links. _Requirements: 1.4, 1.5, 3.2, 5.1 to 5.3, 6.1, 6.4, 6.6, 2.9, 2.10_
- [x] 12. Final check: `npx tsc --noEmit` and the site tests green; only owned files changed; no `any`, `@ts-ignore` or console output. _Requirements: 9.1 to 9.4_
- [ ] 13. Look at the running page at 390 x 844, 1280 x 720 and 1920 x 1080, with and without reduced motion, and by keyboard; fix what is seen. _Requirements: 1.6, 7.1 to 7.4, 8.1, 8.2_

Polish round, after the first look at the running page:

- [x] 14. Text size: card labels, gesture lists, folder names, the code box file name and code inside a sentence are 18 px from 900 px up. The style test works out every `font-size` at 1280 px and fails under 18 px. _Requirements: 7.3_
- [ ] 15. A larger phone in the hero that still covers no letter or digit at any tilt, with a taller picture to make room. Property 8. _Requirements: 2.14_
- [ ] 16. Halloween dressing in the hero: a jack-o'-lantern by the candle, three bats, a cobweb on the board frame, low fog. Still when motion is reduced. _Requirements: 10.1 to 10.5, 2.9, 2.10_
- [ ] 17. Halloween dressing on the rest of the page: the Last Ride picture as a race, a ghost doodle on the Clicker slide, three small candles in the footer, one more dry line by the cards. _Requirements: 10.6 to 10.9, 6.6_
