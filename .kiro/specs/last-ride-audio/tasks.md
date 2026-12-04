# Last Ride audio: tasks

Work in order. Tick a task when its code and tests are in and `npx tsc --noEmit` and the narrow tests are green.
Design: `design.md`. Requirements: `requirements.md`.

- [x] 1. The score, pure
  - `score.ts`: scale, tempo, the 32 bars of chords, the box patterns, the lead phrases, `notesAt`, `loopNotes`, `due`, levels, `worstCase`, the stingers, `follow`.
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 2.1-2.8, 3.2, 3.3, 4.1, 4.2_
- [x] 2. The wail shape, pure
  - `wail.ts`: `wailShape`, `WAIL_RANGES`, `WAIL_GAP`, `wailAllowed`.
  - _Requirements: 5.1, 5.2, 5.3_
- [x] 3. Tests for the pure files
  - [x] 3.1 `tests/unit/last-ride-audio.test.ts`: bar count, sections, tempo, a whole race through `follow`, wail examples, the gap.
    - _Requirements: 1.1, 2.1-2.8, 5.3_
  - [x] 3.2 `tests/property/last-ride-audio.property.test.ts`: properties 1 to 8, 200 runs or more each.
    - _Requirements: 1.1, 1.2, 3.2, 3.3, 4.1, 4.2, 5.1, 5.2, 5.3, 2.1-2.8_
- [x] 4. The players
  - `music.ts`: voices, one player per page, the look-ahead timer, the duck, mute, page visibility.
  - `ghost.ts`: `playWail`.
  - _Requirements: 1.3, 2.1-2.8, 3.1, 3.3, 4.4, 6.1, 6.2, 6.4, 6.5_
- [x] 5. The synth
  - `synth.ts`: compressor on the master, music joined in `wake()`, signals from `engine()` and `play()`, the wail on `bump`, mute for the music, `finish` in D major.
  - _Requirements: 2.1, 4.3, 4.4, 5.1, 5.3, 5.4, 6.1, 6.2, 6.3, 6.6_
- [x] 6. Checks in a browser
  - `render.ts`: offline renders of the title music, the race music and one wail.
  - Measure RMS on the title, in the race and muted; peak, RMS and bands of the offline renders; no console errors.
  - _Requirements: 4.2, 4.3, 6.3_
