// Real phones: PeerJS with its free public broker. The broker only introduces
// the two browsers; after that, motion flows over a direct WebRTC data channel.
//
// The phone opens two data connections to the screen:
//   'reliable'  ordered, carries everything except unreliable sends
//   'motion'    unordered, carries sends made with { reliable: false }
// The reliable connection defines the channel's life. If the motion connection
// is missing or closes, unreliable sends fall back to the reliable one.

import type { PeerJSOption } from 'peerjs';
import type { Channel, Transport } from '../types';
import { createChannelCore, type ChannelCore } from './channel-core';
import { peerErrorCode, transportError, type TransportError } from './errors';

/** Same format as `peerId` in room.ts; swap for an import once that file is on main. */
export const PEER_ID_PREFIX = 'planchette-v1-';
export function hostPeerId(room: string): string {
  return `${PEER_ID_PREFIX}${room}`;
}

/** The part of a PeerJS DataConnection we use. */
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

export interface PeerErrorLike {
  type?: string;
  message?: string;
}

/** The part of a PeerJS Peer we use. */
export interface PeerLike {
  on(event: 'open', handler: (id: string) => void): void;
  on(event: 'connection', handler: (conn: PeerConnectionLike) => void): void;
  on(event: 'close' | 'disconnected', handler: () => void): void;
  on(event: 'error', handler: (error: PeerErrorLike) => void): void;
  connect(
    id: string,
    options: { label: string; reliable: boolean; serialization: 'raw' },
  ): PeerConnectionLike | undefined;
  destroy(): void;
}

export interface PeerTransportOptions {
  /** Default: the real PeerJS, loaded on first use. `id` is undefined for the phone (the broker assigns one). */
  createPeer?: (id: string | undefined) => Promise<PeerLike>;
  /** Passed to PeerJS, e.g. to use another broker. */
  peerOptions?: PeerJSOption;
  /** How long join() waits for the screen. Default 15000. */
  joinTimeoutMs?: number;
}

export interface PeerTransport extends Transport {
  /** Reject every host() and join() still waiting and release their peers. */
  close(): void;
}

const RELIABLE = 'reliable';
const MOTION = 'motion';

/** Loads PeerJS only when first needed, so importing the kit needs no WebRTC. */
function realCreatePeer(peerOptions: PeerJSOption | undefined) {
  return async (id: string | undefined): Promise<PeerLike> => {
    try {
      const { Peer } = await import('peerjs');
      const peer = id === undefined ? new Peer(peerOptions ?? {}) : new Peer(id, peerOptions ?? {});
      // PeerJS's generic `on` does not match our overloads structurally; this is the one cast.
      return peer as unknown as PeerLike;
    } catch (cause) {
      throw transportError('failed', cause);
    }
  };
}

interface Link {
  core: ChannelCore;
  /** Use this open connection for unreliable sends. */
  attachMotion(conn: PeerConnectionLike): void;
}

/** Build the channel once the reliable connection is open. */
function createLink(peer: PeerLike, reliable: PeerConnectionLike): Link {
  let motion: PeerConnectionLike | undefined;
  const core = createChannelCore({
    send(data, isReliable) {
      const conn = !isReliable && motion?.open ? motion : reliable;
      conn.send(data);
    },
    close() {
      peer.destroy(); // releases the broker id and closes both connections
    },
  });
  const onData = (data: unknown) => {
    if (typeof data === 'string') core.receive(data);
  };
  reliable.on('data', onData);
  reliable.on('close', () => core.closed());
  peer.on('close', () => core.closed());
  return {
    core,
    attachMotion(conn) {
      motion = conn;
      conn.on('data', onData);
      conn.on('close', () => {
        if (motion === conn) motion = undefined;
      });
    },
  };
}

export function peerTransport(options: PeerTransportOptions = {}): PeerTransport {
  const createPeer = options.createPeer ?? realCreatePeer(options.peerOptions);
  const joinTimeoutMs = options.joinTimeoutMs ?? 15000;
  const cancels = new Set<(error: TransportError) => void>();
  let closed = false;

  return {
    async host(room) {
      if (closed) throw transportError('closed');
      const peer = await createPeer(hostPeerId(room));
      if (closed) {
        peer.destroy();
        throw transportError('closed');
      }
      return new Promise<Channel>((resolve, reject) => {
        let link: Link | undefined;
        let failed = false;
        let partner: string | undefined;
        const pendingMotion = new Map<string, PeerConnectionLike>();
        const cancel = (error: TransportError) => {
          if (link || failed) return;
          failed = true;
          cancels.delete(cancel);
          peer.destroy();
          reject(error);
        };
        cancels.add(cancel);

        peer.on('error', (err) => cancel(transportError(peerErrorCode(err.type ?? ''), err)));
        peer.on('disconnected', () => cancel(transportError('broker-unreachable')));
        peer.on('close', () => cancel(transportError('failed')));

        peer.on('connection', (conn) => {
          if (failed) return;
          if (partner !== undefined && conn.peer !== partner) {
            conn.close(); // one phone per screen
            return;
          }
          if (conn.label === MOTION) {
            conn.on('open', () => {
              if (!link) pendingMotion.set(conn.peer, conn);
              else if (conn.peer === partner) link.attachMotion(conn);
              else conn.close();
            });
            conn.on('close', () => {
              if (pendingMotion.get(conn.peer) === conn) pendingMotion.delete(conn.peer);
            });
          } else if (conn.label === RELIABLE) {
            conn.on('open', () => {
              if (failed || link) {
                conn.close(); // a second reliable connection, or too late
                return;
              }
              partner = conn.peer;
              link = createLink(peer, conn);
              const early = pendingMotion.get(partner);
              if (early?.open) link.attachMotion(early);
              for (const other of pendingMotion.values()) if (other !== early) other.close();
              pendingMotion.clear();
              cancels.delete(cancel);
              resolve(link.core.channel);
            });
          } else {
            conn.close();
          }
        });
      });
    },

    async join(room) {
      if (closed) throw transportError('closed');
      const peer = await createPeer(undefined);
      if (closed) {
        peer.destroy();
        throw transportError('closed');
      }
      return new Promise<Channel>((resolve, reject) => {
        let link: Link | undefined;
        let failed = false;
        const cancel = (error: TransportError) => {
          if (link || failed) return;
          failed = true;
          clearTimeout(timer);
          cancels.delete(cancel);
          peer.destroy();
          reject(error);
        };
        const timer = setTimeout(() => cancel(transportError('timeout')), joinTimeoutMs);
        cancels.add(cancel);

        peer.on('error', (err) => cancel(transportError(peerErrorCode(err.type ?? ''), err)));
        peer.on('disconnected', () => cancel(transportError('broker-unreachable')));
        peer.on('close', () => cancel(transportError('failed')));

        peer.on('open', () => {
          const hostId = hostPeerId(room);
          const reliable = peer.connect(hostId, { label: RELIABLE, reliable: true, serialization: 'raw' });
          const motion = peer.connect(hostId, { label: MOTION, reliable: false, serialization: 'raw' });
          if (!reliable) {
            cancel(transportError('broker-unreachable')); // PeerJS refuses to connect once cut off from the broker
            return;
          }
          // Closed before it ever opened: the screen turned us away.
          reliable.on('close', () => cancel(transportError('failed')));
          reliable.on('open', () => {
            if (failed) return;
            clearTimeout(timer);
            cancels.delete(cancel);
            link = createLink(peer, reliable);
            resolve(link.core.channel);
            if (motion?.open) link.attachMotion(motion);
            else motion?.on('open', () => link?.attachMotion(motion));
          });
        });
      });
    },

    close() {
      closed = true;
      for (const cancel of [...cancels]) cancel(transportError('closed'));
    },
  };
}
