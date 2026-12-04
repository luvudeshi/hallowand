# Design: kit transports

Implements `requirements.md` in this folder against the contract in `kit/src/types.ts` (`Transport`, `Channel`). That file is not changed.

## Files

```
kit/src/transport/
  errors.ts         TransportError, TransportErrorCode, peerErrorCode()      (pure)
  channel-core.ts   createChannelCore(): handlers, buffering, close-once     (pure)
  loopback.ts       loopbackPair(), loopbackTransport()                      (pure)
  broadcast.ts      broadcastTransport()                                     (BroadcastChannel, injectable)
  peer.ts           peerTransport()                                          (PeerJS, injectable, lazy import)
  fakes.ts          in-memory stand-ins for BroadcastChannel and PeerJS      (tests only, not exported from index.ts)
  index.ts          exports
tests/unit/transport.test.ts
tests/property/transport.property.test.ts
```

`fakes.ts` sits in the transport folder because the issue only owns two test files, and both need the same fakes. Nothing in production imports it, so a bundler drops it.

## Architecture

One piece of logic decides how a channel behaves: `createChannelCore`. Each transport supplies a small **wire** that moves strings; the core adds handler lists, buffering, ordering and close-once rules. That gives all three transports identical behaviour (requirement 1) and lets property tests on loopback speak for the shared rules.

```
            Channel (public)
                 │
         createChannelCore  ◄── receive(data) / closed()   called by the wire
                 │
               Wire  ── send(data, reliable) / close()     implemented per transport
      ┌──────────┼───────────────┐
  loopback   broadcast        peer
 (microtask) (BroadcastChannel) (2 PeerJS data connections)
```

## Interfaces

```ts
// errors.ts
export type TransportErrorCode =
  | 'unavailable-id'      // host: the room id is taken. Caller picks a new room code.
  | 'peer-unavailable'    // join: nobody hosts that room. UI: "No table by that name."
  | 'broker-unreachable'  // setup server cannot be reached
  | 'timeout'             // join: no answer in time
  | 'unsupported'         // browser lacks BroadcastChannel / WebRTC
  | 'closed'              // transport object closed while waiting
  | 'failed';             // anything else

export class TransportError extends Error {
  readonly code: TransportErrorCode;
  constructor(code: TransportErrorCode, message: string, options?: { cause?: unknown });
}

/** Maps a PeerJS error type string to a code. Total: unknown strings give 'failed'. */
export function peerErrorCode(type: string): TransportErrorCode;
export function transportError(code: TransportErrorCode, cause?: unknown): TransportError; // standard message per code

// channel-core.ts
export interface ChannelWire {
  /** Move one string to the other end. May throw if the link is gone. */
  send(data: string, reliable: boolean): void;
  /** Tear the link down. Called exactly once, for any reason the channel closes. */
  close(): void;
}
export interface ChannelCore {
  readonly channel: Channel;
  /** The wire calls this when a string arrives. */
  receive(data: string): void;
  /** The wire calls this when the other end or the link has gone. */
  closed(): void;
}
export function createChannelCore(wire: ChannelWire): ChannelCore;

// loopback.ts
export function loopbackPair(): [Channel, Channel];
export interface LoopbackTransport extends Transport { close(): void }
export function loopbackTransport(): LoopbackTransport;

// broadcast.ts
export interface BroadcastChannelLike {
  postMessage(message: unknown): void;
  close(): void;
  onmessage: ((event: { data: unknown }) => void) | null;
}
export interface BroadcastTransportOptions {
  /** Default: `new BroadcastChannel(name)` if it exists. */
  open?: (name: string) => BroadcastChannelLike;
  joinTimeoutMs?: number;   // default 8000
  retryMs?: number;         // default 250
}
export interface BroadcastTransport extends Transport {
  /** Reject every host() and join() still waiting, and close their BroadcastChannels. */
  close(): void;
}
export function broadcastTransport(options?: BroadcastTransportOptions): BroadcastTransport;

// peer.ts
export interface PeerConnectionLike {
  readonly peer: string;
  readonly label: string;
  readonly open: boolean;
  send(data: string): void;
  close(): void;
  on(event: 'open' | 'close', handler: () => void): void;
  on(event: 'data', handler: (data: unknown) => void): void;
  on(event: 'error', handler: (error: unknown) => void): void;
}
export interface PeerErrorLike { type?: string; message?: string }
export interface PeerLike {
  on(event: 'open', handler: (id: string) => void): void;
  on(event: 'connection', handler: (conn: PeerConnectionLike) => void): void;
  on(event: 'close' | 'disconnected', handler: () => void): void;
  on(event: 'error', handler: (error: PeerErrorLike) => void): void;
  connect(id: string, options: { label: string; reliable: boolean; serialization: 'raw' }): PeerConnectionLike | undefined;
  destroy(): void;
}
export interface PeerTransportOptions {
  /** Default: lazy `import('peerjs')`. `id` is undefined for the phone (broker assigns one). */
  createPeer?: (id: string | undefined) => Promise<PeerLike>;
  /** Passed to PeerJS to use another broker. */
  peerOptions?: PeerJSOption;
  joinTimeoutMs?: number;   // default 15000
}
export interface PeerTransport extends Transport {
  /** Reject every host() and join() still waiting and release their peers. */
  close(): void;
}
export function peerTransport(options?: PeerTransportOptions): PeerTransport;
export const PEER_ID_PREFIX = 'planchette-v1-';
export function hostPeerId(room: string): string;
```

`PEER_ID_PREFIX` and `hostPeerId` mirror `peerId` in `room.ts`. When `room.ts` is merged, a follow-up replaces them with an import.

## Decisions

**`host()` resolves when a phone is connected, not when the broker accepts the id.** The contract has one promise per call. The screen shows its QR immediately from the code it already knows; a later `unavailable-id` rejection tells it to pick a new code. Waiting is open-ended; the screen side cancels by calling `close()` on the transport object (additive, not part of the contract's `Transport`).

**Handlers are additive, not replacing.** Several parts of the screen side may listen to one channel. Buffered messages go to the handlers present when the first one registers; a handler registered later sees only later messages.

**Ordered close.** The core keeps one queue per end holding messages and at most one close marker. A message waits in the queue while there is no handler. A remote close enqueues the marker behind the messages already received, so they are delivered first. If no message handler exists when the marker arrives, the buffered messages can never be read, so they are discarded and the close handlers fire at once (otherwise a listener that only watches for close would wait forever). A local `close()` drops the queue at once and notifies local close handlers on a microtask. The wire's `close()` runs exactly once, whichever end or failure closed the channel, so each transport releases its resources in one place.

**Loopback delivers on a microtask** through `queueMicrotask`. Microtasks run in FIFO order, which gives the ordering guarantee for free, and close travels the same queue as messages so it cannot overtake them.

**Broadcast pairing.** `BroadcastChannel` has no peers, only listeners. Each end draws a random id and wraps traffic in envelopes:

```ts
type Envelope =
  | { t: 'join'; from: string }
  | { t: 'accept'; from: string; to: string }
  | { t: 'data'; from: string; to: string; d: string }
  | { t: 'bye'; from: string; to: string };
```

The joiner posts `join` every `retryMs` until it sees an `accept` addressed to it, so start-up order does not matter. The host pairs with the first `join` and ignores later ones. After pairing, both ends drop any envelope whose `from`/`to` does not match. A tab that is closed without calling `close()` sends no `bye`; the protocol-level ping on the screen side catches that case. This transport is for local development only.

**Peer uses two PeerJS data connections** from the phone to the host, both with `serialization: 'raw'` (our messages are already JSON strings, so PeerJS adds no second encoding):

| label | `reliable` option | carries |
|---|---|---|
| `reliable` | `true` (ordered) | everything except unreliable sends |
| `motion` | `false` (unordered) | `send(data, { reliable: false })` |

PeerJS maps `reliable: false` to an unordered data channel. The reliable connection defines the channel's life. The motion connection is a bonus: if it is missing or closed, unreliable sends fall back to the reliable connection, so a restrictive network degrades latency, not function. Data from both connections feeds the same `receive`. The protocol layer already discards frames whose `seq` is not newer.

**One phone per host.** The host pins the peer id of the first phone whose `reliable` connection opens. Connections from other peer ids are closed. A `motion` connection that opens before the `reliable` one waits, keyed by peer id, and is attached or closed once the phone is pinned.

**Peer lifetime.** Each `host()`/`join()` creates a new `Peer`. When the channel closes (either end, or the broker/peer closing), the peer is destroyed so the broker id is released. A reconnect is a new `host(room)` call by the screen side. It may see `unavailable-id` for a moment if the broker has not yet released the old id; the caller retries.

**Lazy import.** `peerjs` touches WebRTC globals when loaded. The default `createPeer` does `await import('peerjs')`, so importing the kit in Node (tests) or in a browser without WebRTC does not fail. Unit tests inject fakes.

**No `any`.** The PeerJS types are not used in signatures. `PeerLike` is the minimal shape we use. The default factory casts the real `Peer` to `PeerLike` once, in one place, because PeerJS's generic `on` does not match overloads structurally.

## Correctness properties

Each property is a fast-check test with at least 200 runs, in `tests/property/transport.property.test.ts`, with a comment naming the property and the requirement.

**Property 1: Intact and in order.** For any sequence of strings (including empty, unicode and very long ones) sent from one end of a loopback pair, the other end receives exactly that sequence. *Validates: 1.3, 2.1, 2.3.*

**Property 2: Directions are independent.** For any interleaving of sends from both ends, each end receives exactly the messages sent by the other end, in order, and none of its own. *Validates: 2.1, 2.3.*

**Property 3: Close fires once and ends delivery.** For any sequence of operations (send from either end, close from either end, register a handler), every close handler on each end is called exactly once, and no message is delivered to an end after its close handlers ran. *Validates: 1.4, 1.5, 1.6, 1.7.*

**Property 4: Graceful close.** For any sequence of sends followed by `close()` on the sender, the receiver gets all sent messages before its close handlers run. *Validates: 1.8.*

**Property 5: Late handlers lose nothing.** For any sequence of messages that arrive before a handler is registered, registering the handler delivers all of them in order, and the result equals registering first and sending after. *Validates: 1.2.*

**Property 6: A bad handler hurts nobody.** For any sequence of messages and any choice of which handlers throw, every non-throwing handler still receives every message in order. *Validates: 1.1, 1.9.*

**Property 7: Broadcast is intact and ordered.** With a fake in-memory broadcast bus, any sequence of strings sent from one end arrives intact and in order, and a third tab on the same room, posting arbitrary data and forged envelopes, changes nothing: no message is added, lost or reordered and the pair does not close. *Validates: 3.3, 3.5, 3.6.*

**Property 8: Peer routing.** With a fake PeerJS, for any sequence of sends with arbitrary `reliable` flags and a motion connection that is open or not: every `reliable !== false` message goes out on the reliable connection; every `reliable: false` message goes out on the motion connection exactly when it is open, and otherwise on the reliable connection; and the receiving end gets reliable-connection messages in order. *Validates: 4.9, 4.10, 4.12.*

**Property 9: Error mapping is total and stable.** For any string, `peerErrorCode` returns one of the seven codes; the listed PeerJS types map as in 5.2; any string not listed maps to `failed`. *Validates: 5.1, 5.2.*

**Property 10: Rooms do not leak.** For any two distinct room names on one loopback transport, a host on one room is not paired by a join on the other; a join on the same room pairs with it. *Validates: 2.4, 2.5, 2.6, 2.9.*

**Property 11: Host id format.** For any room string, `hostPeerId(room)` equals `planchette-v1-` followed by the room, and the fake PeerJS is asked to register exactly that id. *Validates: 4.1.*

## Testing approach

- Property tests (above) on loopback, fake broadcast bus and fake PeerJS. No timers except fake ones; no network; no DOM.
- Example tests in `tests/unit/transport.test.ts`: every acceptance criterion that is not a property, including errors (`unavailable-id`, `peer-unavailable`, `timeout` with fake timers, `broker-unreachable`, `unsupported`), third-party connection rejection, the motion-before-reliable race, peer destruction on close, and lazy loading (`createPeer` not called at construction).
- One example test uses the real `BroadcastChannel` that Node provides, to check the envelope protocol against the real API and not only against the fake.
- The real PeerJS is not exercised in tests (needs a network). It is checked by hand: two browser tabs through the public broker, and a phone.
