import { afterEach, describe, expect, it, vi } from 'vitest';
import { createChannelCore, type ChannelWire } from '../../kit/src/transport/channel-core';
import { TransportError, peerErrorCode, transportError } from '../../kit/src/transport/errors';
import { broadcastTransport } from '../../kit/src/transport/broadcast';
import { FakeBroker, createFakeBroadcastBus } from '../../kit/src/transport/fakes';
import { loopbackPair, loopbackTransport } from '../../kit/src/transport/loopback';
import { hostPeerId, peerTransport } from '../../kit/src/transport/peer';

const realPeer = vi.hoisted(() => ({ loads: 0, constructed: [] as unknown[][], destroyed: 0 }));
vi.mock('peerjs', () => {
  realPeer.loads++;
  return {
    Peer: class {
      constructor(...args: unknown[]) {
        realPeer.constructed.push(args);
      }
      on(): void {}
      connect(): undefined {
        return undefined;
      }
      destroy(): void {
        realPeer.destroyed++;
      }
    },
  };
});

/** Let every pending microtask run. */
async function flush(): Promise<void> {
  for (let i = 0; i < 10; i++) await Promise.resolve();
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('transport errors', () => {
  // Requirement 5.1, 5.3
  it('carries a code, a one-sentence message and the cause', () => {
    const cause = new Error('socket');
    const err = transportError('broker-unreachable', cause);
    expect(err).toBeInstanceOf(TransportError);
    expect(err).toBeInstanceOf(Error);
    expect(err.code).toBe('broker-unreachable');
    expect(err.message).toMatch(/^[A-Z].*\.$/);
    expect(err.cause).toBe(cause);
  });

  it('has no cause property when none is given', () => {
    expect(transportError('timeout').cause).toBeUndefined();
  });

  // Requirement 5.2
  it.each([
    ['unavailable-id', 'unavailable-id'],
    ['peer-unavailable', 'peer-unavailable'],
    ['network', 'broker-unreachable'],
    ['server-error', 'broker-unreachable'],
    ['socket-error', 'broker-unreachable'],
    ['socket-closed', 'broker-unreachable'],
    ['disconnected', 'broker-unreachable'],
    ['ssl-unavailable', 'broker-unreachable'],
    ['browser-incompatible', 'unsupported'],
    ['invalid-id', 'failed'],
    ['invalid-key', 'failed'],
    ['webrtc', 'failed'],
    ['something-new', 'failed'],
    ['', 'failed'],
  ])('maps PeerJS error %j to %s', (type, code) => {
    expect(peerErrorCode(type)).toBe(code);
  });
});

function stubWire() {
  const sent: Array<{ data: string; reliable: boolean }> = [];
  let closes = 0;
  const wire: ChannelWire = {
    send: (data, reliable) => void sent.push({ data, reliable }),
    close: () => void closes++,
  };
  return { wire, sent, closes: () => closes };
}

describe('channel core', () => {
  // Requirement 1.1
  it('delivers each message to every handler in registration order', async () => {
    const { wire } = stubWire();
    const core = createChannelCore(wire);
    const log: string[] = [];
    core.channel.onMessage((d) => log.push(`a:${d}`));
    core.channel.onMessage((d) => log.push(`b:${d}`));
    core.receive('1');
    core.receive('2');
    await flush();
    expect(log).toEqual(['a:1', 'b:1', 'a:2', 'b:2']);
  });

  // Requirement 1.2
  it('keeps messages until the first handler registers, then delivers them in order', async () => {
    const core = createChannelCore(stubWire().wire);
    core.receive('1');
    core.receive('2');
    const got: string[] = [];
    core.channel.onMessage((d) => got.push(d));
    core.receive('3'); // arrives after registering, must not overtake the kept ones
    await flush();
    expect(got).toEqual(['1', '2', '3']);
  });

  it('does not replay old messages to a second handler', async () => {
    const core = createChannelCore(stubWire().wire);
    core.receive('old');
    const first: string[] = [];
    const second: string[] = [];
    core.channel.onMessage((d) => first.push(d));
    await flush();
    core.channel.onMessage((d) => second.push(d));
    core.receive('new');
    await flush();
    expect(first).toEqual(['old', 'new']);
    expect(second).toEqual(['new']);
  });

  // Requirement 1.4, 1.5
  it('close() calls the wire once and each close handler once', async () => {
    const { wire, closes } = stubWire();
    const core = createChannelCore(wire);
    let fired = 0;
    core.channel.onClose(() => fired++);
    core.channel.close();
    core.channel.close();
    core.closed();
    await flush();
    expect(fired).toBe(1);
    expect(closes()).toBe(1);
  });

  it('a remote close calls close handlers once and tears the wire down', async () => {
    const { wire, closes } = stubWire();
    const core = createChannelCore(wire);
    let fired = 0;
    core.channel.onClose(() => fired++);
    core.closed();
    core.closed();
    core.channel.close();
    await flush();
    expect(fired).toBe(1);
    expect(closes()).toBe(1);
  });

  // Requirement 1.6
  it('calls a close handler registered after closing once, asynchronously', async () => {
    const core = createChannelCore(stubWire().wire);
    core.channel.close();
    await flush();
    let fired = 0;
    core.channel.onClose(() => fired++);
    expect(fired).toBe(0);
    await flush();
    expect(fired).toBe(1);
  });

  // Requirement 1.7
  it('drops sends and incoming messages after close', async () => {
    const { wire, sent } = stubWire();
    const core = createChannelCore(wire);
    const got: string[] = [];
    core.channel.onMessage((d) => got.push(d));
    core.channel.close();
    core.channel.send('x');
    core.receive('y');
    await flush();
    expect(sent).toEqual([]);
    expect(got).toEqual([]);
  });

  // Requirement 1.8
  it('delivers messages received before a remote close, then fires close', async () => {
    const core = createChannelCore(stubWire().wire);
    const log: string[] = [];
    core.channel.onMessage((d) => log.push(`m:${d}`));
    core.channel.onClose(() => log.push('close'));
    core.receive('1');
    core.receive('2');
    core.closed();
    await flush();
    expect(log).toEqual(['m:1', 'm:2', 'close']);
  });

  it('fires close even if nobody ever registered a message handler', async () => {
    const core = createChannelCore(stubWire().wire);
    let fired = 0;
    core.channel.onClose(() => fired++);
    core.receive('unread');
    core.closed();
    await flush();
    expect(fired).toBe(1);
  });

  // Requirement 1.9
  it('warns once per throwing handler and keeps delivering', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const core = createChannelCore(stubWire().wire);
    const got: string[] = [];
    core.channel.onMessage(() => {
      throw new Error('boom\nsecond line');
    });
    core.channel.onMessage((d) => got.push(d));
    core.receive('1');
    core.receive('2');
    await flush();
    expect(got).toEqual(['1', '2']);
    expect(warn).toHaveBeenCalledTimes(2);
    const line = String(warn.mock.calls[0]?.[0]);
    expect(line.startsWith('[planchette] ')).toBe(true);
    expect(line).not.toContain('\n');
  });

  // Requirement 1.10
  it('sends reliable by default and passes false through', () => {
    const { wire, sent } = stubWire();
    const core = createChannelCore(wire);
    core.channel.send('a');
    core.channel.send('b', { reliable: false });
    core.channel.send('c', {});
    expect(sent).toEqual([
      { data: 'a', reliable: true },
      { data: 'b', reliable: false },
      { data: 'c', reliable: true },
    ]);
  });

  it('closes the channel when the wire fails to send', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    let closes = 0;
    const core = createChannelCore({
      send() {
        throw new Error('link gone');
      },
      close: () => void closes++,
    });
    let fired = 0;
    core.channel.onClose(() => fired++);
    core.channel.send('x');
    await flush();
    expect(fired).toBe(1);
    expect(closes).toBe(1);
  });

  it('stops delivering to later handlers when a handler closes the channel', async () => {
    const core = createChannelCore(stubWire().wire);
    const got: string[] = [];
    core.channel.onMessage(() => core.channel.close());
    core.channel.onMessage((d) => got.push(d));
    core.receive('1');
    await flush();
    expect(got).toEqual([]);
  });
});

describe('loopback pair', () => {
  // Requirement 2.1
  it('delivers to the other end and never to the sender', async () => {
    const [a, b] = loopbackPair();
    const atA: string[] = [];
    const atB: string[] = [];
    a.onMessage((d) => atA.push(d));
    b.onMessage((d) => atB.push(d));
    a.send('to-b');
    b.send('to-a');
    await flush();
    expect(atA).toEqual(['to-a']);
    expect(atB).toEqual(['to-b']);
  });

  // Requirement 2.2
  it('delivers on a microtask, never inside send()', async () => {
    const [a, b] = loopbackPair();
    const got: string[] = [];
    b.onMessage((d) => got.push(d));
    a.send('x');
    expect(got).toEqual([]);
    await Promise.resolve();
    expect(got).toEqual(['x']);
  });

  // Requirement 2.3
  it('delivers every message in order, whatever the reliable flag says', async () => {
    const [a, b] = loopbackPair();
    const got: string[] = [];
    b.onMessage((d) => got.push(d));
    a.send('1');
    a.send('2', { reliable: false });
    a.send('3', { reliable: true });
    await flush();
    expect(got).toEqual(['1', '2', '3']);
  });

  // Requirement 1.4 (loopback side)
  it('fires onClose on both ends after close() on either', async () => {
    for (const closer of [0, 1]) {
      const pair = loopbackPair();
      const fired = [0, 0];
      pair[0].onClose(() => fired[0]!++);
      pair[1].onClose(() => fired[1]!++);
      pair[closer]!.close();
      await flush();
      expect(fired).toEqual([1, 1]);
    }
  });

  it('delivers messages sent before close() ahead of the remote onClose', async () => {
    const [a, b] = loopbackPair();
    const log: string[] = [];
    b.onMessage((d) => log.push(d));
    b.onClose(() => log.push('close'));
    a.send('1');
    a.send('2');
    a.close();
    await flush();
    expect(log).toEqual(['1', '2', 'close']);
  });

  it('keeps messages sent before the receiver listens', async () => {
    const [a, b] = loopbackPair();
    a.send('early');
    await flush();
    const got: string[] = [];
    b.onMessage((d) => got.push(d));
    await flush();
    expect(got).toEqual(['early']);
  });
});

describe('loopback transport', () => {
  // Requirement 2.4, 2.5
  it('pairs host and join on the same room', async () => {
    const t = loopbackTransport();
    const hosting = t.host('ABCDE');
    const joined = await t.join('ABCDE');
    const hosted = await hosting;
    const got: string[] = [];
    hosted.onMessage((d) => got.push(d));
    joined.send('hello');
    await flush();
    expect(got).toEqual(['hello']);
  });

  // Requirement 2.6
  it('rejects join with peer-unavailable when nobody hosts', async () => {
    const t = loopbackTransport();
    await expect(t.join('ABCDE')).rejects.toMatchObject({ code: 'peer-unavailable' });
  });

  // Requirement 2.7
  it('rejects a second host on a waiting room with unavailable-id', async () => {
    const t = loopbackTransport();
    void t.host('ABCDE');
    const second = t.host('ABCDE');
    await expect(second).rejects.toBeInstanceOf(TransportError);
    await expect(second).rejects.toMatchObject({ code: 'unavailable-id' });
  });

  // Requirement 2.8
  it('frees the room after pairing so the screen can host again', async () => {
    const t = loopbackTransport();
    const first = t.host('ABCDE');
    await t.join('ABCDE');
    await first;
    await expect(t.join('ABCDE')).rejects.toMatchObject({ code: 'peer-unavailable' });
    const again = t.host('ABCDE');
    const phone = await t.join('ABCDE');
    const screen = await again;
    const got: string[] = [];
    screen.onMessage((d) => got.push(d));
    phone.send('back');
    await flush();
    expect(got).toEqual(['back']);
  });

  // Requirement 2.9
  it('keeps rooms apart', async () => {
    const t = loopbackTransport();
    void t.host('AAAAA');
    await expect(t.join('BBBBB')).rejects.toMatchObject({ code: 'peer-unavailable' });
  });

  // Requirement 2.10
  it('close() rejects waiting hosts with closed, and later calls too', async () => {
    const t = loopbackTransport();
    const waiting = t.host('ABCDE');
    t.close();
    await expect(waiting).rejects.toMatchObject({ code: 'closed' });
    await expect(t.host('FGHJK')).rejects.toMatchObject({ code: 'closed' });
    await expect(t.join('ABCDE')).rejects.toMatchObject({ code: 'closed' });
  });

  // Requirement 5.4
  it('never throws synchronously', () => {
    const t = loopbackTransport();
    expect(() => {
      void t.join('ZZZZZ').catch(() => {});
    }).not.toThrow();
  });
});

describe('broadcast transport', () => {
  function setup(extra: { joinTimeoutMs?: number; retryMs?: number } = {}) {
    const bus = createFakeBroadcastBus();
    const transport = broadcastTransport({ open: bus.open, ...extra });
    return { bus, transport };
  }

  // Requirement 3.1, 3.3, 3.6, 3.9
  it('pairs a host and a joiner and carries data both ways in order', async () => {
    const { bus, transport } = setup();
    const hosting = transport.host('ABCDE');
    const phone = await transport.join('ABCDE');
    const screen = await hosting;
    const atScreen: string[] = [];
    const atPhone: string[] = [];
    screen.onMessage((d) => atScreen.push(d));
    phone.onMessage((d) => atPhone.push(d));
    phone.send('1');
    phone.send('2', { reliable: false });
    screen.send('a');
    await flush();
    expect(atScreen).toEqual(['1', '2']);
    expect(atPhone).toEqual(['a']);
    expect(bus.posted.every((p) => p.name === 'planchette-ABCDE')).toBe(true);
  });

  // Requirement 3.2
  it('announces repeatedly, so the host may start after the joiner', async () => {
    vi.useFakeTimers();
    const { bus, transport } = setup();
    const joining = transport.join('ABCDE');
    await vi.advanceTimersByTimeAsync(600);
    expect(bus.posted.filter((p) => (p.data as { t: string }).t === 'join').length).toBe(3); // t = 0, 250, 500
    const hosting = transport.host('ABCDE');
    await vi.advanceTimersByTimeAsync(250);
    const [phone, screen] = await Promise.all([joining, hosting]);
    const got: string[] = [];
    screen.onMessage((d) => got.push(d));
    phone.send('hi');
    await vi.advanceTimersByTimeAsync(0);
    expect(got).toEqual(['hi']);
  });

  it('stops announcing once paired', async () => {
    vi.useFakeTimers();
    const { bus, transport } = setup();
    const hosting = transport.host('ABCDE');
    const joining = transport.join('ABCDE');
    await vi.advanceTimersByTimeAsync(0);
    await Promise.all([hosting, joining]);
    const before = bus.posted.length;
    await vi.advanceTimersByTimeAsync(5000);
    expect(bus.posted.length).toBe(before);
  });

  // Requirement 3.4
  it('rejects join with peer-unavailable after the timeout and closes its channel', async () => {
    vi.useFakeTimers();
    const { bus, transport } = setup({ joinTimeoutMs: 1000 });
    const joining = transport.join('ABCDE');
    const outcome = joining.then(
      () => 'resolved',
      (e: unknown) => e,
    );
    await vi.advanceTimersByTimeAsync(999);
    expect(bus.openCount('planchette-ABCDE')).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(await outcome).toMatchObject({ code: 'peer-unavailable' });
    expect(bus.openCount('planchette-ABCDE')).toBe(0);
    const posts = bus.posted.length;
    await vi.advanceTimersByTimeAsync(5000);
    expect(bus.posted.length).toBe(posts);
  });

  // Requirement 3.5
  it('ignores other tabs once paired: a late joiner and stray envelopes change nothing', async () => {
    vi.useFakeTimers();
    const { bus, transport } = setup({ joinTimeoutMs: 1000 });
    const hosting = transport.host('ABCDE');
    const phone = await transport.join('ABCDE');
    const screen = await hosting;
    const atScreen: string[] = [];
    const atPhone: string[] = [];
    screen.onMessage((d) => atScreen.push(d));
    phone.onMessage((d) => atPhone.push(d));

    const intruder = transport.join('ABCDE');
    const intruderResult = intruder.then(
      () => 'resolved',
      (e: unknown) => e,
    );
    const stray = bus.open('planchette-ABCDE');
    stray.postMessage({ t: 'data', from: 'someone', to: 'someone-else', d: 'spoofed' });
    stray.postMessage({ t: 'bye', from: 'someone', to: 'someone-else' });
    stray.postMessage('not an envelope');
    stray.postMessage(null);
    stray.postMessage({ t: 'data', from: 1, to: 2, d: 3 });
    phone.send('real');
    await vi.advanceTimersByTimeAsync(1000);

    expect(await intruderResult).toMatchObject({ code: 'peer-unavailable' });
    expect(atScreen).toEqual(['real']);
    expect(atPhone).toEqual([]);
    let closed = 0;
    screen.onClose(() => closed++);
    await vi.advanceTimersByTimeAsync(10);
    expect(closed).toBe(0);
  });

  // Requirement 3.7
  it('close() tells the other end and frees both BroadcastChannels', async () => {
    const { bus, transport } = setup();
    const hosting = transport.host('ABCDE');
    const phone = await transport.join('ABCDE');
    const screen = await hosting;
    const fired: string[] = [];
    screen.onClose(() => fired.push('screen'));
    phone.onClose(() => fired.push('phone'));
    phone.close();
    await flush();
    expect(fired.sort()).toEqual(['phone', 'screen']);
    expect(bus.openCount('planchette-ABCDE')).toBe(0);
  });

  it('delivers messages sent before close() ahead of the remote onClose', async () => {
    const { transport } = setup();
    const hosting = transport.host('ABCDE');
    const phone = await transport.join('ABCDE');
    const screen = await hosting;
    const log: string[] = [];
    screen.onMessage((d) => log.push(d));
    screen.onClose(() => log.push('close'));
    phone.send('1');
    phone.send('2');
    phone.close();
    await flush();
    expect(log).toEqual(['1', '2', 'close']);
  });

  it('lets the screen host the same room again after a close', async () => {
    const { transport } = setup();
    const first = transport.host('ABCDE');
    const phone = await transport.join('ABCDE');
    await first;
    phone.close();
    await flush();
    const second = transport.host('ABCDE');
    const phone2 = await transport.join('ABCDE');
    const screen2 = await second;
    const got: string[] = [];
    screen2.onMessage((d) => got.push(d));
    phone2.send('again');
    await flush();
    expect(got).toEqual(['again']);
  });

  // Requirement 3.8
  it('rejects with unsupported when there is no BroadcastChannel', async () => {
    vi.stubGlobal('BroadcastChannel', undefined);
    const transport = broadcastTransport();
    await expect(transport.host('ABCDE')).rejects.toMatchObject({ code: 'unsupported' });
    await expect(transport.join('ABCDE')).rejects.toMatchObject({ code: 'unsupported' });
  });

  it('close() rejects waiting calls with closed and releases their channels', async () => {
    const { bus, transport } = setup();
    const hosting = transport.host('AAAAA');
    const joining = transport.join('BBBBB');
    transport.close();
    await expect(hosting).rejects.toMatchObject({ code: 'closed' });
    await expect(joining).rejects.toMatchObject({ code: 'closed' });
    expect(bus.openCount('planchette-AAAAA')).toBe(0);
    expect(bus.openCount('planchette-BBBBB')).toBe(0);
    await expect(transport.host('AAAAA')).rejects.toMatchObject({ code: 'closed' });
  });

  it('works with the real BroadcastChannel that Node provides', async () => {
    const transport = broadcastTransport();
    const room = `REAL${Math.random().toString(36).slice(2, 8)}`;
    const hosting = transport.host(room);
    const phone = await transport.join(room);
    const screen = await hosting;
    const got: string[] = [];
    const closed = new Promise<void>((resolve) => screen.onClose(resolve));
    const received = new Promise<void>((resolve) =>
      screen.onMessage((d) => {
        got.push(d);
        if (got.length === 3) resolve();
      }),
    );
    phone.send('one');
    phone.send('two', { reliable: false });
    phone.send('three');
    await received;
    expect(got).toEqual(['one', 'two', 'three']);
    phone.close();
    await closed;
  });
});

describe('peer transport', () => {
  function setup(joinTimeoutMs?: number) {
    const broker = new FakeBroker();
    const transport = peerTransport({ createPeer: broker.createPeer, ...(joinTimeoutMs ? { joinTimeoutMs } : {}) });
    return { broker, transport };
  }
  async function pairUp(room = 'ABCDE', joinTimeoutMs?: number) {
    const { broker, transport } = setup(joinTimeoutMs);
    const hosting = transport.host(room);
    const phone = await transport.join(room);
    const screen = await hosting;
    const [screenPeer, phonePeer] = [broker.created[0]!, broker.created[1]!];
    const conn = (peer: typeof screenPeer, label: string) => peer.conns.find((c) => c.label === label)!;
    return { broker, transport, screen, phone, screenPeer, phonePeer, conn };
  }

  // Requirement 4.1, 4.2
  it('registers the host under planchette-v1-<room> and resolves once a phone is connected', async () => {
    const { broker, transport } = setup();
    let resolved = false;
    const hosting = transport.host('ABCDE').then((c) => {
      resolved = true;
      return c;
    });
    await flush();
    expect(broker.created[0]?.id).toBe('planchette-v1-ABCDE');
    expect(hostPeerId('ABCDE')).toBe('planchette-v1-ABCDE');
    expect(resolved).toBe(false);
    await transport.join('ABCDE');
    await hosting;
    expect(resolved).toBe(true);
  });

  // Requirement 4.5, 4.6
  it('joins with two raw-serialised connections: reliable (ordered) and motion (unordered)', async () => {
    const { broker } = await pairUp();
    const phoneCalls = broker.opened.filter((o) => o.from !== 'planchette-v1-ABCDE');
    expect(phoneCalls).toEqual([
      { from: 'anon-1', to: 'planchette-v1-ABCDE', label: 'reliable', reliable: true, serialization: 'raw' },
      { from: 'anon-1', to: 'planchette-v1-ABCDE', label: 'motion', reliable: false, serialization: 'raw' },
    ]);
  });

  // Requirement 1.3, 4.9
  it('sends reliable messages in order on the reliable connection and unreliable ones on motion', async () => {
    const { phone, screen, phonePeer, conn } = await pairUp();
    const got: string[] = [];
    screen.onMessage((d) => got.push(d));
    await flush();
    phone.send('a');
    phone.send('m1', { reliable: false });
    phone.send('b', { reliable: true });
    phone.send('m2', { reliable: false });
    await flush();
    expect(conn(phonePeer, 'reliable').sent).toEqual(['a', 'b']);
    expect(conn(phonePeer, 'motion').sent).toEqual(['m1', 'm2']);
    expect(got).toEqual(['a', 'm1', 'b', 'm2']);
  });

  // Requirement 4.9, 4.12
  it('falls back to the reliable connection when motion never opens', async () => {
    const { broker, transport } = setup();
    broker.neverOpen.add('motion');
    const hosting = transport.host('ABCDE');
    const phone = await transport.join('ABCDE');
    const screen = await hosting;
    const got: string[] = [];
    screen.onMessage((d) => got.push(d));
    phone.send('m1', { reliable: false });
    phone.send('r1');
    await flush();
    expect(got).toEqual(['m1', 'r1']);
  });

  it('keeps working when only the motion connection closes', async () => {
    const { phone, screen, phonePeer, screenPeer, conn } = await pairUp();
    await flush();
    const got: string[] = [];
    let closed = 0;
    screen.onMessage((d) => got.push(d));
    screen.onClose(() => closed++);
    conn(phonePeer, 'motion').close();
    await flush();
    phone.send('m', { reliable: false });
    screen.send('s', { reliable: false });
    await flush();
    expect(closed).toBe(0);
    expect(got).toEqual(['m']);
    expect(conn(phonePeer, 'reliable').sent).toEqual(['m']);
    expect(conn(screenPeer, 'reliable').sent).toEqual(['s']);
  });

  // Requirement 4.10
  it('delivers data from the motion connection too, and ignores non-strings', async () => {
    const { screen, phonePeer, conn } = await pairUp();
    const got: string[] = [];
    screen.onMessage((d) => got.push(d));
    conn(phonePeer, 'motion').send('from-motion');
    conn(phonePeer, 'reliable').send(42 as unknown as string);
    conn(phonePeer, 'reliable').send({ k: 'x' } as unknown as string);
    conn(phonePeer, 'reliable').send('from-reliable');
    await flush();
    expect(got).toEqual(['from-motion', 'from-reliable']);
  });

  // Requirement 4.3
  it('rejects host with unavailable-id when the broker says the id is taken, and destroys the peer', async () => {
    const { broker, transport } = setup();
    void transport.host('ABCDE');
    await flush();
    const second = transport.host('ABCDE');
    await expect(second).rejects.toBeInstanceOf(TransportError);
    await expect(second).rejects.toMatchObject({ code: 'unavailable-id' });
    expect(broker.created[1]?.destroyed).toBe(true);
    expect(broker.created[0]?.destroyed).toBe(false);
  });

  // Requirement 4.4
  it('rejects host and join with broker-unreachable when the broker is down', async () => {
    const { broker, transport } = setup();
    broker.down = true;
    await expect(transport.host('ABCDE')).rejects.toMatchObject({ code: 'broker-unreachable' });
    await expect(transport.join('ABCDE')).rejects.toMatchObject({ code: 'broker-unreachable' });
  });

  it('rejects host with broker-unreachable if the broker socket drops before pairing', async () => {
    const { broker, transport } = setup();
    const hosting = transport.host('ABCDE');
    await flush();
    broker.created[0]!.loseBroker();
    await expect(hosting).rejects.toMatchObject({ code: 'broker-unreachable' });
    expect(broker.created[0]!.destroyed).toBe(true);
  });

  // Requirement 4.7
  it('rejects join with peer-unavailable when the room is not hosted, and destroys the peer', async () => {
    const { broker, transport } = setup();
    await expect(transport.join('NOPE2')).rejects.toMatchObject({ code: 'peer-unavailable' });
    expect(broker.created[0]!.destroyed).toBe(true);
  });

  // Requirement 4.8
  it('rejects join with timeout when the reliable connection never opens, and destroys the peer', async () => {
    vi.useFakeTimers();
    const { broker, transport } = setup(5000);
    void transport.host('ABCDE').catch(() => {});
    await vi.advanceTimersByTimeAsync(0);
    broker.neverOpen.add('reliable');
    const outcome = transport.join('ABCDE').then(
      () => 'resolved',
      (e: unknown) => e,
    );
    await vi.advanceTimersByTimeAsync(4999);
    expect(broker.created[1]!.destroyed).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await outcome).toMatchObject({ code: 'timeout' });
    expect(broker.created[1]!.destroyed).toBe(true);
  });

  it('defaults the join timeout to 15 seconds', async () => {
    vi.useFakeTimers();
    const { broker, transport } = setup();
    void transport.host('ABCDE').catch(() => {});
    await vi.advanceTimersByTimeAsync(0);
    broker.neverOpen.add('reliable');
    const outcome = transport.join('ABCDE').then(
      () => 'resolved',
      (e: unknown) => e,
    );
    await vi.advanceTimersByTimeAsync(14999);
    expect(broker.created[1]!.destroyed).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await outcome).toMatchObject({ code: 'timeout' });
  });

  // Requirement 4.11, 4.13
  it('close() on either end closes both ends and destroys both peers', async () => {
    for (const closer of ['screen', 'phone'] as const) {
      const { screen, phone, screenPeer, phonePeer } = await pairUp();
      const fired: string[] = [];
      screen.onClose(() => fired.push('screen'));
      phone.onClose(() => fired.push('phone'));
      (closer === 'screen' ? screen : phone).close();
      await flush();
      expect(fired.sort()).toEqual(['phone', 'screen']);
      expect(screenPeer.destroyed).toBe(true);
      expect(phonePeer.destroyed).toBe(true);
    }
  });

  it('closes the channel when the reliable connection drops, and releases the broker id', async () => {
    const { broker, screen, phone, phonePeer, conn } = await pairUp();
    let screenClosed = 0;
    let phoneClosed = 0;
    screen.onClose(() => screenClosed++);
    phone.onClose(() => phoneClosed++);
    conn(phonePeer, 'reliable').close();
    await flush();
    expect(screenClosed).toBe(1);
    expect(phoneClosed).toBe(1);
    expect(broker.peers.has('planchette-v1-ABCDE')).toBe(false);
  });

  it('closes the channel when its peer closes under it', async () => {
    const { screen, screenPeer } = await pairUp();
    let closed = 0;
    screen.onClose(() => closed++);
    screenPeer.destroy();
    await flush();
    expect(closed).toBe(1);
  });

  it('lets the screen host the same room again after a close', async () => {
    const { broker, transport, screen } = await pairUp();
    screen.close();
    await flush();
    const again = transport.host('ABCDE');
    const phone = await transport.join('ABCDE');
    const screen2 = await again;
    const got: string[] = [];
    screen2.onMessage((d) => got.push(d));
    phone.send('hello again');
    await flush();
    expect(got).toEqual(['hello again']);
    expect(broker.created.length).toBe(4);
  });

  it('does not reconnect or retry by itself', async () => {
    const { broker, screen } = await pairUp();
    screen.close();
    await flush();
    expect(broker.created.length).toBe(2);
  });

  // Requirement 4.14
  it('turns away a second phone and leaves the first undisturbed', async () => {
    const { transport, screen, phone, screenPeer } = await pairUp();
    const atScreen: string[] = [];
    let screenClosed = 0;
    screen.onMessage((d) => atScreen.push(d));
    screen.onClose(() => screenClosed++);
    const intruder = await transport.join('ABCDE'); // the fake opens it, then the host closes it
    const intruderClosed = new Promise<void>((resolve) => intruder.onClose(resolve));
    await intruderClosed;
    phone.send('still me');
    await flush();
    expect(atScreen).toEqual(['still me']);
    expect(screenClosed).toBe(0);
    const strangers = screenPeer.conns.filter((c) => c.peer === 'anon-2');
    expect(strangers.length).toBeGreaterThan(0);
    expect(strangers.every((c) => !c.open)).toBe(true);
  });

  it('copes with the motion connection opening before the reliable one', async () => {
    const { broker, transport } = setup();
    const hosting = transport.host('ABCDE');
    await flush();
    const phonePeer = await broker.createPeer(undefined);
    const other = await broker.createPeer(undefined);
    await flush();
    const options = { reliable: false, serialization: 'raw' as const };
    phonePeer.connect('planchette-v1-ABCDE', { label: 'motion', ...options });
    other.connect('planchette-v1-ABCDE', { label: 'motion', ...options });
    await flush();
    phonePeer.connect('planchette-v1-ABCDE', { label: 'reliable', reliable: true, serialization: 'raw' });
    const screen = await hosting;
    await flush();
    const host = broker.created[0]!;
    const motionOf = (id: string) => host.conns.find((c) => c.label === 'motion' && c.peer === id)!;
    expect(motionOf('anon-1').open).toBe(true); // attached to the paired phone
    expect(motionOf('anon-2').open).toBe(false); // someone else's, closed
    screen.send('via-motion', { reliable: false });
    await flush();
    expect(motionOf('anon-1').sent).toEqual(['via-motion']);
  });

  // Requirement 4.15, 4.16
  it('loads peerjs only when host() or join() is first called, and passes peerOptions', async () => {
    const options = { host: 'broker.example', port: 9000 };
    const transport = peerTransport({ peerOptions: options });
    await flush();
    expect(realPeer.loads).toBe(0);
    const hosting = transport.host('ABCDE');
    const joining = transport.join('ABCDE');
    await vi.waitFor(() => expect(realPeer.constructed.length).toBe(2));
    expect(realPeer.loads).toBe(1);
    expect(realPeer.constructed).toEqual([['planchette-v1-ABCDE', options], [options]]);
    transport.close();
    await expect(hosting).rejects.toMatchObject({ code: 'closed' });
    await expect(joining).rejects.toMatchObject({ code: 'closed' });
    expect(realPeer.destroyed).toBe(2);
  });

  // Requirement 4.17
  it('passes a createPeer failure through as the rejection', async () => {
    const failure = transportError('unsupported');
    const transport = peerTransport({ createPeer: () => Promise.reject(failure) });
    await expect(transport.host('ABCDE')).rejects.toBe(failure);
    await expect(transport.join('ABCDE')).rejects.toBe(failure);
  });

  it('close() rejects waiting calls with closed and destroys their peers', async () => {
    const { broker, transport } = setup();
    const hosting = transport.host('ABCDE');
    await flush();
    transport.close();
    await expect(hosting).rejects.toMatchObject({ code: 'closed' });
    expect(broker.created[0]!.destroyed).toBe(true);
    await expect(transport.host('FGHJK')).rejects.toMatchObject({ code: 'closed' });
  });

  // Requirement 5.1, 5.4
  it('always rejects with a TransportError and never throws synchronously', async () => {
    const { broker, transport } = setup();
    broker.down = true;
    let outcome: unknown;
    expect(() => {
      outcome = transport.host('ABCDE');
    }).not.toThrow();
    await expect(outcome).rejects.toBeInstanceOf(TransportError);
  });
});
