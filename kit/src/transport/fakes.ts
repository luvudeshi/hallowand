// In-memory stand-ins for BroadcastChannel and PeerJS, so tests never need a
// browser or a network. Used by the transport tests only; nothing in the kit
// imports this file, and it is not exported from index.ts.

import type { BroadcastChannelLike } from './broadcast';
import type { PeerConnectionLike, PeerErrorLike, PeerLike } from './peer';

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

/**
 * Run later, after a few microtask hops. Real PeerJS answers over the network, so
 * the transport always has time to attach its listeners; the fake must leave it the same time.
 */
function later(fn: () => void, hops = 4): void {
  if (hops <= 0) fn();
  else queueMicrotask(() => later(fn, hops - 1));
}

type AnyHandler = (...args: never[]) => void;

/** Minimal event emitter shared by the fake peer and fake connection. */
class Emitter {
  private readonly handlers = new Map<string, AnyHandler[]>();
  on(event: string, handler: AnyHandler): void {
    const list = this.handlers.get(event) ?? [];
    list.push(handler);
    this.handlers.set(event, list);
  }
  protected emit(event: string, ...args: unknown[]): void {
    for (const handler of [...(this.handlers.get(event) ?? [])]) (handler as (...a: unknown[]) => void)(...args);
  }
}

/** One end of a fake PeerJS data connection. */
export class FakeConnection extends Emitter implements PeerConnectionLike {
  open = false;
  /** Closed before it opened, like a PeerJS connection the host turns away. */
  dead = false;
  /** Everything this end has sent, whether or not it arrived. */
  readonly sent: string[] = [];
  remote: FakeConnection | undefined;
  constructor(
    readonly peer: string,
    readonly label: string,
    readonly reliable: boolean,
  ) {
    super();
  }
  send(data: string): void {
    // Like PeerJS, sending on a connection that is not open does not throw.
    if (!this.open) return;
    this.sent.push(data);
    const remote = this.remote;
    queueMicrotask(() => {
      if (remote?.open) remote.emit('data', data);
    });
  }
  close(): void {
    if (!this.open) {
      this.dead = true;
      return;
    }
    this.open = false;
    this.emit('close');
    const remote = this.remote;
    queueMicrotask(() => remote?.markClosed());
  }
  /** @internal */
  markOpen(): void {
    if (this.dead) return;
    this.open = true;
    this.emit('open');
  }
  /** @internal */
  markClosed(): void {
    if (!this.open) return;
    this.open = false;
    this.emit('close');
  }
}

/** A fake PeerJS peer registered with a fake broker. */
export class FakePeer extends Emitter implements PeerLike {
  id: string | undefined;
  destroyed = false;
  /** Connections this peer has (both those it opened and those it accepted). */
  readonly conns: FakeConnection[] = [];
  constructor(
    requestedId: string | undefined,
    private readonly broker: FakeBroker,
  ) {
    super();
    this.id = requestedId;
    later(() => this.register());
  }
  private register(): void {
    if (this.destroyed) return;
    if (this.broker.down) {
      this.fail({ type: 'network', message: 'Lost connection to server.' });
      return;
    }
    if (this.id !== undefined && this.broker.peers.has(this.id)) {
      this.fail({ type: 'unavailable-id', message: `ID "${this.id}" is taken` });
      return;
    }
    this.id ??= `anon-${++this.broker.anonymous}`;
    this.broker.peers.set(this.id, this);
    this.emit('open', this.id);
  }
  /** PeerJS destroys a peer on a fatal error. */
  fail(error: PeerErrorLike): void {
    this.emit('error', error);
    this.destroy();
  }
  connect(id: string, options: { label: string; reliable: boolean; serialization: 'raw' }): FakeConnection | undefined {
    if (this.destroyed) return undefined;
    const local = new FakeConnection(id, options.label, options.reliable);
    this.conns.push(local);
    this.broker.opened.push({ from: this.id ?? '', to: id, ...options });
    later(() => {
      const target = this.broker.peers.get(id);
      if (!target || target.destroyed) {
        this.emit('error', { type: 'peer-unavailable', message: `Could not connect to peer ${id}` });
        return;
      }
      if (this.broker.neverOpen.has(options.label)) return;
      const remote = new FakeConnection(this.id ?? '', options.label, options.reliable);
      local.remote = remote;
      remote.remote = local;
      target.conns.push(remote);
      target.emit('connection', remote);
      remote.markOpen();
      local.markOpen();
      // The other end turned us away before the channel opened: it closes right after opening.
      if (remote.dead) queueMicrotask(() => local.close());
    });
    return local;
  }
  /** Simulate the broker socket dropping while connections stay up. */
  loseBroker(): void {
    this.emit('disconnected');
  }
  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.id !== undefined && this.broker.peers.get(this.id) === this) this.broker.peers.delete(this.id);
    for (const conn of this.conns) conn.close();
    this.emit('close');
  }
}

/** A fake PeerJS broker: peers register under ids and can open connections to each other. */
export class FakeBroker {
  readonly peers = new Map<string, FakePeer>();
  /** Every peer ever created, in order. */
  readonly created: FakePeer[] = [];
  /** Every connect() call, in order. */
  readonly opened: Array<{ from: string; to: string; label: string; reliable: boolean; serialization: string }> = [];
  /** Set to true to make every registration fail as if the broker were unreachable. */
  down = false;
  /** Connections with these labels never open (a network that blocks the unordered channel). */
  readonly neverOpen = new Set<string>();
  anonymous = 0;
  /** Pass as `createPeer` to peerTransport(). */
  readonly createPeer = (id: string | undefined): Promise<PeerLike> => {
    const peer = new FakePeer(id, this);
    this.created.push(peer);
    return Promise.resolve(peer);
  };
}
