// In-memory transport for tests and the virtual phone. Delivery happens on a
// microtask, so a handler never runs inside the send() that caused it, and
// ordering follows the microtask queue (first in, first out).

import type { Channel, Transport } from '../types';
import { createChannelCore, type ChannelCore } from './channel-core';
import { transportError } from './errors';

/** Two linked channels. A message sent on one is delivered to the other. */
export function loopbackPair(): [Channel, Channel] {
  const make = (other: () => ChannelCore): ChannelCore =>
    createChannelCore({
      send: (data) => queueMicrotask(() => other().receive(data)),
      close: () => queueMicrotask(() => other().closed()),
    });
  const a: ChannelCore = make(() => b);
  const b: ChannelCore = make(() => a);
  return [a.channel, b.channel];
}

export interface LoopbackTransport extends Transport {
  /** Reject every host() still waiting. Later calls reject too. */
  close(): void;
}

interface Waiting {
  resolve: (channel: Channel) => void;
  reject: (error: Error) => void;
}

/**
 * host(room) waits until join(room) is called on the same transport object,
 * then both get one end of a linked pair. Mirrors the real broker: hosting a
 * room that is already waiting is `unavailable-id`, and joining a room nobody
 * hosts is `peer-unavailable`.
 */
export function loopbackTransport(): LoopbackTransport {
  const waiting = new Map<string, Waiting>();
  let closed = false;

  return {
    host(room) {
      if (closed) return Promise.reject(transportError('closed'));
      if (waiting.has(room)) return Promise.reject(transportError('unavailable-id'));
      return new Promise<Channel>((resolve, reject) => {
        waiting.set(room, { resolve, reject });
      });
    },
    join(room) {
      if (closed) return Promise.reject(transportError('closed'));
      const host = waiting.get(room);
      if (!host) return Promise.reject(transportError('peer-unavailable'));
      waiting.delete(room);
      const [screenEnd, phoneEnd] = loopbackPair();
      host.resolve(screenEnd);
      return Promise.resolve(phoneEnd);
    },
    close() {
      closed = true;
      for (const host of waiting.values()) host.reject(transportError('closed'));
      waiting.clear();
    },
  };
}
