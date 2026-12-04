# Requirements: kit transports

Three implementations of `Transport` / `Channel` (see `kit/src/types.ts` and `.kiro/steering/tech.md`): **loopback** (in memory), **broadcast** (two tabs of one browser) and **peer** (PeerJS, real phones). Retry and reconnect policy belongs to the screen-side issue. Transports only report `onClose`.

Terms used below:

- **Room**: the opaque string passed to `host()` and `join()` (a five-character code in practice).
- **End**: one side of a channel (the screen end or the phone end).
- **Handler**: a function passed to `Channel.onMessage` or `Channel.onClose`.

## 1. Channel behaviour shared by all transports

**User story:** As the screen-side and phone-side code, I want every transport's channel to behave the same way, so that the protocol layer does not care which transport is underneath.

Acceptance criteria:

1. WHEN a message arrives at an end that has one or more message handlers, THE channel SHALL call every message handler with the message, in registration order.
2. WHEN a message arrives at an end that has no message handler yet, THE channel SHALL keep it and, WHEN the first message handler is registered, SHALL deliver the kept messages in arrival order before any later message.
3. THE channel SHALL deliver reliable messages to the other end in the order they were sent.
4. WHEN `close()` is called on an end, THE channel SHALL call every close handler of that end exactly once and SHALL notify the other end so that its close handlers are called exactly once.
5. WHEN `close()` is called more than once, THE channel SHALL ignore every call after the first.
6. WHEN a close handler is registered on an end that has already closed, THE channel SHALL call that handler once, asynchronously.
7. WHILE an end is closed, THE channel SHALL drop `send()` calls from that end without throwing and SHALL NOT deliver any message to that end.
8. WHEN `close()` is called after some messages were sent, THE channel SHALL deliver those messages to the other end before that end's close handlers run.
9. IF a handler throws, THEN THE channel SHALL write one `[planchette]` warning line to the console and SHALL keep delivering to the remaining handlers and later messages.
10. WHEN `send()` is called, THE channel SHALL accept the optional `{ reliable }` flag, and `reliable` SHALL default to `true`.

## 2. Loopback transport

**User story:** As a test author and as the virtual phone, I want an in-memory transport, so that the whole pipeline runs without a network or a second tab.

Acceptance criteria:

1. WHEN `loopbackPair()` is called, THE function SHALL return two linked channels, and a message sent on one SHALL be delivered to the other and never to the sender.
2. WHEN `send()` is called on a loopback channel, THE channel SHALL deliver on a microtask and SHALL NOT call any handler before `send()` returns.
3. THE loopback channels SHALL deliver every message, regardless of the `reliable` flag, in send order.
4. WHEN `loopbackTransport().host(room)` is called, THE transport SHALL return a promise that resolves with a channel once `join(room)` is called on the same transport instance.
5. WHEN `join(room)` is called and a host is waiting on that room, THE transport SHALL resolve both promises with the two ends of one linked pair.
6. IF `join(room)` is called and no host is waiting on that room, THEN THE transport SHALL reject with a `TransportError` coded `peer-unavailable`.
7. IF `host(room)` is called while another host is waiting on the same room, THEN THE transport SHALL reject with a `TransportError` coded `unavailable-id`.
8. WHEN a pairing has completed, THE transport SHALL free the room so that `host(room)` can be called again.
9. THE transport SHALL keep rooms separate: a host on one room SHALL NOT be paired with a join on another.
10. WHEN `close()` is called on the transport object, THE transport SHALL reject every waiting `host()` with a `TransportError` coded `closed`.

## 3. Broadcast transport

**User story:** As a developer without a phone at hand, I want to open the page in two tabs and have one act as the phone, so that I can develop the kit and apps locally.

Acceptance criteria:

1. WHEN `host(room)` is called, THE transport SHALL open `BroadcastChannel('planchette-<room>')` and wait for a joiner.
2. WHEN `join(room)` is called, THE transport SHALL open the same named channel and announce itself repeatedly, every 250 ms, until a host answers.
3. WHEN a host answers a join, THE transport SHALL resolve both promises with channels that exchange data only with each other.
4. IF no host answers within `joinTimeoutMs` (default 8000), THEN THE transport SHALL close its `BroadcastChannel` and reject with a `TransportError` coded `peer-unavailable`.
5. WHILE a host is paired, THE transport SHALL ignore joins from any other tab and messages from any other tab.
6. THE broadcast channels SHALL deliver messages in send order.
7. WHEN `close()` is called on one end, THE transport SHALL tell the other end, close its own `BroadcastChannel`, and both ends SHALL follow criterion 1.4.
8. IF the environment has no `BroadcastChannel`, THEN `host()` and `join()` SHALL reject with a `TransportError` coded `unsupported`.
9. THE broadcast channels SHALL ignore the `reliable` flag.
10. WHEN `close()` is called on the transport object, THE transport SHALL reject every waiting `host()` and `join()` with a `TransportError` coded `closed` and close their `BroadcastChannel`s.

## 4. Peer transport

**User story:** As a presenter or player, I want my phone to connect straight to the screen through WebRTC, with only the free public broker involved in setup, so that motion data never goes through a server of ours.

Acceptance criteria:

1. WHEN `host(room)` is called, THE transport SHALL register a PeerJS peer with the id `planchette-v1-<room>` on the broker.
2. WHEN a phone has opened its reliable connection to the host, THE host's promise SHALL resolve with a channel.
3. IF the broker reports the id is taken, THEN `host()` SHALL reject with a `TransportError` coded `unavailable-id`.
4. IF the broker cannot be reached before pairing, THEN `host()` and `join()` SHALL reject with a `TransportError` coded `broker-unreachable`.
5. WHEN `join(room)` is called, THE transport SHALL create an anonymous peer and open two data connections to `planchette-v1-<room>`: a `reliable` one (ordered) and a `motion` one (unordered), both with raw string serialization.
6. WHEN the reliable connection is open, THE join promise SHALL resolve with a channel.
7. IF the broker reports that the host peer does not exist, THEN `join()` SHALL reject with a `TransportError` coded `peer-unavailable`.
8. IF the reliable connection is not open within `joinTimeoutMs` (default 15000), THEN `join()` SHALL destroy its peer and reject with a `TransportError` coded `timeout`.
9. WHEN `send(data, { reliable: false })` is called and the motion connection is open, THE channel SHALL send on the motion connection. In every other case THE channel SHALL send on the reliable connection.
10. WHEN data arrives on either connection, THE channel SHALL deliver it to the handlers if it is a string and SHALL ignore it otherwise.
11. WHEN the reliable connection closes or the peer closes, THE channel SHALL close as in criterion 1.4.
12. WHEN only the motion connection closes, THE channel SHALL stay open and SHALL send everything on the reliable connection.
13. WHEN a channel closes for any reason, THE transport SHALL destroy its peer so that the broker id is released.
14. WHILE the host is paired with one phone, THE transport SHALL close connections that come from any other peer.
15. THE transport SHALL load the `peerjs` module only when `host()` or `join()` is first called, so that importing the kit does not need WebRTC.
16. WHERE a `createPeer` option is given, THE transport SHALL use it instead of the real PeerJS (for tests), and WHERE `peerOptions` is given it SHALL pass them to PeerJS (to use another broker).
17. IF PeerJS cannot be loaded or constructed, THEN `host()` and `join()` SHALL reject with a `TransportError` coded `unsupported` or `failed`.
18. WHEN `close()` is called on the transport object, THE transport SHALL reject every waiting `host()` and `join()` with a `TransportError` coded `closed` and destroy their peers.

## 5. Errors

**User story:** As the screen-side code, I want typed errors, so that I can choose between picking a new room code, showing "no table by that name" and telling the user to retry.

Acceptance criteria:

1. THE transports SHALL reject every failed `host()` and `join()` with an instance of `TransportError`, which has a `code` of `unavailable-id`, `peer-unavailable`, `broker-unreachable`, `timeout`, `unsupported`, `closed` or `failed`, and a one-sentence English `message`.
2. THE function `peerErrorCode(type)` SHALL map every PeerJS error type to exactly one code: `unavailable-id` to `unavailable-id`, `peer-unavailable` to `peer-unavailable`, `network`, `server-error`, `socket-error`, `socket-closed`, `disconnected` and `ssl-unavailable` to `broker-unreachable`, `browser-incompatible` to `unsupported`, and everything else (including unknown strings) to `failed`.
3. WHEN an error has an underlying cause, THE `TransportError` SHALL keep it in the standard `cause` property.
4. THE `host()` and `join()` functions SHALL return a promise in every case and SHALL NOT throw synchronously.

## 6. Module rules

**User story:** As a maintainer, I want the transports to follow the repository rules, so that other issues can build on them.

Acceptance criteria:

1. THE transport modules SHALL import only from `kit/src/types.ts` and from each other (plus `peerjs` as a type import and a lazy dynamic import).
2. THE transport modules SHALL contain no `any` and no `@ts-ignore`.
3. THE transport modules SHALL write nothing to the console except one-line warnings prefixed `[planchette]`.
4. THE tests for these modules SHALL run in Node without network access and without a DOM, and SHALL use fake timers for any timer.
5. THE folder `kit/src/transport/` SHALL export `peerTransport`, `broadcastTransport`, `loopbackTransport`, `loopbackPair`, `TransportError` and `peerErrorCode` from `index.ts`. Wiring them into `kit/src/index.ts` belongs to the screen-side issue.
