import { describe, expect, it } from 'vitest';
import { decode, encode, type Message } from '../../kit/src/protocol';
import { upVector } from '../../kit/src/sensors/up-vector';
import { loopbackPair, loopbackTransport } from '../../kit/src/transport';
import { DEFAULT_TUNING, type MotionFrame, type PadEvents, type PadLayout } from '../../kit/src/types';
import { freshPipeline, pipelineStep, type PipelineState } from '../../kit/src/screen/pipeline';
import { CLICKER_LAYOUT, RIDE_LAYOUT, settle } from '../../kit/src/screen/testing';
import { GHOST_CAPS, ghostOnChannel, headlessGhost, joinGhost } from '../../kit/src/screen/virtual-client';
import {
  GHOST_RAMP_MS,
  NO_GHOST_INPUT,
  freshGhost,
  ghostFrame,
  ghostHints,
  ghostSent,
  ghostStep,
  hintsLeft,
  keyForZone,
  longestPiece,
  neutralGhostFrame,
  zoneForKey,
  type GhostControl,
  type GhostInput,
  type GhostState,
} from '../../kit/src/screen/virtual-model';

const RAW = { ...DEFAULT_TUNING, smoothing: 0 };
const RIGHT: GhostInput = { ...NO_GHOST_INPUT, right: true };
const LEFT: GhostInput = { ...NO_GHOST_INPUT, left: true };

/** Run the ghost phone the way virtual-phone.ts does: neutral frame first, then one frame per step. */
function drive(layout: PadLayout, inputs: GhostInput[], dtMs = 16) {
  let ghost: GhostState = freshGhost();
  let pipeline: PipelineState = freshPipeline(layout);
  const frames: MotionFrame[] = [];
  const tilt: PadEvents['tilt'][] = [];
  const point: PadEvents['point'][] = [];
  const shake: PadEvents['shake'][] = [];
  const send = (frame: MotionFrame): void => {
    frames.push(frame);
    const [next, events] = pipelineStep(pipeline, frame, layout, RAW);
    pipeline = next;
    for (const e of events) {
      if (e.event === 'tilt') tilt.push(e.payload);
      else if (e.event === 'point') point.push(e.payload);
      else shake.push(e.payload);
    }
  };
  send(neutralGhostFrame(layout, RAW, ghost.seq, 0));
  ghost = ghostSent(ghost);
  inputs.forEach((input, index) => {
    ghost = ghostStep(ghost, input, dtMs, RAW);
    send(ghostFrame(ghost, input, layout, RAW, (index + 1) * dtMs));
    ghost = ghostSent(ghost);
  });
  return { frames, tilt, point, shake, ghost };
}

const repeat = (input: GhostInput, times: number): GhostInput[] => Array.from({ length: times }, () => input);

describe('ghost phone model: Last Ride (landscape, tilt)', () => {
  it('rests at steer 0', () => {
    const { tilt } = drive(RIDE_LAYOUT, repeat(NO_GHOST_INPUT, 5));
    expect(tilt.every((event) => event.steer === 0 && event.pitch === 0)).toBe(true);
  });

  it('Right ramps to full lock in about 160 ms and letting go comes back to 0', () => {
    const { tilt } = drive(RIDE_LAYOUT, [...repeat(RIGHT, 12), ...repeat(NO_GHOST_INPUT, 12)]);
    const steers = tilt.map((event) => event.steer);
    // Rising, never negative, full lock within 12 frames of 16 ms.
    for (let i = 1; i <= 12; i++) expect(steers[i]!).toBeGreaterThanOrEqual(steers[i - 1]!);
    expect(steers[5]).toBeGreaterThan(0.3);
    expect(steers[5]).toBeLessThan(1);
    expect(steers[12]).toBe(1);
    expect(steers[steers.length - 1]).toBe(0);
    expect(GHOST_RAMP_MS).toBe(160);
  });

  it('Left is the mirror image, and both keys together hold the centre', () => {
    const left = drive(RIDE_LAYOUT, repeat(LEFT, 12)).tilt.map((event) => event.steer);
    const right = drive(RIDE_LAYOUT, repeat(RIGHT, 12)).tilt.map((event) => event.steer);
    expect(left.map((steer) => 0 - steer)).toEqual(right);
    expect(left[left.length - 1]).toBe(-1);
    const both = drive(RIDE_LAYOUT, repeat({ ...NO_GHOST_INPUT, left: true, right: true }, 6)).tilt;
    expect(both.every((event) => event.steer === 0)).toBe(true);
  });

  it('holds a proper landscape pose, top edge clearly to the left, at every angle', () => {
    const { frames } = drive(RIDE_LAYOUT, [...repeat(RIGHT, 14), ...repeat(LEFT, 28)]);
    for (const frame of frames) {
      expect(frame.up[0]).toBeGreaterThan(0.5);
      expect(Math.abs(frame.up[2])).toBeLessThan(1e-9);
    }
  });

  it('numbers its frames 0, 1, 2 and keeps up in step with beta and gamma', () => {
    const { frames } = drive(RIDE_LAYOUT, repeat(RIGHT, 6));
    expect(frames.map((frame) => frame.seq)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    for (const frame of frames) {
      const up = upVector(frame.beta, frame.gamma);
      for (const i of [0, 1, 2] as const) expect(frame.up[i]).toBeCloseTo(up[i], 12);
    }
  });
});

describe('ghost phone model: Clicker (portrait, point)', () => {
  it('puts the dot under the mouse', () => {
    const aims = [
      { x: 0.5, y: 0.5 },
      { x: 0.1, y: 0.9 },
      { x: 0.99, y: 0.02 },
    ];
    const { point } = drive(CLICKER_LAYOUT, aims.map((aim) => ({ ...NO_GHOST_INPUT, aim })));
    expect(point[0]).toEqual({ x: 0.5, y: 0.5, onScreen: true, t: 0 });
    aims.forEach((aim, index) => {
      expect(point[index + 1]?.x).toBeCloseTo(aim.x, 9);
      expect(point[index + 1]?.y).toBeCloseTo(aim.y, 9);
      expect(point[index + 1]?.onScreen).toBe(true);
    });
  });

  it('reports off screen when the mouse leaves the mount, with the dot held at the edge', () => {
    const { point } = drive(CLICKER_LAYOUT, [{ ...NO_GHOST_INPUT, aim: { x: 1.2, y: -0.3 } }]);
    expect(point[1]).toEqual({ x: 1, y: 0, onScreen: false, t: 16 });
  });

  it('sends no tilt or shake for a layout that does not name them', () => {
    const { tilt, shake } = drive(CLICKER_LAYOUT, [{ ...RIGHT, shake: true }]);
    expect(tilt).toEqual([]);
    expect(shake).toEqual([]);
  });
});

describe('ghost phone model: shake and keys', () => {
  it('Space gives one shake at full strength', () => {
    const layout: PadLayout = { ...RIDE_LAYOUT, gestures: ['tilt', 'shake'] };
    const { shake, frames } = drive(layout, [{ ...NO_GHOST_INPUT, shake: true }, NO_GHOST_INPUT]);
    expect(shake).toEqual([{ strength: 0.75, t: 16 }]);
    expect(frames[2]?.ax).toBe(0);
  });

  it('number keys map to zones in layout order', () => {
    expect(zoneForKey(RIDE_LAYOUT, '1')?.id).toBe('brake');
    expect(zoneForKey(RIDE_LAYOUT, '2')?.id).toBe('gas');
    expect(zoneForKey(RIDE_LAYOUT, '3')).toBeNull();
    expect(zoneForKey(RIDE_LAYOUT, '0')).toBeNull();
    expect(zoneForKey(RIDE_LAYOUT, 'a')).toBeNull();
    expect(CLICKER_LAYOUT.zones.map((_, index) => keyForZone(CLICKER_LAYOUT, index))).toEqual(['1', '2', '3', '4', '5']);
    expect(keyForZone(CLICKER_LAYOUT, 5)).toBeNull();
    expect(keyForZone(CLICKER_LAYOUT, -1)).toBeNull();
  });

  it('lists the keys each layout listens to', () => {
    expect(ghostHints(RIDE_LAYOUT)).toEqual([{ id: 'steer', keys: ['←', '→'], does: 'steer' }]);
    expect(ghostHints(CLICKER_LAYOUT)).toEqual([{ id: 'aim', keys: [], does: 'Mouse aims' }]);
    expect(ghostHints({ ...RIDE_LAYOUT, gestures: ['shake'] })).toEqual([{ id: 'shake', keys: ['Space'], does: 'shake' }]);
  });

  it('drops a hint from the card once its control has been used (kit-screen 11.13)', () => {
    const all = ghostHints({ ...RIDE_LAYOUT, gestures: ['tilt', 'point', 'shake'] });
    expect(all.map((hint) => hint.id)).toEqual(['steer', 'aim', 'shake']);
    expect(hintsLeft(all, new Set())).toEqual(all);
    expect(hintsLeft(all, new Set<GhostControl>(['steer'])).map((hint) => hint.id)).toEqual(['aim', 'shake']);
    expect(hintsLeft(all, new Set<GhostControl>(['shake', 'steer', 'aim']))).toEqual([]);
    // Using a control the layout does not have changes nothing.
    expect(hintsLeft(ghostHints(RIDE_LAYOUT), new Set<GhostControl>(['aim']))).toEqual(ghostHints(RIDE_LAYOUT));
  });

  it('measures a zone label by its longest piece: it may wrap at a space and after a hyphen', () => {
    expect(longestPiece('Spotlight')).toBe(9);
    expect(longestPiece('Re-centre')).toBe(6);
    expect(longestPiece('Next slide')).toBe(5);
    expect(longestPiece('Gas')).toBe(3);
    expect(longestPiece('')).toBe(1);
    expect(longestPiece('  ')).toBe(1);
    // Every zone label of both apps has a piece that fits its zone at 12 px or more.
    for (const zone of [...RIDE_LAYOUT.zones, ...CLICKER_LAYOUT.zones]) {
      expect(longestPiece(zone.label)).toBeLessThanOrEqual(9);
    }
  });

  it('survives numbers that are not numbers', () => {
    const state = ghostStep(freshGhost(), RIGHT, Number.NaN, { ...RAW, steerMaxDeg: Number.NaN });
    expect(state.steerDeg).toBe(0);
    const frame = ghostFrame(state, { ...NO_GHOST_INPUT, aim: { x: Number.NaN, y: Infinity } }, CLICKER_LAYOUT, RAW, Number.NaN);
    expect(Object.values(frame).flat().every(Number.isFinite)).toBe(true);
  });
});

describe('ghost phone client', () => {
  function wired(caps = GHOST_CAPS) {
    const [screenEnd, phoneEnd] = loopbackPair();
    const fromPhone: Message[] = [];
    screenEnd.onMessage((data) => {
      const result = decode(data);
      if (result.ok) fromPhone.push(result.msg);
    });
    const log: string[] = [];
    const client = ghostOnChannel(
      phoneEnd,
      {
        onLayout: (layout, app) => log.push(`layout ${layout.orientation} ${app}`),
        onDisplay: (shown) => log.push(`display ${JSON.stringify(shown)}`),
        onVibrate: (pattern) => log.push(`vibrate ${JSON.stringify(pattern)}`),
        onClose: () => log.push('close'),
      },
      caps,
    );
    return { screenEnd, client, fromPhone, log };
  }

  it('says hello at once, with its caps', async () => {
    const { fromPhone } = wired();
    await settle();
    expect(fromPhone).toEqual([{ k: 'hello', v: 1, caps: { vibrate: true, motion: true } }]);
  });

  it('takes welcome, layout and display, and answers ping with pong', async () => {
    const { screenEnd, client, fromPhone, log } = wired();
    screenEnd.send(encode({ k: 'welcome', v: 1, app: 'Last Ride', layout: RIDE_LAYOUT }));
    screenEnd.send(encode({ k: 'display', patch: { speed: 1 } }));
    screenEnd.send(encode({ k: 'display', patch: { status: 'Go' } }));
    screenEnd.send(encode({ k: 'ping', t: 77 }));
    screenEnd.send(encode({ k: 'vibrate', pattern: [5, 5] }));
    screenEnd.send('junk');
    await settle();
    expect(client.app).toBe('Last Ride');
    expect(client.layout).toEqual(RIDE_LAYOUT);
    expect(client.shown).toEqual({ speed: 1, status: 'Go' });
    expect(fromPhone[1]).toEqual({ k: 'pong', t: 77 });
    expect(log).toEqual(['layout landscape Last Ride', 'display {"speed":1}', 'display {"speed":1,"status":"Go"}', 'vibrate [5,5]']);

    screenEnd.send(encode({ k: 'layout', layout: CLICKER_LAYOUT }));
    await settle();
    expect(client.layout).toEqual(CLICKER_LAYOUT);
    expect(client.shown).toEqual({});
  });

  it('sends motion and zone messages the protocol reads', async () => {
    const { client, fromPhone } = wired();
    const frame = neutralGhostFrame(RIDE_LAYOUT, RAW, 0, 5);
    client.sendFrame(frame);
    client.sendZone('gas', 'down', 6);
    await settle();
    expect(fromPhone.slice(1)).toEqual([
      { k: 'motion', frame },
      { k: 'zone', id: 'gas', phase: 'down', t: 6 },
    ]);
  });

  it('closes on bye and sends nothing afterwards', async () => {
    const { screenEnd, client, fromPhone, log } = wired();
    screenEnd.send(encode({ k: 'bye' }));
    await settle();
    expect(client.closed).toBe(true);
    expect(log).toEqual(['close']);
    client.sendZone('gas', 'down', 1);
    client.close();
    await settle();
    expect(fromPhone.length).toBe(1);
    expect(log).toEqual(['close']);
  });

  it('a phone without the vibrate cap does not buzz', async () => {
    const { screenEnd, log } = wired({ vibrate: false, motion: true });
    screenEnd.send(encode({ k: 'vibrate', pattern: 40 }));
    await settle();
    expect(log).toEqual([]);
  });

  it('joinGhost rejects when nobody hosts the room', async () => {
    await expect(joinGhost(loopbackTransport(), 'GHOST')).rejects.toMatchObject({ code: 'peer-unavailable' });
  });

  it('the headless ghost joins, says hello and can be stopped', async () => {
    const transport = loopbackTransport();
    const hosted = transport.host('GHOST');
    const ghost = headlessGhost({ transport, room: 'GHOST', layout: RIDE_LAYOUT, tuning: RAW });
    const screenEnd = await hosted;
    const got: Message[] = [];
    let closed = false;
    screenEnd.onMessage((data) => {
      const result = decode(data);
      if (result.ok) got.push(result.msg);
    });
    screenEnd.onClose(() => (closed = true));
    await settle();
    expect(got).toEqual([{ k: 'hello', v: 1, caps: GHOST_CAPS }]);
    expect(ghost.neutralFrame()).toEqual(neutralGhostFrame(RIDE_LAYOUT, RAW, 0, 0));
    ghost.stop();
    await settle();
    expect(closed).toBe(true);
  });
});
