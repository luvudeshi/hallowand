// Two tabs of one browser talking over BroadcastChannel, for local development
// without a phone. A BroadcastChannel has listeners, not peers, so each end
// draws a random id and wraps its traffic in envelopes that name sender and
// receiver. Any tab that is not part of the pair is ignored.

import type { Channel, Transport } from '../types';
import { createChannelCore } from './channel-core';
import { transportError, type TransportError } from './errors';

export interface BroadcastChannelLike {
  postMessage(message: unknown): void;
  close(): void;
  onmessage: ((event: { data: unknown }) => void) | null;
}

export interface BroadcastTransportOptions {
  /** Default: `new BroadcastChannel(name)`, or `unsupported` if the browser has none. */
  open?: (name: string) => BroadcastChannelLike;
  /** How long join() announces itself before giving up. Default 8000. */
  joinTimeoutMs?: number;
  /** How often join() announces itself. Default 250. */
  retryMs?: number;
}

export interface BroadcastTransport extends Transport {
  /** Reject every host() and join() still waiting, and close their BroadcastChannels. */
  close(): void;
}

type Envelope =
  | { t: 'join'; from: string }
  | { t: 'accept'; from: string; to: string }
  | { t: 'data'; from: string; to: string; d: string }
  | { t: 'bye'; from: string; to: string };

const isString = (v: unknown): v is string => typeof v === 'string';

/** Narrow untrusted data from the bus. Anything that is not an envelope is ignored. */
function parseEnvelope(data: unknown): Envelope | null {
  if (typeof data !== 'object' || data === null) return null;
  const m = data as Record<string, unknown>;
  switch (m.t) {
    case 'join':
      return isString(m.from) ? { t: 'join', from: m.from } : null;
    case 'accept':
    case 'bye':
      return isString(m.from) && isString(m.to) ? { t: m.t, from: m.from, to: m.to } : null;
    case 'data':
      return isString(m.from) && isString(m.to) && isString(m.d)
        ? { t: 'data', from: m.from, to: m.to, d: m.d }
        : null;
    default:
      return null;
  }
}

let counter = 0;
function newId(): string {
  counter += 1;
  return `${Math.random().toString(36).slice(2, 10)}-${counter}`;
}

function defaultOpen(name: string): BroadcastChannelLike {
  if (typeof BroadcastChannel === 'undefined') throw transportError('unsupported');
  const real = new BroadcastChannel(name);
  let handler: BroadcastChannelLike['onmessage'] = null;
  real.onmessage = (event) => handler?.({ data: event.data });
  return {
    postMessage: (message) => real.postMessage(message),
    close: () => real.close(),
    get onmessage() {
      return handler;
    },
    set onmessage(next) {
      handler = next;
    },
  };
}

/** Build the channel for an end that has found its partner. */
function pair(bc: BroadcastChannelLike, me: string, partner: string): Channel {
  const core = createChannelCore({
    send: (data) => bc.postMessage({ t: 'data', from: me, to: partner, d: data } satisfies Envelope),
    close: () => {
      bc.onmessage = null;
      bc.postMessage({ t: 'bye', from: me, to: partner } satisfies Envelope);
      bc.close();
    },
  });
  bc.onmessage = (event) => {
    const m = parseEnvelope(event.data);
    if (!m || m.t === 'join' || m.from !== partner || m.to !== me) return;
    if (m.t === 'data') core.receive(m.d);
    else if (m.t === 'bye') core.closed();
  };
  return core.channel;
}

export function broadcastTransport(options: BroadcastTransportOptions = {}): BroadcastTransport {
  const open = options.open ?? defaultOpen;
  const joinTimeoutMs = options.joinTimeoutMs ?? 8000;
  const retryMs = options.retryMs ?? 250;
  const cancels = new Set<(error: TransportError) => void>();
  let closed = false;

  return {
    async host(room) {
      if (closed) throw transportError('closed');
      const bc = open(`planchette-${room}`);
      const me = newId();
      return new Promise<Channel>((resolve, reject) => {
        const cancel = (error: TransportError) => {
          cancels.delete(cancel);
          bc.onmessage = null;
          bc.close();
          reject(error);
        };
        cancels.add(cancel);
        bc.onmessage = (event) => {
          const m = parseEnvelope(event.data);
          if (!m || m.t !== 'join') return;
          cancels.delete(cancel);
          // Answer first, then switch to the paired handler, which ignores every other tab.
          bc.postMessage({ t: 'accept', from: me, to: m.from } satisfies Envelope);
          resolve(pair(bc, me, m.from));
        };
      });
    },

    async join(room) {
      if (closed) throw transportError('closed');
      const bc = open(`planchette-${room}`);
      const me = newId();
      return new Promise<Channel>((resolve, reject) => {
        const announce = () => bc.postMessage({ t: 'join', from: me } satisfies Envelope);
        const stop = () => {
          clearInterval(retry);
          clearTimeout(giveUp);
          cancels.delete(cancel);
        };
        const cancel = (error: TransportError) => {
          stop();
          bc.onmessage = null;
          bc.close();
          reject(error);
        };
        const retry = setInterval(announce, retryMs);
        const giveUp = setTimeout(() => cancel(transportError('peer-unavailable')), joinTimeoutMs);
        cancels.add(cancel);
        bc.onmessage = (event) => {
          const m = parseEnvelope(event.data);
          if (!m || m.t !== 'accept' || m.to !== me) return;
          stop();
          resolve(pair(bc, me, m.from));
        };
        announce();
      });
    },

    close() {
      closed = true;
      for (const cancel of [...cancels]) cancel(transportError('closed'));
    },
  };
}
