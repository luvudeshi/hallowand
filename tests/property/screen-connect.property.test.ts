import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { loopbackPair } from '../../kit/src/transport';
import type { Channel, Pad, PadEvents, PadStatus } from '../../kit/src/types';
import { openPad } from '../../kit/src/screen/connect';
import { CLICKER_LAYOUT, RIDE_LAYOUT, frameAt, settle, testEnv, type TestEnv } from '../../kit/src/screen/testing';
import { ghostOnChannel, type GhostClient } from '../../kit/src/screen/virtual-client';

type Act =
  | { type: 'frame'; seq: number; ax: number }
  | { type: 'zone'; id: string; phase: 'down' | 'up' | 'tap' }
  | { type: 'junk'; text: string }
  | { type: 'display'; speed: number }
  | { type: 'vibrate' }
  | { type: 'layout'; clicker: boolean }
  | { type: 'recenter' }
  | { type: 'advance'; ms: number }
  | { type: 'drop' }
  | { type: 'arrive' }
  | { type: 'fail'; code: string }
  | { type: 'rescan' }
  | { type: 'virtual' };

const actArb: fc.Arbitrary<Act> = fc.oneof(
  { weight: 6, arbitrary: fc.record({ type: fc.constant('frame' as const), seq: fc.nat(30), ax: fc.constantFrom(0, 30) }) },
  {
    weight: 6,
    arbitrary: fc.record({
      type: fc.constant('zone' as const),
      id: fc.constantFrom('gas', 'brake', 'next', 'spotlight', 'nobody'),
      phase: fc.constantFrom('down' as const, 'up' as const, 'tap' as const),
    }),
  },
  { weight: 1, arbitrary: fc.record({ type: fc.constant('junk' as const), text: fc.string() }) },
  { weight: 2, arbitrary: fc.record({ type: fc.constant('display' as const), speed: fc.nat(3) }) },
  { weight: 1, arbitrary: fc.constant<Act>({ type: 'vibrate' }) },
  { weight: 1, arbitrary: fc.record({ type: fc.constant('layout' as const), clicker: fc.boolean() }) },
  { weight: 1, arbitrary: fc.constant<Act>({ type: 'recenter' }) },
  { weight: 4, arbitrary: fc.record({ type: fc.constant('advance' as const), ms: fc.constantFrom(100, 1000, 2000, 7000, 21000) }) },
  { weight: 2, arbitrary: fc.constant<Act>({ type: 'drop' }) },
  { weight: 3, arbitrary: fc.constant<Act>({ type: 'arrive' }) },
  { weight: 1, arbitrary: fc.record({ type: fc.constant('fail' as const), code: fc.constantFrom('unavailable-id', 'broker-unreachable', 'failed') }) },
  { weight: 1, arbitrary: fc.constant<Act>({ type: 'rescan' }) },
  { weight: 1, arbitrary: fc.constant<Act>({ type: 'virtual' }) },
);

interface World {
  t: TestEnv;
  pad: Pad;
  phone: GhostClient | null;
  phoneEnd: Channel | null;
}

async function act(world: World, a: Act): Promise<void> {
  const { t, pad } = world;
  switch (a.type) {
    case 'frame':
      world.phone?.sendFrame(frameAt(a.seq, { ax: a.ax, up: [1, 0, 0] }));
      break;
    case 'zone':
      world.phone?.sendZone(a.id, a.phase, t.clock.now());
      break;
    case 'junk':
      world.phoneEnd?.send(a.text);
      break;
    case 'display':
      pad.display({ speed: a.speed });
      break;
    case 'vibrate':
      pad.vibrate([20, 10, 20]);
      break;
    case 'layout':
      pad.layout(a.clicker ? CLICKER_LAYOUT : RIDE_LAYOUT);
      break;
    case 'recenter':
      pad.recenter();
      break;
    case 'advance':
      await t.clock.advance(a.ms);
      break;
    case 'drop':
      world.phone?.close();
      break;
    case 'arrive': {
      const call = t.hosts.calls[t.hosts.calls.length - 1];
      if (!call || call.cancelled) break;
      const [screenEnd, phoneEnd] = loopbackPair();
      call.open(screenEnd);
      world.phoneEnd = phoneEnd;
      world.phone = ghostOnChannel(phoneEnd);
      break;
    }
    case 'fail':
      t.hosts.calls[t.hosts.calls.length - 1]?.fail(a.code);
      break;
    case 'rescan':
      t.ui.actions?.onRescan();
      break;
    case 'virtual':
      t.ui.actions?.onVirtual();
      break;
  }
  await settle();
}

describe('kit-screen driver properties', () => {
  // Property 6, driver half (kit-screen 7.8, 7.9): for any script of phone messages, pad
  // calls, drops, buttons and time, no handler is called after Pad.close() returns, and
  // the pad leaves no timer behind. Before close, Pad.status always equals the last status
  // event and a status event never repeats.
  it('Property 6: no handler is called after close() returns', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(actArb, { maxLength: 30 }), fc.array(actArb, { maxLength: 20 }), fc.boolean(), async (before, after, reenter) => {
        const t = testEnv();
        const pending = openPad({ app: 'Prop', layout: RIDE_LAYOUT }, t.env);
        await settle();
        const [screenEnd, phoneEnd] = loopbackPair();
        t.hosts.last().open(screenEnd);
        const phone = ghostOnChannel(phoneEnd);
        const world: World = { t, pad: await pending, phone, phoneEnd };
        const { pad } = world;

        let calls = 0;
        const statuses: PadStatus[] = [];
        const events: Array<keyof PadEvents> = ['tilt', 'point', 'shake', 'zone', 'raw'];
        for (const event of events) {
          pad.on(event, () => {
            calls++;
            // A handler may call straight back into the pad.
            if (reenter && event === 'zone') pad.display({ status: `z${calls}` });
          });
        }
        pad.on('status', (status) => {
          calls++;
          statuses.push(status);
        });

        for (const a of before) {
          await act(world, a);
          if (statuses.length > 0) expect(pad.status).toBe(statuses[statuses.length - 1]);
        }
        for (let i = 1; i < statuses.length; i++) expect(statuses[i]).not.toBe(statuses[i - 1]);

        pad.close();
        const atClose = calls;
        expect(pad.status).toBe('closed');
        expect(statuses[statuses.length - 1] ?? 'closed').toBe('closed');

        for (const a of after) await act(world, a);
        await t.clock.advance(60000);

        expect(calls).toBe(atClose);
        expect(t.clock.pending()).toBe(0);
        expect(t.ui.calls[t.ui.calls.length - 1]).toBe('remove');
        expect(t.ui.calls.filter((call) => call === 'remove').length).toBe(1);
        expect(t.warnings).toEqual([]);
      }),
      { numRuns: 200 },
    );
  });
});
