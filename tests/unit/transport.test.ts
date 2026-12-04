import { afterEach, describe, expect, it, vi } from 'vitest';
import { createChannelCore, type ChannelWire } from '../../kit/src/transport/channel-core';
import { TransportError, peerErrorCode, transportError } from '../../kit/src/transport/errors';
import { loopbackPair, loopbackTransport } from '../../kit/src/transport/loopback';

/** Let every pending microtask run. */
async function flush(): Promise<void> {
  for (let i = 0; i < 10; i++) await Promise.resolve();
}

afterEach(() => {
  vi.restoreAllMocks();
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
