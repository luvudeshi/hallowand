// In-memory stand-ins for BroadcastChannel and PeerJS, so tests never need a
// browser or a network. Used by the transport tests only; nothing in the kit
// imports this file, and it is not exported from index.ts.

import type { BroadcastChannelLike } from './broadcast';

/**
 * A fake BroadcastChannel bus. Like the real thing, a message goes to every
 * other open channel with the same name (never to the sender), arrives
 * asynchronously (here on a microtask) and is structured-cloned on the way.
 */
export function createFakeBroadcastBus() {
  const byName = new Map<string, Set<FakeBroadcastChannel>>();
  const posted: Array<{ name: string; data: unknown }> = [];

  class FakeBroadcastChannel implements BroadcastChannelLike {
    onmessage: ((event: { data: unknown }) => void) | null = null;
    isClosed = false;
    constructor(readonly name: string) {
      let set = byName.get(name);
      if (!set) byName.set(name, (set = new Set()));
      set.add(this);
    }
    postMessage(message: unknown): void {
      if (this.isClosed) throw new Error('InvalidStateError: channel is closed');
      const data = structuredClone(message);
      posted.push({ name: this.name, data });
      for (const other of byName.get(this.name) ?? []) {
        if (other === this) continue;
        queueMicrotask(() => {
          if (!other.isClosed) other.onmessage?.({ data });
        });
      }
    }
    close(): void {
      this.isClosed = true;
      byName.get(this.name)?.delete(this);
    }
  }

  return {
    /** Pass as `open` to broadcastTransport(). */
    open: (name: string): FakeBroadcastChannel => new FakeBroadcastChannel(name),
    /** Every message posted so far, for assertions. */
    posted,
    /** Number of channels currently open on a name. */
    openCount: (name: string): number => byName.get(name)?.size ?? 0,
  };
}

export type FakeBroadcastBus = ReturnType<typeof createFakeBroadcastBus>;
