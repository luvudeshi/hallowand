import { describe, expect, it } from 'vitest';
import { decode, encode, type PhoneCaps } from '../../kit/src/protocol';
import { loopbackPair, loopbackTransport } from '../../kit/src/transport';
import type { Channel, ConnectOptions, Pad, PadEvents, PadStatus } from '../../kit/src/types';
import { COPY } from '../../kit/src/screen/copy';
import { openPad } from '../../kit/src/screen/connect';
import { connect, retireGaveUp } from '../../kit/src/screen/index';
import {
  CLICKER_LAYOUT,
  RIDE_LAYOUT,
  frameAt,
  settle,
  testEnv,
  type TestEnv,
} from '../../kit/src/screen/testing';
import { ghostOnChannel, joinGhost, type GhostClient, type GhostClientEvents } from '../../kit/src/screen/virtual-client';
import { ghostFrame, ghostSent, ghostStep, freshGhost, neutralGhostFrame, NO_GHOST_INPUT } from '../../kit/src/screen/virtual-model';
import { DEFAULT_TUNING } from '../../kit/src/types';

const RIDE: ConnectOptions = { app: 'Last Ride', layout: RIDE_LAYOUT };
const CLICKER: ConnectOptions = { app: 'Clicker', layout: CLICKER_LAYOUT, tuning: { smoothing: 0 } };

/** Answer the newest host() call with a phone that says hello. */
async function phoneArrives(
  t: TestEnv,
  events: Partial<GhostClientEvents> = {},
  caps?: PhoneCaps,
): Promise<{ phone: GhostClient; phoneEnd: Channel }> {
  const [screenEnd, phoneEnd] = loopbackPair();
  t.hosts.last().open(screenEnd);
  const phone = ghostOnChannel(phoneEnd, events, caps);
  await settle();
  return { phone, phoneEnd };
}

async function paired(options: ConnectOptions = RIDE, caps?: PhoneCaps, events: Partial<GhostClientEvents> = {}) {
  const t = testEnv();
  const pending = openPad(options, t.env);
  await settle();
  const { phone, phoneEnd } = await phoneArrives(t, events, caps);
  const pad = await pending;
  return { t, pad, phone, phoneEnd };
}

function record<E extends keyof PadEvents>(pad: Pad, event: E): PadEvents[E][] {
  const seen: PadEvents[E][] = [];
  pad.on(event, (payload) => seen.push(payload));
  return seen;
}

describe('connect(): pairing', () => {
  it('shows the room code and pair URL, hosts that room, and resolves when the phone says hello', async () => {
    const t = testEnv();
    let resolved = false;
    const pending = openPad(RIDE, t.env).then((pad) => {
      resolved = true;
      return pad;
    });
    await settle();

    const view = t.ui.views[0];
    expect(view?.room).toMatch(/^[A-Z2-9]{5}$/);
    expect(view?.url).toBe(`https://planchette.test/kit/pad/?r=${view?.room}`);
    expect(view?.tabsUrl).toBeNull();
    expect(view?.virtual).toBe(true);
    // Step 2 on the card names the motion this layout uses (13.1).
    expect(view?.motions).toEqual(RIDE_LAYOUT.gestures);
    expect(t.hosts.calls.map((call) => call.room)).toEqual([view?.room]);
    expect(resolved).toBe(false);

    const layouts: Array<string | null> = [];
    const { phone } = await phoneArrives(t, { onLayout: (_, app) => layouts.push(app) });
    const pad = await pending;

    expect(pad.kind).toBe('phone');
    expect(pad.status).toBe('connected');
    expect(layouts).toEqual(['Last Ride']);
    expect(phone.layout).toEqual(RIDE_LAYOUT);
    expect(t.ui.calls).toEqual(['pairing', 'connected:phone']);
    expect(t.warnings).toEqual([]);
  });

  it('rejects when the options have no usable layout', async () => {
    const t = testEnv();
    const bad = { app: 'x', layout: { orientation: 'sideways', gestures: [], zones: [] } } as unknown as ConnectOptions;
    await expect(openPad(bad, t.env)).rejects.toThrow('[planchette] connect() needs an app name and a valid layout');
    // Whatever the UI had built is taken away again.
    expect(t.ui.calls).toEqual(['remove']);
    expect(t.hosts.calls).toEqual([]);
  });

  it('uses the transport from the options and never makes one', async () => {
    const t = testEnv();
    const transport = loopbackTransport();
    const pending = openPad({ ...RIDE, transport }, t.env);
    await settle();
    const phone = await joinGhost(transport, t.ui.views[0]?.room ?? '');
    const pad = await pending;
    expect(pad.kind).toBe('phone');
    expect(phone.app).toBe('Last Ride');
    expect(t.hosts.made).toBe(0);
  });

  it('with ?dev=tabs the pairing view carries the address for a second tab', async () => {
    const t = testEnv({ devTabs: true });
    void openPad(RIDE, t.env);
    await settle();
    const view = t.ui.views[0];
    expect(view?.tabsUrl).toBe(`https://planchette.test/kit/pad/?r=${view?.room}&dev=tabs`);
  });

  it('picks a new room code when the broker says the code is taken', async () => {
    const t = testEnv();
    const pending = openPad(RIDE, t.env);
    await settle();
    const first = t.hosts.last().room;
    t.hosts.last().fail('unavailable-id');
    await settle();
    const second = t.hosts.last().room;
    expect(second).not.toBe(first);
    expect(t.ui.views.map((view) => view.room)).toEqual([first, second]);
    await phoneArrives(t);
    expect((await pending).status).toBe('connected');
  });

  it('hosts again on a new transport after 1 s when the broker cannot be reached, and gives up in the end', async () => {
    const t = testEnv();
    void openPad(RIDE, t.env);
    await settle();
    let failed = 0;
    for (let step = 0; step < 100 && !t.ui.calls.includes('gave-up'); step++) {
      // Every attempt fails at once, as when the broker is down.
      for (; failed < t.hosts.calls.length; failed++) t.hosts.calls[failed]?.fail('broker-unreachable');
      await t.clock.advance(250);
    }
    // Waits of 1 s, 2 s, 4 s, 4 s, 4 s, 4 s. One more 4 s wait would pass 20 s.
    expect(t.hosts.calls.map((call) => call.at)).toEqual([0, 1000, 3000, 7000, 11000, 15000, 19000]);
    expect(new Set(t.hosts.calls.map((call) => call.room)).size).toBe(1);
    expect(t.hosts.calls.map((call) => call.transport)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(t.ui.calls).toEqual(['pairing', 'gave-up']);
  });

  it('does not count a broker drop after a long quiet wait towards giving up', async () => {
    const t = testEnv();
    const pending = openPad(RIDE, t.env);
    await settle();
    t.hosts.last().fail('broker-unreachable');
    await t.clock.advance(1000);
    // The second host() waits two minutes for a phone, then the broker drops it.
    await t.clock.advance(120000);
    t.hosts.last().fail('broker-unreachable');
    await t.clock.advance(1000);
    expect(t.ui.calls).toEqual(['pairing']);
    expect(t.hosts.calls.length).toBe(3);
    await phoneArrives(t);
    expect((await pending).status).toBe('connected');
  });
});

describe('connect(): events', () => {
  it('emits raw and tilt with the right payloads for the Last Ride layout', async () => {
    const { pad, phone } = await paired();
    const raw = record(pad, 'raw');
    const tilt = record(pad, 'tilt');
    const point = record(pad, 'point');

    const neutral = neutralGhostFrame(RIDE_LAYOUT, DEFAULT_TUNING, 0, 100);
    phone.sendFrame(neutral);
    // Hold Right long enough to reach full lock.
    let ghost = ghostSent(freshGhost());
    const right = { ...NO_GHOST_INPUT, right: true };
    ghost = ghostStep(ghost, right, 400, DEFAULT_TUNING);
    const turned = ghostFrame(ghost, right, RIDE_LAYOUT, DEFAULT_TUNING, 500);
    phone.sendFrame(turned);
    await settle();

    expect(raw).toEqual([neutral, turned]);
    expect(tilt).toEqual([
      { steer: 0, pitch: 0, t: 100 },
      { steer: 1, pitch: 0, t: 500 },
    ]);
    expect(point).toEqual([]);
  });

  it('emits point for the Clicker layout, at the aim', async () => {
    const tuning = { ...DEFAULT_TUNING, smoothing: 0 };
    const { pad, phone } = await paired(CLICKER);
    const point = record(pad, 'point');
    phone.sendFrame(neutralGhostFrame(CLICKER_LAYOUT, tuning, 0, 0));
    const aim = { ...NO_GHOST_INPUT, aim: { x: 0.8, y: 0.3 } };
    phone.sendFrame(ghostFrame(ghostSent(freshGhost()), aim, CLICKER_LAYOUT, tuning, 16));
    await settle();
    expect(point[0]).toEqual({ x: 0.5, y: 0.5, onScreen: true, t: 0 });
    expect(point[1]?.x).toBeCloseTo(0.8, 9);
    expect(point[1]?.y).toBeCloseTo(0.3, 9);
    expect(point[1]?.onScreen).toBe(true);
  });

  it('emits shake only when the layout names it', async () => {
    const { pad, phone } = await paired({ ...RIDE, layout: { ...RIDE_LAYOUT, gestures: ['tilt', 'shake'] } });
    const shake = record(pad, 'shake');
    phone.sendFrame(frameAt(0));
    phone.sendFrame(frameAt(1, { ax: 21 }));
    await settle();
    expect(shake).toEqual([{ strength: 0.5, t: 16 }]);
  });

  it('emits zone events as the phone reports them', async () => {
    const { pad, phone } = await paired(CLICKER);
    const zone = record(pad, 'zone');
    phone.sendZone('next', 'tap', 10);
    phone.sendZone('spotlight', 'down', 20);
    phone.sendZone('spotlight', 'down', 25);
    phone.sendZone('spotlight', 'up', 30);
    phone.sendZone('nobody', 'tap', 40);
    await settle();
    expect(zone).toEqual([
      { id: 'next', phase: 'tap', t: 10 },
      { id: 'spotlight', phase: 'down', t: 20 },
      { id: 'spotlight', phase: 'up', t: 30 },
    ]);
  });

  it('drops motion frames that arrive out of order or twice', async () => {
    const { pad, phone } = await paired();
    const raw = record(pad, 'raw');
    for (const seq of [0, 1, 5, 3, 5, 4, 6]) phone.sendFrame(frameAt(seq));
    await settle();
    expect(raw.map((frame) => frame.seq)).toEqual([0, 1, 5, 6]);
  });

  it('on() returns an unsubscribe that stops just that handler', async () => {
    const { pad, phone } = await paired();
    const kept = record(pad, 'zone');
    const dropped: string[] = [];
    const off = pad.on('zone', (zone) => dropped.push(zone.id));
    phone.sendZone('gas', 'down', 1);
    await settle();
    off();
    phone.sendZone('gas', 'up', 2);
    await settle();
    expect(dropped).toEqual(['gas']);
    expect(kept.map((zone) => zone.phase)).toEqual(['down', 'up']);
  });

  it('a handler that throws costs one warning and nothing else', async () => {
    const { t, pad, phone } = await paired();
    pad.on('zone', () => {
      throw new Error('app bug');
    });
    const zone = record(pad, 'zone');
    phone.sendZone('gas', 'down', 1);
    await settle();
    expect(zone.length).toBe(1);
    expect(t.warnings).toEqual(['[planchette] a "zone" handler threw']);
    expect(pad.status).toBe('connected');
  });

  it('ignores text that is not a message', async () => {
    const { pad, phoneEnd } = await paired();
    const raw = record(pad, 'raw');
    phoneEnd.send('not json');
    phoneEnd.send('{"k":"motion","frame":{"seq":"1"}}');
    phoneEnd.send(encode({ k: 'motion', frame: frameAt(0) }));
    await settle();
    expect(raw.length).toBe(1);
    expect(pad.status).toBe('connected');
  });
});

describe('connect(): pad methods', () => {
  it('display() sends only what changed, and layout() replaces what the phone shows', async () => {
    const { pad, phone, phoneEnd } = await paired();
    const patches: unknown[] = [];
    phoneEnd.onMessage((data) => {
      const result = decode(data);
      if (result.ok && result.msg.k === 'display') patches.push(result.msg.patch);
    });
    pad.display({ speed: 88, status: 'Riding' });
    pad.display({ speed: 88, status: 'Braking' });
    pad.display({ speed: 88 });
    await settle();
    expect(patches).toEqual([{ speed: 88, status: 'Riding' }, { status: 'Braking' }]);
    expect(phone.shown).toEqual({ speed: 88, status: 'Braking' });

    pad.layout(CLICKER_LAYOUT);
    await settle();
    expect(phone.layout).toEqual(CLICKER_LAYOUT);
  });

  it('vibrate() reaches a phone that can vibrate', async () => {
    const buzzes: Array<number | number[]> = [];
    const { pad } = await paired(RIDE, { vibrate: true, motion: true }, { onVibrate: (p) => buzzes.push(p) });
    pad.vibrate(30);
    pad.vibrate([10, 20, 10]);
    await settle();
    expect(buzzes).toEqual([30, [10, 20, 10]]);
  });

  it('vibrate() is a silent no-op when the phone said it cannot vibrate', async () => {
    const { t, pad, phoneEnd } = await paired(RIDE, { vibrate: false, motion: true });
    const kinds: string[] = [];
    phoneEnd.onMessage((data) => {
      const result = decode(data);
      if (result.ok) kinds.push(result.msg.k);
    });
    pad.vibrate(30);
    pad.display({ speed: 1 });
    await settle();
    expect(kinds).toEqual(['display']);
    expect(t.warnings).toEqual([]);
  });

  it('recenter() makes the present pose neutral', async () => {
    const { pad, phone } = await paired();
    const tilt = record(pad, 'tilt');
    const RAD = Math.PI / 180;
    const wheel = (seq: number, deg: number) => frameAt(seq, { up: [Math.cos(deg * RAD), Math.sin(deg * RAD), 0] });
    phone.sendFrame(wheel(0, 0));
    phone.sendFrame(wheel(1, 30));
    await settle();
    expect(tilt[1]?.steer).toBeGreaterThan(0.7);
    pad.recenter();
    phone.sendFrame(wheel(2, 30));
    await settle();
    expect(tilt[2]?.steer).toBe(0);
  });

  it('close() says bye, stops every event and takes the UI away', async () => {
    let phoneClosed = false;
    const { t, pad, phone, phoneEnd } = await paired(RIDE, undefined, { onClose: () => (phoneClosed = true) });
    const status = record(pad, 'status');
    const zone = record(pad, 'zone');
    const raw = record(pad, 'raw');

    pad.close();
    expect(status).toEqual(['closed']);
    expect(pad.status).toBe('closed');

    phoneEnd.send(encode({ k: 'zone', id: 'gas', phase: 'down', t: 1 }));
    phoneEnd.send(encode({ k: 'motion', frame: frameAt(0) }));
    await settle();
    await t.clock.advance(60000);

    expect(phoneClosed).toBe(true);
    expect(phone.closed).toBe(true);
    expect(zone).toEqual([]);
    expect(raw).toEqual([]);
    expect(status).toEqual(['closed']);
    expect(t.ui.calls).toEqual(['pairing', 'connected:phone', 'remove']);
    expect(t.clock.pending()).toBe(0);

    // Every method is safe to call on a closed pad.
    pad.display({ speed: 3 });
    pad.vibrate(10);
    pad.layout(CLICKER_LAYOUT);
    pad.recenter();
    pad.close();
    expect(pad.on('status', () => {})).toBeTypeOf('function');
    expect(t.warnings).toEqual([]);
  });

  it('close() lets go of zones that were held', async () => {
    const { pad, phone } = await paired();
    const zone = record(pad, 'zone');
    phone.sendZone('gas', 'down', 7);
    await settle();
    pad.close();
    expect(zone).toEqual([
      { id: 'gas', phase: 'down', t: 7 },
      { id: 'gas', phase: 'up', t: 7 },
    ]);
  });
});

describe('connect(): ghost phone', () => {
  it('the ghost button pairs a virtual pad through the loopback transport', async () => {
    const t = testEnv();
    const pending = openPad(RIDE, t.env);
    await settle();
    const waiting = t.hosts.last();
    t.ui.actions?.onVirtual();
    await settle();
    const pad = await pending;
    expect(pad.kind).toBe('virtual');
    expect(pad.status).toBe('connected');
    expect(t.ui.calls).toEqual(['pairing', 'connected:virtual']);
    // The host() that waited for a real phone was cancelled.
    expect(waiting.cancelled).toBe(true);
  });

  it('virtual: false does not offer the ghost phone and the button does nothing', async () => {
    const t = testEnv();
    let resolved = false;
    void openPad({ ...RIDE, virtual: false }, t.env).then(() => (resolved = true));
    await settle();
    expect(t.ui.views[0]?.virtual).toBe(false);
    t.ui.actions?.onVirtual();
    await settle();
    expect(resolved).toBe(false);
    expect(t.ui.calls).toEqual(['pairing']);
  });

  it('a ghost phone that goes away is not waited for', async () => {
    const t = testEnv();
    let ghostChannelClose: () => void = () => {};
    const pending = openPad(RIDE, {
      ...t.env,
      startGhost: (start) => {
        void joinGhost(start.transport, start.room).then((client) => {
          ghostChannelClose = () => client.close();
        });
        return { neutralFrame: () => frameAt(0), stop: () => {} };
      },
    });
    await settle();
    t.ui.actions?.onVirtual();
    await settle();
    const pad = await pending;
    const status = record(pad, 'status');
    ghostChannelClose();
    await settle();
    expect(status).toEqual(['reconnecting', 'closed']);
    expect(t.ui.calls).toEqual(['pairing', 'connected:virtual', 'gave-up']);
  });
});

describe('connect(): the same mount again', () => {
  it('leaves a connected pad alone', async () => {
    const { t, pad } = await paired();
    const mount = {};
    const pads = new WeakMap<object, Pad>([[mount, pad]]);

    retireGaveUp(mount, pads);
    expect(t.ui.calls).not.toContain('remove');
    expect(pads.get(mount)).toBe(pad);
    expect(pad.status).toBe('connected');
  });

  it('a second connect() after close() pairs and gets events (the Clicker reopens decks)', async () => {
    const first = await paired();
    const mount = {};
    const pads = new WeakMap<object, Pad>([[mount, first.pad]]);
    first.pad.close();
    expect(first.t.ui.calls.filter((call) => call === 'remove').length).toBe(1);
    expect(first.t.clock.pending()).toBe(0);

    // What connect() does next on the same mount: the closed pad is forgotten, and
    // closing it a second time does nothing.
    retireGaveUp(mount, pads);
    expect(pads.has(mount)).toBe(false);
    expect(first.t.ui.calls.filter((call) => call === 'remove').length).toBe(1);

    const second = await paired();
    expect(second.pad).not.toBe(first.pad);
    expect(second.pad.status).toBe('connected');
    const zones = record(second.pad, 'zone');
    const firstZones = record(first.pad, 'zone');
    second.phone.sendZone('gas', 'down', 1);
    await settle();
    expect(zones.length).toBe(1);
    expect(firstZones).toEqual([]);
  });

  it('retires only a pad whose status is closed', async () => {
    const { t, pad, phone } = await paired();
    const mount = {};
    const pads = new WeakMap<object, Pad>([[mount, pad]]);
    phone.close();
    await settle();
    retireGaveUp(mount, pads);
    expect(pad.status).toBe('reconnecting');
    expect(t.ui.calls).not.toContain('remove');

    await t.clock.advance(20000);
    expect(pad.status).toBe('closed');
    retireGaveUp(mount, pads);
    expect(t.ui.calls.at(-1)).toBe('remove');
    expect(pads.has(mount)).toBe(false);
    // The Scan again button of the retired pad does nothing now.
    t.ui.actions?.onRescan();
    await settle();
    expect(t.ui.calls.at(-1)).toBe('remove');
  });

  it('connect() without a page still returns a promise and needs no DOM', async () => {
    const bad = { app: 'x' } as unknown as ConnectOptions;
    await expect(connect(bad)).rejects.toThrow('[planchette]');
    await expect(connect(null as unknown as ConnectOptions)).rejects.toThrow('[planchette]');
  });
});

describe('connect(): reconnect and liveness', () => {
  async function dropped(options: ConnectOptions = RIDE) {
    const ctx = await paired(options);
    const status = record(ctx.pad, 'status');
    const hostsBefore = ctx.t.hosts.calls.length;
    const droppedAt = ctx.t.clock.now();
    ctx.phone.close();
    await settle();
    return { ...ctx, status, hostsBefore, droppedAt };
  }

  it('tries again 1 s, 3 s and 7 s after the drop, on the same room code, then gives up at 20 s', async () => {
    const { t, pad, status, hostsBefore } = await dropped();
    expect(status).toEqual(['reconnecting']);
    expect(pad.status).toBe('reconnecting');
    expect(t.ui.calls).toEqual(['pairing', 'connected:phone', 'reconnecting']);

    const room = t.ui.views[0]?.room;
    for (let step = 0; step < 40; step++) {
      await t.clock.advance(500);
      const call = t.hosts.last();
      // Every attempt fails at once, as when the broker is down.
      if (t.hosts.calls.length > hostsBefore && !call.cancelled) call.fail('broker-unreachable');
      await settle();
    }

    const attempts = t.hosts.calls.slice(hostsBefore);
    expect(attempts.map((call) => call.at)).toEqual([1000, 3000, 7000, 11000, 15000, 19000]);
    expect(attempts.every((call) => call.room === room)).toBe(true);
    // A new transport object for every attempt: a closed one stays closed.
    expect(new Set(attempts.map((call) => call.transport)).size).toBe(attempts.length);
    expect(status).toEqual(['reconnecting', 'closed']);
    expect(pad.status).toBe('closed');
    expect(t.ui.calls).toEqual(['pairing', 'connected:phone', 'reconnecting', 'gave-up']);
    expect(t.ui.views.length).toBe(1);
    expect(t.clock.pending()).toBe(0);
  });

  it('a host() that keeps waiting is left alone, and is cancelled when the screen gives up', async () => {
    const { t, status, hostsBefore } = await dropped();
    await t.clock.advance(19999);
    expect(t.hosts.calls.length).toBe(hostsBefore + 1);
    expect(t.hosts.last().at).toBe(1000);
    expect(status).toEqual(['reconnecting']);
    await t.clock.advance(1);
    expect(status).toEqual(['reconnecting', 'closed']);
    expect(t.hosts.last().cancelled).toBe(true);
  });

  it('a taken code after a drop is retried, not replaced', async () => {
    const { t, hostsBefore } = await dropped();
    const room = t.ui.views[0]?.room;
    await t.clock.advance(1000);
    t.hosts.last().fail('unavailable-id');
    await t.clock.advance(2000);
    expect(t.hosts.calls.slice(hostsBefore).map((call) => call.room)).toEqual([room, room]);
    expect(t.ui.views.length).toBe(1);
  });

  it('a phone that comes back gets the layout and the display values again, and the wait ends', async () => {
    const { t, pad, status } = await dropped();
    pad.display({ speed: 42, status: 'Riding' });
    await t.clock.advance(1000);
    const { phone } = await phoneArrives(t);
    expect(status).toEqual(['reconnecting', 'connected']);
    expect(phone.layout).toEqual(RIDE_LAYOUT);
    expect(phone.shown).toEqual({ speed: 42, status: 'Riding' });
    expect(t.ui.calls).toEqual(['pairing', 'connected:phone', 'reconnecting', 'connected:phone']);

    // Its frame numbers start again from 0 and are accepted.
    const raw = record(pad, 'raw');
    phone.sendFrame(frameAt(0));
    await settle();
    expect(raw.length).toBe(1);

    await t.clock.advance(30000);
    expect(status).toEqual(['reconnecting', 'connected']);
    expect(t.ui.calls).not.toContain('gave-up');
  });

  it('a drop lets go of held zones', async () => {
    const { pad, phone } = await paired();
    const zone = record(pad, 'zone');
    phone.sendZone('gas', 'down', 50);
    await settle();
    phone.close();
    await settle();
    expect(zone).toEqual([
      { id: 'gas', phase: 'down', t: 50 },
      { id: 'gas', phase: 'up', t: 50 },
    ]);
  });

  it('after giving up, Scan again starts a new pairing with a new code', async () => {
    const { t, pad, status } = await dropped();
    await t.clock.advance(20000);
    expect(t.ui.calls.at(-1)).toBe('gave-up');
    t.ui.actions?.onRescan();
    await settle();
    expect(t.ui.calls.at(-1)).toBe('pairing');
    expect(t.ui.views[1]?.room).not.toBe(t.ui.views[0]?.room);
    expect(t.hosts.last().room).toBe(t.ui.views[1]?.room);
    await phoneArrives(t);
    expect(status).toEqual(['reconnecting', 'closed', 'connected']);
    expect(pad.kind).toBe('phone');
  });

  it('after giving up, the ghost button brings a virtual pad', async () => {
    const { t, pad, status } = await dropped();
    await t.clock.advance(20000);
    t.ui.actions?.onVirtual();
    await settle();
    expect(status).toEqual(['reconnecting', 'closed', 'connected']);
    expect(pad.kind).toBe('virtual');
    expect(t.ui.calls.at(-1)).toBe('connected:virtual');
  });

  it('pings every 2 s and hangs up on a phone that stops answering', async () => {
    const t = testEnv();
    const pending = openPad(RIDE, t.env);
    await settle();
    const [screenEnd, phoneEnd] = loopbackPair();
    t.hosts.last().open(screenEnd);
    let answering = true;
    let phoneSawClose = false;
    const pings: number[] = [];
    phoneEnd.onMessage((data) => {
      const result = decode(data);
      if (!result.ok || result.msg.k !== 'ping') return;
      pings.push(t.clock.now());
      if (answering) phoneEnd.send(encode({ k: 'pong', t: result.msg.t }));
    });
    phoneEnd.onClose(() => (phoneSawClose = true));
    phoneEnd.send(encode({ k: 'hello', v: 1, caps: { vibrate: true, motion: true } }));
    const pad = await pending;
    const status = record(pad, 'status');

    await t.clock.advance(6000);
    expect(pings).toEqual([2000, 4000, 6000]);
    expect(status).toEqual([]);

    // The phone falls asleep: the channel stays open but nothing comes back.
    answering = false;
    await t.clock.advance(6000);
    expect(status).toEqual([]);
    await t.clock.advance(2000);
    expect(status).toEqual(['reconnecting']);
    expect(phoneSawClose).toBe(true);
    expect(t.ui.calls.at(-1)).toBe('reconnecting');
  });

  it('never hangs up on a phone page that has not learned to answer pings', async () => {
    const t = testEnv();
    const pending = openPad(RIDE, t.env);
    await settle();
    const [screenEnd, phoneEnd] = loopbackPair();
    t.hosts.last().open(screenEnd);
    phoneEnd.onMessage(() => {});
    phoneEnd.send(encode({ k: 'hello', v: 1, caps: { vibrate: false, motion: true } }));
    const pad = await pending;
    await t.clock.advance(60000);
    expect(pad.status).toBe('connected');
  });

  it('tells a phone with another protocol version why it cannot join', async () => {
    const t = testEnv();
    void openPad(RIDE, t.env);
    await settle();
    const [screenEnd, phoneEnd] = loopbackPair();
    t.hosts.last().open(screenEnd);
    const got: string[] = [];
    phoneEnd.onMessage((data) => got.push(data));
    phoneEnd.send(JSON.stringify({ k: 'hello', v: 2, caps: { vibrate: true, motion: true } }));
    await settle();
    expect(got.map((data) => decode(data))).toEqual([{ ok: true, msg: { k: 'bye', reason: 'wrong-version' } }]);
    expect(t.ui.calls).toEqual(['pairing']);
  });

  it('shows the words from the voice table', () => {
    expect(COPY.dropped).toContain('calling them back');
    expect(COPY.gaveUp.startsWith('No answer from the other side.')).toBe(true);
  });

  it('reports status through Pad.status at every stage', async () => {
    const { t, pad } = await dropped();
    const seen: PadStatus[] = [pad.status];
    await t.clock.advance(20000);
    seen.push(pad.status);
    pad.close();
    seen.push(pad.status);
    expect(seen).toEqual(['reconnecting', 'closed', 'closed']);
  });
});
