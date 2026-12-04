# Last Ride 3D models: tasks

- [x] 1. The contract and stand-ins
  - [x] 1.1 `index.ts`: the contract's types and the five build functions, with simple stand-in shapes so the world can code against real exports. _Requirements: 1.1, 3.1, 4.1, 4.4, 5.1_

- [x] 2. Foundations
  - [x] 2.1 `palette.ts`: colour numbers mirrored from `kit/styles/tokens.css`. _Requirements: 6.6_
  - [x] 2.2 `kit.ts`: `Sculpt`, rounded box, lathe, tube, prism, shared materials, `triangles`, `seeded`. `types.ts`: the contract's types. _Requirements: 6.1, 6.2, 6.3, 6.5_

- [x] 3. Karts
  - [x] 3.1 `karts/rig.ts` and `karts/parts.ts`: the rig, wheels, flames, brake glow and `tick`. _Requirements: 2.1 to 2.10_
  - [x] 3.2 The player's ghost in a coffin kart. _Requirements: 1.1, 1.2, 1.3, 1.4_
  - [x] 3.3 Seven rivals: witch, skeleton, pumpkin, vampire, mummy, scarecrow, reaper. _Requirements: 1.1, 1.2, 1.3, 1.4_
  - [x] 3.4 The plain kart and the id lookup. _Requirements: 1.5, 1.6_
  - [x] 3.5 Property tests for Property 1 (finite transforms), Property 2 (bad numbers are safe), Property 3 (reduced motion is still), Property 4 (faster turns further) and Property 8 (unknown names fall back). _Requirements: 1.5, 2.1, 2.5, 2.10, 5.4_

- [x] 4. Scenery
  - [x] 4.1 Tombstone, cross, dead tree, pumpkin, lamp post. _Requirements: 3.1 to 3.6_
  - [x] 4.2 Fence, mausoleum, scarecrow, candles, coffins. _Requirements: 3.1 to 3.6_
  - [x] 4.3 Property tests for Property 5 (same in, same out) and Property 6 (models stay in their box). _Requirements: 3.4, 3.7, 3.8_

- [x] 5. Landmarks and obstacles
  - [x] 5.1 `arch.ts`: the bone arch. Property test for Property 7 (the arch fits any road). _Requirements: 4.1, 4.2, 4.3, 4.6_
  - [x] 5.2 `mansion.ts`: the mansion. _Requirements: 4.4, 4.5_
  - [x] 5.3 `obstacles.ts`: one model per obstacle kind, sized to the spec. _Requirements: 5.1 to 5.4_

- [x] 6. Unit tests for every model: builds, no NaN, sizes, triangle limits, glow, no lights. _Requirements: 1.3, 1.4, 3.3, 3.5, 3.6, 4.3, 4.5, 5.2, 5.3, 6.2, 6.4, 6.7_

- [x] 7. The gallery page (`gallery.html`, `gallery.ts`) with `?only=<name>`. _Requirements: 7.1 to 7.4_

- [x] 8. Look at every model at 1280 by 720 and fix anything that reads as a blob. _Requirements: 1.2_
  - Fixed after looking: the reaper's stern lantern now hangs to one side and his robe is lighter; the mummy's bandages fan out sideways; glow strengths were lowered towards 2 so the colours keep more of their hue.
