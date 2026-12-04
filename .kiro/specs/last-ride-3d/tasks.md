# Last Ride 3D world: tasks

- [x] 1. Dependencies and steering
  - [x] 1.1 Add `three` 0.187.0 and `@types/three` 0.187.0, pinned, and list them in `tech.md`. _Requirements: 6.1_

- [x] 2. Pure maths
  - [x] 2.1 `palette3d.ts`: token mirror and mixes. _Requirements: 10.1_
  - [x] 2.2 `track.ts`: `makeTrack`, `frameAt`, `toWorld`, `surface`, `hillAt`. _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8_
  - [x] 2.3 Property tests for Properties 1 to 5 (track). _Requirements: 1.3, 1.4, 1.5, 1.6, 1.7_
  - [x] 2.4 `camera.ts`: `cameraPose` for chase, orbit and countdown. _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8_
  - [x] 2.5 Property tests for Properties 6 to 8 (camera). _Requirements: 5.1, 5.2, 5.6, 5.7_
  - [x] 2.6 `chunks.ts` and the property test for Property 9 (chunks cover the view). _Requirements: 2.1, 2.2_
  - [x] 2.7 `quality.ts` and the property test for Property 10 (quality only falls). _Requirements: 6.3, 6.4_
  - [x] 2.8 `placement.ts` and the property test for Property 11 (scenery keeps off the road). _Requirements: 3.4_

- [x] 3. The scene
  - [x] 3.1 `road.ts`: pooled ribbon chunks with asphalt, lines, kerbs, verges; lap line. _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5_
  - [x] 3.2 `sky.ts`: dome, stars, moon, halo, clouds, silhouette rings, ground, mansion hill. _Requirements: 3.1, 3.2, 3.3_
  - [x] 3.3 `scenery.ts`: instanced roadside models, glow points, light pools. _Requirements: 3.4, 3.5_
  - [x] 3.4 `actors.ts`: karts and obstacles from the models. _Requirements: 4.1, 4.2, 4.3, 4.4_
  - [x] 3.5 `particles.ts`: sparks, flame, dust, leaves, wisps, fog, bats, speed streaks. _Requirements: 3.5, 3.6, 7.1, 7.2, 7.3, 7.5_
  - [x] 3.6 `renderer3d.ts`: lights, shadows, tone mapping, bloom, quality steps, the HUD canvas. _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 7.4, 8.1_

- [x] 4. The seam
  - [x] 4.1 `pick.ts`: `wantsFlat`, `makeWorldRenderer`, fallback on no WebGL and on context loss. _Requirements: 9.1, 9.2, 9.3_
  - [x] 4.2 `view/app.ts`: pick the world renderer through `makeWorldRenderer`. _Requirements: 8.1, 8.2, 9.1_
  - [x] 4.3 Example tests: imports in Node, `wantsFlat`, quality steps, flat start. _Requirements: 9.4, 1.8_

- [x] 5. Seen in the browser
  - [x] 5.1 Title, countdown, a bend, a hill, a boost, a hit, rivals, the lap line at 1280x720. _Requirements: 5.7, 5.8, 1.1, 1.2, 7.2, 7.4, 4.1, 2.5_
  - [x] 5.2 Frame rate with the WebGL renderer name; build size of the Last Ride chunk. _Requirements: 6.4_

- [x] 6. Views and looks
  - [x] 6.1 `camera.ts`: the close chase view; Property 7 covers both views. _Requirements: 11.1_
  - [x] 6.2 `palette3d.ts`: `LOOKS3` and `nextLook`; `sky.ts`: `tint`. _Requirements: 11.2_
  - [x] 6.3 `renderer3d.ts`: the C and V keys. _Requirements: 11.1, 11.2, 11.3_
  - [x] 6.4 Seen in the browser: both views and all three looks. _Requirements: 11.1, 11.2_

- [ ] 7. Feel (#61)
  - [x] 7.1 `track.ts`: `TURN` 0.03. _Requirements: 12.1_
  - [x] 7.2 `actors.ts`: rival spin and the player's hit wobble. _Requirements: 12.2, 12.3, 12.6_
  - [ ] 7.3 (Dropped for the deadline.) `particles.ts`: streaks follow speed, with a punch at the start of a boost. _Requirements: 12.4, 12.6_
  - [ ] 7.4 (Dropped for the deadline.) `camera.ts`: optional `speed` widens the field of view; Property 12. _Requirements: 12.5, 12.6_
  - [ ] 7.5 Seen in the browser at 1280x720: a full lap, a ram, a lantern, a drift through a bend. _Requirements: 12.1 to 12.4_
