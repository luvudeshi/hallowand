// The ghost phone's voice: it joins a room and speaks the phone side of the protocol,
// exactly as the real phone page does. No DOM. The tests use it as their scripted phone.
// Spec: .kiro/specs/kit-screen/ (requirement 9.1, 9.10).

import { PROTOCOL_VERSION, decode, encode, type PhoneCaps } from '../protocol';
import type { Channel, DisplayPatch, MotionFrame, PadLayout, Transport } from '../types';
import type { GhostHandle, GhostStart } from './connect';
import { neutralGhostFrame } from './virtual-model';

export interface GhostClient {
  /** The layout the screen last sent, or null before `welcome`. */
  readonly layout: PadLayout | null;
  /** The app name from `welcome`. */
  readonly app: string | null;
  /** Display values as the screen last sent them, merged. */
  readonly shown: DisplayPatch;
  readonly closed: boolean;
  sendFrame(frame: MotionFrame): void;
  sendZone(id: string, phase: 'down' | 'up' | 'tap', t: number): void;
  close(): void;
}

export interface GhostClientEvents {
  onLayout(layout: PadLayout, app: string | null): void;
  onDisplay(shown: DisplayPatch): void;
  onVibrate(pattern: number | number[]): void;
  /** The screen said bye or the channel closed. */
  onClose(): void;
}

export const GHOST_CAPS: PhoneCaps = { vibrate: true, motion: true };

/** Wrap an open channel as a phone. Sends `hello` at once. */
export function ghostOnChannel(
  channel: Channel,
  events: Partial<GhostClientEvents> = {},
  caps: PhoneCaps = GHOST_CAPS,
): GhostClient {
  let layout: PadLayout | null = null;
  let app: string | null = null;
  let shown: DisplayPatch = {};
  let closed = false;

  const end = (): void => {
    if (closed) return;
    closed = true;
    events.onClose?.();
  };

  channel.onMessage((data) => {
    if (closed) return;
    const result = decode(data);
    if (!result.ok) return;
    const msg = result.msg;
    switch (msg.k) {
      case 'welcome':
        layout = msg.layout;
        app = msg.app;
        shown = {};
        events.onLayout?.(layout, app);
        break;
      case 'layout':
        layout = msg.layout;
        shown = {};
        events.onLayout?.(layout, app);
        break;
      case 'display':
        shown = Object.fromEntries([...Object.entries(shown), ...Object.entries(msg.patch)]);
        events.onDisplay?.(shown);
        break;
      case 'vibrate':
        if (caps.vibrate) events.onVibrate?.(msg.pattern);
        break;
      case 'ping':
        channel.send(encode({ k: 'pong', t: msg.t }));
        break;
      case 'bye':
        channel.close();
        end();
        break;
      default:
        break;
    }
  });
  channel.onClose(end);
  channel.send(encode({ k: 'hello', v: PROTOCOL_VERSION, caps }));

  return {
    get layout() {
      return layout;
    },
    get app() {
      return app;
    },
    get shown() {
      return shown;
    },
    get closed() {
      return closed;
    },
    sendFrame(frame) {
      if (!closed) channel.send(encode({ k: 'motion', frame }), { reliable: false });
    },
    sendZone(id, phase, t) {
      if (!closed) channel.send(encode({ k: 'zone', id, phase, t }));
    },
    close() {
      if (closed) return;
      channel.close();
      end();
    },
  };
}

/** Join `room` on `transport` and say hello. */
export async function joinGhost(
  transport: Transport,
  room: string,
  events: Partial<GhostClientEvents> = {},
  caps: PhoneCaps = GHOST_CAPS,
): Promise<GhostClient> {
  return ghostOnChannel(await transport.join(room), events, caps);
}

/** A ghost phone with no drawing and no keys. It joins, says hello and answers pings. */
export function headlessGhost(start: GhostStart): GhostHandle {
  let client: GhostClient | null = null;
  let stopped = false;
  joinGhost(start.transport, start.room).then(
    (joined) => {
      if (stopped) joined.close();
      else client = joined;
    },
    () => {},
  );
  return {
    neutralFrame: () => neutralGhostFrame(client?.layout ?? start.layout, start.tuning, 0, 0),
    stop() {
      stopped = true;
      client?.close();
    },
  };
}
