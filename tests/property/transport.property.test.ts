import { describe, expect, it, vi } from 'vitest';
import fc from 'fast-check';
import { broadcastTransport } from '../../kit/src/transport/broadcast';
import { createFakeBroadcastBus } from '../../kit/src/transport/fakes';
import { loopbackPair, loopbackTransport } from '../../kit/src/transport/loopback';

const RUNS = { numRuns: 200 };

/** Let every pending microtask run. */
async function flush(): Promise<void> {
  for (let i = 0; i < 10; i++) await Promise.resolve();
}

const message = fc.string({ unit: 'binary', maxLength: 300 });
const messages = fc.array(message, { maxLength: 40 });

describe('channel properties on loopback', () => {
  // Property 1 (kit-transport 1.3, 2.1, 2.3): any sequence of sends arrives intact and in order
  it('Property 1: any sequence of sends arrives intact and in order', async () => {
    await fc.assert(
      fc.asyncProperty(messages, fc.array(fc.boolean(), { maxLength: 40 }), async (msgs, flags) => {
        const [a, b] = loopbackPair();
        const got: string[] = [];
        b.onMessage((d) => got.push(d));
        msgs.forEach((m, i) => a.send(m, { reliable: flags[i] ?? true }));
        await flush();
        expect(got).toEqual(msgs);
      }),
      RUNS,
    );
  });

  // Property 2 (kit-transport 2.1, 2.3): directions are independent, nothing echoes back
  it('Property 2: each end receives exactly what the other sent, in order', async () => {
    const step = fc.record({ from: fc.constantFrom(0 as const, 1 as const), data: message, tick: fc.boolean() });
    await fc.assert(
      fc.asyncProperty(fc.array(step, { maxLength: 50 }), async (steps) => {
        const ends = loopbackPair();
        const got: [string[], string[]] = [[], []];
        ends[0].onMessage((d) => got[0].push(d));
        ends[1].onMessage((d) => got[1].push(d));
        const sent: [string[], string[]] = [[], []];
        for (const s of steps) {
          ends[s.from].send(s.data);
          sent[s.from].push(s.data);
          if (s.tick) await Promise.resolve();
        }
        await flush();
        expect(got[0]).toEqual(sent[1]);
        expect(got[1]).toEqual(sent[0]);
      }),
      RUNS,
    );
  });

  // Property 3 (kit-transport 1.4, 1.5, 1.6, 1.7): close fires once per handler and ends delivery
  it('Property 3: close handlers fire exactly once and nothing arrives after', async () => {
    const end = fc.constantFrom(0 as const, 1 as const);
    const operation = fc.oneof(
      fc.record({ op: fc.constant('send' as const), end, data: message }),
      fc.record({ op: fc.constant('close' as const), end }),
      fc.record({ op: fc.constant('onMessage' as const), end }),
      fc.record({ op: fc.constant('onClose' as const), end }),
      fc.record({ op: fc.constant('tick' as const) }),
    );
    await fc.assert(
      fc.asyncProperty(fc.array(operation, { maxLength: 40 }), async (ops) => {
        const ends = loopbackPair();
        const closed: [boolean, boolean] = [false, false];
        const afterClose: string[] = [];
        const closeCounts: number[] = [];
        let anyClose = false;
        // Every end gets a watcher so we know when its close handlers have run.
        ends.forEach((channel, e) => channel.onClose(() => void (closed[e] = true)));
        for (const o of ops) {
          if (o.op === 'send') ends[o.end].send(o.data);
          else if (o.op === 'close') {
            anyClose = true;
            ends[o.end].close();
          } else if (o.op === 'onMessage') {
            const e = o.end;
            ends[e].onMessage(() => {
              if (closed[e]) afterClose.push(`end ${e} got a message after its close handlers ran`);
            });
          } else if (o.op === 'onClose') {
            const idx = closeCounts.push(0) - 1;
            ends[o.end].onClose(() => void closeCounts[idx]!++);
          } else await Promise.resolve();
        }
        await flush();
        expect(afterClose).toEqual([]);
        for (const n of closeCounts) expect(n).toBe(anyClose ? 1 : 0);
        expect(closed).toEqual([anyClose, anyClose]);
      }),
      RUNS,
    );
  });

  // Property 4 (kit-transport 1.8): messages sent before close() arrive before the remote onClose
  it('Property 4: the receiver gets every message before its close handlers run', async () => {
    await fc.assert(
      fc.asyncProperty(messages, fc.boolean(), async (msgs, receiverListensFirst) => {
        const [a, b] = loopbackPair();
        const log: string[] = [];
        const listen = () => {
          b.onMessage((d) => log.push(`m:${d}`));
          b.onClose(() => log.push('close'));
        };
        if (receiverListensFirst) listen();
        for (const m of msgs) a.send(m);
        a.close();
        if (!receiverListensFirst) listen();
        await flush();
        expect(log).toEqual([...msgs.map((m) => `m:${m}`), 'close']);
      }),
      RUNS,
    );
  });

  // Property 5 (kit-transport 1.2): messages that arrive before a handler exists are not lost
  it('Property 5: late handlers lose nothing, whatever the split point', async () => {
    await fc.assert(
      fc.asyncProperty(messages, fc.nat(40), fc.boolean(), async (msgs, split, tick) => {
        const cut = Math.min(split, msgs.length);
        const [a, b] = loopbackPair();
        for (const m of msgs.slice(0, cut)) a.send(m);
        if (tick) await flush();
        const got: string[] = [];
        b.onMessage((d) => got.push(d));
        for (const m of msgs.slice(cut)) a.send(m);
        await flush();
        expect(got).toEqual(msgs);
      }),
      RUNS,
    );
  });

  // Property 6 (kit-transport 1.1, 1.9): a throwing handler does not stop the others
  it('Property 6: every handler still gets every message in order', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      await fc.assert(
        fc.asyncProperty(messages, fc.array(fc.boolean(), { minLength: 1, maxLength: 6 }), async (msgs, throwing) => {
          const [a, b] = loopbackPair();
          const logs: string[][] = throwing.map(() => []);
          throwing.forEach((shouldThrow, i) => {
            b.onMessage((d) => {
              logs[i]!.push(d);
              if (shouldThrow) throw new Error('handler failed');
            });
          });
          for (const m of msgs) a.send(m);
          await flush();
          for (const log of logs) expect(log).toEqual(msgs);
        }),
        RUNS,
      );
    } finally {
      warn.mockRestore();
    }
  });
});

describe('loopback transport properties', () => {
  // Property 10 (kit-transport 2.4, 2.5, 2.6, 2.9): rooms do not leak
  it('Property 10: a join pairs only with a host on the same room', async () => {
    const room = fc.string({ minLength: 1, maxLength: 12 });
    await fc.assert(
      fc.asyncProperty(room, room, message, async (hosted, other, payload) => {
        fc.pre(hosted !== other);
        const t = loopbackTransport();
        const hosting = t.host(hosted);
        await expect(t.join(other)).rejects.toMatchObject({ code: 'peer-unavailable' });
        const phone = await t.join(hosted);
        const screen = await hosting;
        const got: string[] = [];
        screen.onMessage((d) => got.push(d));
        phone.send(payload);
        await flush();
        expect(got).toEqual([payload]);
      }),
      RUNS,
    );
  });
});

describe('broadcast transport properties', () => {
  // Property 7 (kit-transport 3.3, 3.5, 3.6): intact and in order, whatever a third tab posts
  it('Property 7: the pair gets every message in order, and a third tab cannot disturb it', async () => {
    const envelope = fc.record({
      t: fc.constantFrom('join', 'accept', 'data', 'bye'),
      from: fc.string({ maxLength: 8 }),
      to: fc.string({ maxLength: 8 }),
      d: message,
    });
    const junk = fc.oneof(fc.anything(), envelope);
    const step = fc.record({ from: fc.constantFrom('screen', 'phone'), data: message, noise: fc.option(junk) });
    await fc.assert(
      fc.asyncProperty(fc.array(step, { maxLength: 40 }), async (steps) => {
        const bus = createFakeBroadcastBus();
        const transport = broadcastTransport({ open: bus.open });
        const hosting = transport.host('ABCDE');
        const phone = await transport.join('ABCDE');
        const screen = await hosting;
        const stray = bus.open('planchette-ABCDE');
        const atScreen: string[] = [];
        const atPhone: string[] = [];
        let closes = 0;
        screen.onMessage((d) => atScreen.push(d));
        phone.onMessage((d) => atPhone.push(d));
        screen.onClose(() => closes++);
        phone.onClose(() => closes++);
        const sentByPhone: string[] = [];
        const sentByScreen: string[] = [];
        for (const s of steps) {
          if (s.noise !== null) stray.postMessage(s.noise);
          if (s.from === 'phone') {
            phone.send(s.data);
            sentByPhone.push(s.data);
          } else {
            screen.send(s.data, { reliable: false });
            sentByScreen.push(s.data);
          }
        }
        await flush();
        expect(atScreen).toEqual(sentByPhone);
        expect(atPhone).toEqual(sentByScreen);
        expect(closes).toBe(0);
      }),
      RUNS,
    );
  });
});
