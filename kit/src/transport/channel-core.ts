// The one place that decides how a Channel behaves. Each transport supplies a
// small wire that moves strings; this core adds handler lists, buffering,
// ordering and close-once rules, so all transports act the same way.

import type { Channel } from '../types';

export interface ChannelWire {
  /** Move one string to the other end. May throw if the link is gone. */
  send(data: string, reliable: boolean): void;
  /**
   * Tear the link down. Called exactly once, when the channel closes for any
   * reason (local close(), remote close, or a failed send). It must not call
   * back into the core.
   */
  close(): void;
}

export interface ChannelCore {
  readonly channel: Channel;
  /** The wire calls this when a string arrives from the other end. */
  receive(data: string): void;
  /** The wire calls this when the other end or the link has gone. */
  closed(): void;
}

type Item = { kind: 'msg'; data: string } | { kind: 'close' };

function warn(what: string, err: unknown): void {
  const first = String(err).split('\n')[0] ?? '';
  console.warn(`[planchette] ${what} handler threw: ${first}`);
}

export function createChannelCore(wire: ChannelWire): ChannelCore {
  const messageHandlers: Array<(data: string) => void> = [];
  const closeHandlers: Array<() => void> = [];
  // Messages, and at most one close marker behind them, in arrival order.
  const queue: Item[] = [];
  let open = true;
  let closeFired = false;
  let pumping = false;

  function fireClose(): void {
    if (closeFired) return;
    closeFired = true;
    for (const handler of [...closeHandlers]) {
      try {
        handler();
      } catch (err) {
        warn('close', err);
      }
    }
  }

  /** Stop delivery for good and tell the wire. Runs once. */
  function shutdown(): void {
    open = false;
    queue.length = 0;
    try {
      wire.close();
    } catch (err) {
      warn('wire close', err);
    }
  }

  function pump(): void {
    if (pumping) return;
    pumping = true;
    try {
      while (open && queue.length > 0) {
        const item = queue[0]!;
        if (item.kind === 'close') {
          shutdown();
          fireClose();
          break;
        }
        if (messageHandlers.length === 0) {
          // Nobody to read the messages. Keep them for a handler that may come,
          // unless the channel is already closing: then they can never be read.
          if (queue.some((i) => i.kind === 'close')) {
            shutdown();
            fireClose();
          }
          break;
        }
        queue.shift();
        for (const handler of [...messageHandlers]) {
          try {
            handler(item.data);
          } catch (err) {
            warn('message', err);
          }
          if (!open) break; // a handler closed the channel
        }
      }
    } finally {
      pumping = false;
    }
  }

  const core: ChannelCore = {
    receive(data) {
      if (!open) return;
      queue.push({ kind: 'msg', data });
      pump();
    },
    closed() {
      if (!open) return;
      if (queue.some((i) => i.kind === 'close')) return;
      queue.push({ kind: 'close' });
      pump();
    },
    channel: {
      send(data, opts) {
        if (!open) return;
        try {
          wire.send(data, opts?.reliable !== false);
        } catch (err) {
          warn('send', err);
          core.closed();
        }
      },
      onMessage(handler) {
        messageHandlers.push(handler);
        if (queue.length > 0) queueMicrotask(pump);
      },
      onClose(handler) {
        if (!closeFired) {
          closeHandlers.push(handler);
          return;
        }
        queueMicrotask(() => {
          try {
            handler();
          } catch (err) {
            warn('close', err);
          }
        });
      },
      close() {
        if (!open) return;
        shutdown();
        queueMicrotask(fireClose);
      },
    },
  };
  return core;
}
