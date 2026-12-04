# Last Ride 3D world: tasks

- [ ] 1. Dependencies and steering
  - [ ] 1.1 Add `three` 0.187.0 and `@types/three` 0.187.0, pinned, and list them in `tech.md`. _Requirements: 6.1_

- [ ] 2. Pure maths
  - [ ] 2.1 `palette3d.ts`: token mirror and mixes. _Requirements: 10.1_
  - [ ] 2.2 `track.ts`: `makeTrack`, `frameAt`, `toWorld`, `surface`, `hillAt`. _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8_
  - [ ] 2.3 Property tests for Properties 1 to 5 (track). _Requirements: 1.3, 1.4, 1.5, 1.6, 1.7_
  - [ ] 2.4 `camera.ts`: `cameraPose` for chase, orbit and countdown. _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8_
  - [ ] 2.5 Property tests for Properties 6 to 8 (camera). _Requirements: 5.1, 5.2, 5.6, 5.7_
  - [ ] 2.6 `chunks.ts` and the property test for Property 9 (chunks cover the view). _Requirements: 2.1, 2.2_
  - [ ] 2.7 `quality.ts` and the property test for Property 10 (quality only falls). _Requirements: 6.3, 6.4_
  - [ ] 2.8 `placement.ts` and the property test for Property 11 (scenery keeps off the road). _Requirements: 3.4_

- [ ] 3. The scene
  - [ ] 3.1 `road.ts`: pooled ribbon chunks with asphalt, lines, kerbs, verges; lap line. _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5_
  - [ ] 3.2 `sky.ts`: dome, stars, moon, halo, clouds, silhouette rings, ground, mansion hill. _Requirements: 3.1, 3.2, 3.3_
  - [ ] 3.3 `scenery.ts`: instanced roadside models, glow points, light pools. _Requirements: 3.4, 3.5_
  - [ ] 3.4 `actors.ts`: karts and obstacles from the models. _Requirements: 4.1, 4.2, 4.3, 4.4_
  - [ ] 3.5 `particles.ts`: sparks, flame, dust, leaves, wisps, fog, bats, speed streaks. _Requirements: 3.5, 3.6, 7.1, 7.2, 7.3, 7.5_
  - [ ] 3.6 `renderer3d.ts`: lights, shadows, tone mapping, bloom, quality steps, the HUD canvas. _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 7.4, 8.1_

- [ ] 4. The seam
  - [ ] 4.1 `pick.ts`: `wantsFlat`, `makeWorldRenderer`, fallback on no WebGL and on context loss. _Requirements: 9.1, 9.2, 9.3_
  - [ ] 4.2 `view/app.ts`: pick the world renderer through `makeWorldRenderer`. _Requirements: 8.1, 8.2, 9.1_
  - [ ] 4.3 Example tests: imports in Node, `wantsFlat`, quality steps, flat start. _Requirements: 9.4, 1.8_

- [ ] 5. Seen in the browser
  - [ ] 5.1 Title, countdown, a bend, a hill, a boost, a hit, rivals, the lap line at 1280x720. _Requirements: 5.7, 5.8, 1.1, 1.2, 7.2, 7.4, 4.1, 2.5_
  - [ ] 5.2 Frame rate with the WebGL renderer name; build size of the Last Ride chunk. _Requirements: 6.4_
