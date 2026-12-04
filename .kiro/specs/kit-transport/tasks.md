# Tasks: kit transports

Tick a box when the task is done and `npm run typecheck` and `npm test` are green. Requirement numbers refer to `requirements.md`.

- [x] 1. Add `kit/src/transport/errors.ts`: `TransportErrorCode`, `TransportError` (with `cause`), `transportError()`, `peerErrorCode()`. Example tests for every mapping in `tests/unit/transport.test.ts`. _Requirements: 5.1, 5.2, 5.3_
- [x] 2. Add `kit/src/transport/channel-core.ts`: `createChannelCore` with handler lists, buffering until the first handler, ordered close marker, close-once, send-after-close drop, handler-error isolation. Example tests using a stub wire. _Requirements: 1.1, 1.2, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 1.10_
- [x] 3. Add `kit/src/transport/loopback.ts`: `loopbackPair`, `loopbackTransport` (host/join rendezvous, room freed after pairing, `close()`), and `kit/src/transport/index.ts` exporting what exists so far. Example tests for 2.1 to 2.10, including "delivers on a microtask, not synchronously". _Requirements: 2.1 to 2.10, 5.4, 6.5_
- [x] 4. Property tests for the shared channel rules on loopback. _Requirements: 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 2.1, 2.3_
  - [x] 4.1 Property 1: intact and in order
  - [x] 4.2 Property 2: directions are independent
  - [x] 4.3 Property 3: close fires once and ends delivery
  - [x] 4.4 Property 4: graceful close
  - [x] 4.5 Property 5: late handlers lose nothing
  - [x] 4.6 Property 6: a bad handler hurts nobody
- [x] 5. Property test 10: rooms do not leak on `loopbackTransport`. _Requirements: 2.4, 2.5, 2.6, 2.9_
- [x] 6. Add `kit/src/transport/fakes.ts` with a fake `BroadcastChannel` bus, then `kit/src/transport/broadcast.ts`: `broadcastTransport` with the envelope protocol, join retries and timeout, third-tab isolation, `bye`, `unsupported`. Example tests with fake timers, plus one test against Node's real `BroadcastChannel`. _Requirements: 3.1 to 3.10_
- [x] 7. Property test 7: broadcast is intact and ordered, with a third tab present. _Requirements: 3.3, 3.5, 3.6_
- [x] 8. Extend `fakes.ts` with a fake PeerJS broker, then add `kit/src/transport/peer.ts`: `peerTransport`, `hostPeerId`, lazy default `createPeer`, host and join flows, error mapping, timeout, one-phone pinning, motion-before-reliable race, fallback to reliable, peer destruction on close. Example tests for each acceptance criterion in requirement 4, including that `createPeer` is not called at construction. _Requirements: 4.1 to 4.18, 5.1, 5.4_
- [x] 9. Property tests on the peer transport. _Requirements: 4.1, 4.9, 4.10, 4.12, 5.2_
  - [x] 9.1 Property 8: peer routing
  - [x] 9.2 Property 9: error mapping is total and stable
  - [x] 9.3 Property 11: host id format
- [x] 10. Finish `kit/src/transport/index.ts` (exports per 6.5). Check that no module in `kit/src/transport/` uses `any`, `@ts-ignore` or console output other than `[planchette]` warnings, and that nothing outside `types.ts` and itself is imported. Run `npm run typecheck` and `npm test`. _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5_
