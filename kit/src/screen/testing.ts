// Test doubles for the screen side: a clock moved by hand, a UI that writes down what it
// was asked to show, and transports whose host() calls the test settles itself.
// Only tests import this file. It is not part of the kit and index.ts does not export it.

import type { Channel, MotionFrame, PadLayout, Transport } from '../types';
import type { Clock, PairingView, ScreenActions, ScreenEnv, ScreenUi } from './connect';
import { loopbackTransport } from './deps';
import { headlessGhost } from './virtual-client';

/** Let every waiting promise callback and queued microtask run. */
export async function settle(turns = 40): Promise<void> {
  for (let i = 0; i < turns; i++) await Promise.resolve();
}

export interface FakeClock extends Clock {
  /** Timers set and not yet run or cleared. */
  pending(): number;
  /** Move time forward, running each timer at its own time and settling after each. */
  advance(ms: number): Promise<void>;
}

export function fakeClock(start = 0): FakeClock {
  let now = start;
  let nextId = 1;
  const timers = new Map<number, { at: number; fn: () => void }>();

  function nextDue(limit: number): [number, { at: number; fn: () => void }] | null {
    let best: [number, { at: number; fn: () => void }] | null = null;
    for (const entry of timers) {
      if (entry[1].at <= limit && (best === null || entry[1].at < best[1].at)) best = entry;
    }
    return best;
  }

  return {
    now: () => now,
    setTimeout(fn, ms) {
      const id = nextId++;
      timers.set(id, { at: now + Math.max(0, ms), fn });
      return id;
    },
    clearTimeout(id) {
      if (typeof id === 'number') timers.delete(id);
    },
    pending: () => timers.size,
    async advance(ms) {
      const end = now + ms;
      await settle();
      for (let due = nextDue(end); due !== null; due = nextDue(end)) {
        timers.delete(due[0]);
        now = Math.max(now, due[1].at);
        due[1].fn();
        await settle();
      }
      now = end;
    },
  };
}

export interface UiRecorder {
  ui: ScreenUi;
  /** One word per call, in order: 'pairing', 'connected:phone', 'reconnecting', 'gave-up', 'remove'. */
  calls: string[];
  views: PairingView[];
  /** The buttons. Null until the driver calls bind(). */
  actions: ScreenActions | null;
}

export function recordingUi(): UiRecorder {
  const recorder: UiRecorder = {
    calls: [],
    views: [],
    actions: null,
    ui: {
      bind(actions) {
        recorder.actions = actions;
      },
      pairing(view) {
        recorder.calls.push('pairing');
        recorder.views.push(view);
      },
      connected(kind) {
        recorder.calls.push(`connected:${kind}`);
      },
      reconnecting() {
        recorder.calls.push('reconnecting');
      },
      gaveUp() {
        recorder.calls.push('gave-up');
      },
      remove() {
        recorder.calls.push('remove');
      },
    },
  };
  return recorder;
}

/** One host() call on a scripted transport. The test decides how it ends. */
export interface HostCall {
  room: string;
  /** Clock time of the call. */
  at: number;
  /** Which transport object it was made on, counted from 0. */
  transport: number;
  open(channel: Channel): void;
  fail(code: string): void;
  /** The transport was closed while this call was still waiting. */
  cancelled: boolean;
}

export interface HostLog {
  /** Makes a new scripted transport. Give it to ScreenEnv.makeTransport. */
  make(): Transport;
  calls: HostCall[];
  /** How many transports were made. */
  made: number;
  /** The newest host() call. */
  last(): HostCall;
}

export function hostLog(clock: Pick<Clock, 'now'>): HostLog {
  const log: HostLog = {
    calls: [],
    made: 0,
    last() {
      const call = log.calls[log.calls.length - 1];
      if (!call) throw new Error('no host() call yet');
      return call;
    },
    make() {
      const index = log.made++;
      let closed = false;
      const waiting = new Set<HostCall>();
      const transport: Transport & { close(): void } = {
        host(room) {
          if (closed) return Promise.reject(Object.assign(new Error('closed'), { code: 'closed' }));
          return new Promise<Channel>((resolve, reject) => {
            const call: HostCall = {
              room,
              at: clock.now(),
              transport: index,
              cancelled: false,
              open(channel) {
                waiting.delete(call);
                resolve(channel);
              },
              fail(code) {
                waiting.delete(call);
                reject(Object.assign(new Error(code), { code }));
              },
            };
            waiting.add(call);
            log.calls.push(call);
          });
        },
        join: () => Promise.reject(Object.assign(new Error('peer-unavailable'), { code: 'peer-unavailable' })),
        close() {
          closed = true;
          for (const call of [...waiting]) {
            call.cancelled = true;
            call.fail('closed');
          }
        },
      };
      return transport;
    },
  };
  return log;
}

export interface TestEnv {
  env: ScreenEnv;
  clock: FakeClock;
  ui: UiRecorder;
  hosts: HostLog;
  warnings: string[];
}

/** A whole ScreenEnv with nothing real in it but the loopback transport for the ghost phone. */
export function testEnv(overrides: Partial<ScreenEnv> = {}): TestEnv {
  const clock = fakeClock();
  const ui = recordingUi();
  const hosts = hostLog(clock);
  const warnings: string[] = [];
  let seed = 7;
  const env: ScreenEnv = {
    clock,
    ui: ui.ui,
    makeTransport: () => hosts.make(),
    makeLoopback: () => loopbackTransport(),
    startGhost: (start) => headlessGhost(start),
    origin: 'https://planchette.test',
    devTabs: false,
    random: () => {
      // Small fixed generator, so room codes are the same on every run.
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    },
    warn: (line) => warnings.push(line),
    ...overrides,
  };
  return { env, clock, ui, hosts, warnings };
}

// --- fixtures ----------------------------------------------------------------

/** The Last Ride layout: landscape, tilt, two hold zones. */
export const RIDE_LAYOUT: PadLayout = {
  orientation: 'landscape',
  gestures: ['tilt'],
  title: 'Last Ride',
  theme: 'ember',
  zones: [
    { id: 'brake', label: 'Brake', area: 'left', mode: 'hold' },
    { id: 'gas', label: 'Gas', area: 'right', mode: 'hold' },
  ],
  display: [
    { id: 'speed', kind: 'number', label: 'Speed' },
    { id: 'lanterns', kind: 'number', label: 'Lanterns' },
    { id: 'status', kind: 'text' },
  ],
};

/** The Clicker layout: portrait, point, tap and hold zones, image and notes read-outs. */
export const CLICKER_LAYOUT: PadLayout = {
  orientation: 'portrait',
  gestures: ['point'],
  title: 'Clicker',
  theme: 'spectral',
  zones: [
    { id: 'prev', label: 'Back', area: 'left', mode: 'tap' },
    { id: 'next', label: 'Next', area: 'right', mode: 'tap' },
    { id: 'spotlight', label: 'Spotlight', area: 'bottom', mode: 'hold' },
    { id: 'ink', label: 'Ink', area: 'top', mode: 'hold' },
    { id: 'recenter', label: 'Recenter', area: 'center', mode: 'tap' },
  ],
  display: [
    { id: 'slide', kind: 'text', label: 'Slide' },
    { id: 'timer', kind: 'text', label: 'Time' },
    { id: 'next', kind: 'image', label: 'Next' },
    { id: 'notes', kind: 'notes' },
  ],
};

/** A frame from a phone lying flat and still, 16 ms after the one before. */
export function frameAt(seq: number, over: Partial<MotionFrame> = {}): MotionFrame {
  return { seq, t: seq * 16, alpha: 0, beta: 0, gamma: 0, ax: 0, ay: 0, az: 0, up: [0, 0, 1], ...over };
}
