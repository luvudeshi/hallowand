# Tasks: kit-protocol

Requirements: `requirements.md`. Design: `design.md`. After each task: tick it, run `npm run typecheck` and `npm test`, commit with a message ending in `(#1)`.

- [ ] 1. Message types and `encode` in `kit/src/protocol.ts`: `PROTOCOL_VERSION`, `NO_SEQ`, every message interface, `Message`, `MESSAGE_KINDS`, `DecodeResult`, `encode`. _Requirements: 1.1 to 1.7, 2.1, 2.2, 5.3, 8.1, 8.4, 8.5_
- [ ] 2. `decode` in `kit/src/protocol.ts`: step-by-step classification, field readers, per-kind parsers, `Malformed` backstop. _Requirements: 3.1 to 3.10, 4.2_
- [ ] 3. `acceptMotion` in `kit/src/protocol.ts`. _Requirements: 5.1, 5.2, 5.4_
- [ ] 4. Unit tests `tests/unit/protocol.test.ts`: every kind round-trips with exact text, each rejection reason, `__proto__`, `1e999`, `acceptMotion` examples. _Requirements: 1.x to 5.x_
- [ ] 5. Property tests for the protocol in `tests/property/protocol.property.test.ts`: Properties 1 and 2 (round trip, decode never throws), with message generators. _Requirements: 4.1, 3.1, 3.2_
- [ ] 6. Property tests: Properties 3 to 7 (unknown kinds, wrong versions, truncation, unknown fields, corrupted fields). _Requirements: 3.3, 3.5 to 3.8, 3.10, 4.2_
- [ ] 7. Property test: Property 8 (`acceptMotion` never accepts `seq` ≤ last). _Requirements: 5.1, 5.2_
- [ ] 8. `kit/src/room.ts`: `ROOM_ALPHABET`, `ROOM_CODE_LENGTH`, `newRoomCode`, `isRoomCode`, `normaliseRoomCode`. _Requirements: 6.1 to 6.8, 8.1, 8.4_
- [ ] 9. `kit/src/room.ts`: `pairUrl`, `peerId`. _Requirements: 7.1 to 7.3_
- [ ] 10. Unit tests `tests/unit/room.test.ts`. _Requirements: 6.x, 7.x_
- [ ] 11. Property tests: Properties 9 to 12 (room codes, `isRoomCode`, normalisation, pairing identifiers). _Requirements: 6.1 to 6.8, 7.1 to 7.3_
- [ ] 12. Final check: `npm run typecheck` and `npm test` green; neither module is exported from `kit/src/index.ts`; no `any`, `@ts-ignore` or console output in the new files; only owned files changed. _Requirements: 8.1 to 8.5_
