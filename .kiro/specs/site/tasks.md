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
- [x] 15. A larger phone in the hero that still covers no letter or digit at any tilt, with a taller picture to make room. Property 8. _Requirements: 2.14_
- [x] 16. Halloween dressing in the hero: a jack-o'-lantern by the candle, three bats, a cobweb on the board frame, low fog. Still when motion is reduced. _Requirements: 10.1 to 10.5, 2.9, 2.10_
- [x] 17. Halloween dressing on the rest of the page: the Last Ride picture as a race, a ghost doodle on the Clicker slide, three small candles in the footer, one more dry line by the cards. _Requirements: 10.6 to 10.9, 6.6_

Round 2 (issue #44):

- [x] 18. `site/hero/live.ts`: tilt from pointer and from device, target pose, follow step, letter under the window, dwell. Unit tests and Properties 9 to 11. _Requirements: 11.1, 11.2, 11.4, 11.5, 11.9_
- [x] 19. Live hero in `site/hero/render.ts`: pointer and device input, the frame loop, `is-live`, back to the loop after 6 s, the reduced-motion snap, the motion button, the caption, the loader in the stage. _Requirements: 11.1 to 11.8, 11.10_
- [x] 20. Depth: haze layer, a pool of light per section, hairlines, card and code box shadows. _Requirements: 12.1_
- [x] 21. Card pictures: the Clicker picture from the running app; the Last Ride slot that takes one file. _Requirements: 12.2 to 12.4_
- [x] 22. Copy button and gentle code colours. _Requirements: 12.5, 12.6_
- [x] 23. Section reveals and press states. _Requirements: 12.7, 12.8_
- [x] 24. Look at the running page at 1280 x 720, 1920 x 1080 and 375 x 812, with and without reduced motion; fix what looks weak; save pictures. _Requirements: 12.9, 1.6, 7.1 to 7.4_

First minute (issue #57):

- [x] 25. `section#try` in `index.html`: heading, three numbered steps, the two outlined app links with one line each, the no-phone line. The "How to try it" link in the hero. _Requirements: 13.1 to 13.5_
- [x] 26. Styles for the steps and the outlined links: sizes, press, hover and focus states, the reveal, one column on a phone. _Requirements: 13.6, 13.9_
- [x] 27. Words match the apps: 3D on the Last Ride card, "ghost phone" for the phone on loan. _Requirements: 13.8_
- [x] 28. Tests for 25 to 27 in `tests/unit/site-style.test.ts`. _Requirements: 13.1 to 13.6, 13.8, 13.9_
- [x] 29. The Last Ride picture from the deployed 3D race, or the slot left as it is with the reason written down. _Requirements: 13.7_
- [x] 30. Look at the running page at 1280 x 720, 1920 x 1080 and 375 x 812; fix what looks weak; save pictures. _Requirements: 13.5, 13.6, 13.9_

Kit first (issue #79):

- [x] 31. Hero and top bar: "Build a controller" as the one ember button to `/kit/workshop/`, the two apps as quiet links, no "How to try it", the new nav, the skip link to `#workshop`. _Requirements: 14.1 to 14.3, 14.8_
- [x] 32. `section#workshop` in `index.html`: heading, the framed picture link, three numbered steps, the outlined "Open the Workshop" link; the picture at `site/shots/workshop.png`. _Requirements: 14.4, 14.5, 14.9_
- [x] 33. Order and words: `#build` third with "Or start from ten lines." and the Workshop link; `#apps` then `#try`, reworded as examples. _Requirements: 14.6, 14.7, 14.12_
- [x] 34. Styles for the frame, the stacked steps and the press, hover and focus states; nothing hidden without the reveal script. _Requirements: 14.5, 14.10, 14.11_
- [x] 35. Tests for 31 to 34 in `tests/unit/site-style.test.ts`; property tests still at 200 runs or more. _Requirements: 14.1 to 14.10_
- [x] 36. Look at the running page at 1280 x 720, 1440 x 900 and 390 x 844; fix what is seen; save pictures. _Requirements: 14.11_
- [x] 37. `section#kiro`: heading, the line, three tiles with counts, the "How Kiro was used" link; a test that counts the files in `.kiro` and fails when the page differs. _Requirements: 14.13, 14.14_
- [x] 38. Shoot `site/shots/workshop.png` again after the Workshop fixes in #87 (no cut read-out, no empty editor box), still 1280 x 720. _Requirements: 14.4_

Ghost phone link (issue #95):

- [x] 39. Link "Borrow a ghost one" to `/kit/workshop/` in `index.html`, its style in `site/site.css`, and the test in `tests/unit/site-style.test.ts`. _Requirements: 15.1_
- [x] 40. Picture of the hero with the link focused at 1280 x 720 and 390 x 844. _Requirements: 15.1_

First-look spacing (issue #100):

- [x] 41. More space above `.try-apps` in `site/site.css`, and the test in `tests/unit/site-style.test.ts`. _Requirements: 16.1, 16.2_
- [x] 42. Pictures before and after of `section#try` at 1280 x 720 and 390 x 844. _Requirements: 16.1, 16.2_

Hero lockup (issue #118):

- [x] 43. Replace the hero markup in `index.html` with the staggered h1, `.hero-text` and the figure; replace the `.lockup` and `.facts` rules in `site/site.css` with the `.hero-title` grid layout. _Requirements: 17.1, 17.2, 17.4_
- [x] 44. Update the hero tests in `tests/unit/site-style.test.ts` (headline first, no facts or lede). _Requirements: 17.1, 17.2_
- [x] 45. Re-colour the spirit board as a maple board with umber marks and a glow behind it in `site/site.css`. _Requirements: 17.3, 17.4_
- [x] 46. Run typecheck and tests. _Requirements: 17.4_

Fewer template tells (issue #118):

- [x] 47. Remove the arrows, the card eyebrows and the Kiro tiles from `index.html` and `site/site.css`; one-column section heads; UI-face terms in the card details. _Requirements: 18.1 to 18.5_
- [x] 48. Update `tests/unit/site-style.test.ts` to describe the new design. _Requirements: 18.1 to 18.6_
- [x] 49. Run typecheck and tests. _Requirements: 18.6_


The talking board is the hero (issue #120):

- [x] 50. Widen the scene to 920 x 470 in `site/hero/seance.ts` (candle and pumpkin left, phone right), move the bats' parks and paths, drop the moon and the stars in `site/hero/render.ts`, move the fog to the new floor. _Requirements: 19.3, 19.4_
- [x] 51. Add `PRINT` to `site/hero/board.ts`: where the name and the claim are printed, in board units. _Requirements: 19.2_
- [x] 52. Rebuild the hero markup in `index.html` as one `.table` with the h1 (`.maker`, `.claim`) and the figure, then `.hero-text`. _Requirements: 19.1_
- [x] 53. Hero CSS in `site/site.css`: the table as a size container; from 900 px the h1 placed on the board in container units and leaning with it; centred actions and caption. _Requirements: 19.2, 19.3, 19.6_
- [x] 54. Quieter sections: remove the section rules and glows, plain step numbers, card chrome. _Requirements: 19.5_
- [x] 55. Tests: hero order and printing (`site-style.test.ts`, with `max()` and container units read), the printing's geometry and the bats (`site-hero.test.ts`), step numbers and section rules. _Requirements: 19.1 to 19.6_
- [x] 56. Run typecheck and tests; screenshots at 1440 x 900, 1280 x 720 and 390 x 844. _Requirements: 19.6_

The hero turns through three scenes (issue #124):

- [x] 57. Draw the slide deck and the race in `site/hero/scenes.ts`, mount them from `site/hero/render.ts` under the fog, with the dots and the captions. _Requirements: 20.2, 20.3, 20.4_
- [x] 58. Scene styles and the fade in `site/site.css`; the new claim in `index.html`. _Requirements: 20.1, 20.4_
- [x] 59. Tests in `tests/unit/site-scenes.test.ts`; screenshots of each scene at 1280 x 720, 1440 x 900 and 390 x 844. _Requirements: 20.1 to 20.4_
