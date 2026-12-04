// The driver behind connect(): it owns the transport, the channel, the timers and the
// screen UI, feeds the pure session what happened, and carries out the session's effects.
// Spec: .kiro/specs/kit-screen/ (requirements 1, 2, 4, 7, 8).

import { newRoomCode, pairUrl } from '../room';
import {
  DEFAULT_TUNING,
  type Channel,
  type ConnectOptions,
  type MotionFrame,
  type Pad,
  type PadLayout,
  type Transport,
  type Tuning,
} from '../types';
import { closeTransport, transportErrorCode } from './deps';
import { createEmitter } from './emitter';
import { GIVE_UP_MS, retryWait } from './reconnect';
import {
  PING_EVERY_MS,
  checkLayout,
  createSession,
  padStatus,
  sessionStep,
  wire,
  type SessionInput,
  type SessionState,
} from './session';

export interface Clock {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(id: unknown): void;
}

export interface PairingView {
  room: string;
  /** The address in the QR code. */
  url: string;
  /** With `?dev=tabs`: the address to open in a second tab. Otherwise null. */
  tabsUrl: string | null;
  /** Offer the ghost phone. */
  virtual: boolean;
  /** The layout's motions, so step 2 can name the one it uses. */
  motions: PadLayout['gestures'];
}

export interface ScreenActions {
  onVirtual(): void;
  onRescan(): void;
}

/** What the driver asks of the screen UI. The overlay implements it; tests pass a recorder. */
export interface ScreenUi {
  /** Called once, before anything else. */
  bind(actions: ScreenActions): void;
  pairing(view: PairingView): void;
  connected(kind: Pad['kind']): void;
  reconnecting(): void;
  gaveUp(view: { virtual: boolean }): void;
  remove(): void;
}

export interface GhostHandle {
  /** The frame the ghost phone sends with no key down and the mouse at the centre. */
  neutralFrame(): MotionFrame;
  stop(): void;
}

export interface GhostStart {
  /** Already hosting `room`. The ghost phone joins it. */
  transport: Transport;
  room: string;
  layout: PadLayout;
  tuning: Tuning;
}

export interface ScreenEnv {
  clock: Clock;
  ui: ScreenUi;
  /** Makes the default transport. Called again after one was closed. */
  makeTransport(): Transport;
  makeLoopback(): Transport;
  startGhost(start: GhostStart): GhostHandle;
  /** For the pair URL, e.g. `https://example.com`. */
  origin: string;
  /** The page was opened with `?dev=tabs`. */
  devTabs: boolean;
  /** For room codes in tests. */
  random?: () => number;
  warn?: (line: string) => void;
}

/** How many fresh room codes to try in a row when the broker says the code is taken. */
const MAX_ROOM_TRIES = 5;

/** A host() that waited this long before it failed was working. Its failure starts a new count. */
const HOST_HEALTHY_MS = 10000;

const GHOST_ROOM = 'GHOST';

export function headlessUi(): ScreenUi {
  const nothing = (): void => {};
  return { bind: nothing, pairing: nothing, connected: nothing, reconnecting: nothing, gaveUp: nothing, remove: nothing };
}

export function openPad(options: ConnectOptions, env: ScreenEnv): Promise<Pad> {
  const warn = env.warn ?? ((line: string) => console.warn(line));
  const layout = options ? checkLayout(options.layout) : null;
  if (!options || typeof options.app !== 'string' || !layout) {
    try {
      env.ui.remove();
    } catch {
      // Nothing was drawn yet.
    }
    return Promise.reject(new Error('[planchette] connect() needs an app name and a valid layout'));
  }

  const { clock, ui } = env;
  const tuning: Tuning = { ...DEFAULT_TUNING, ...options.tuning };
  const offerGhost = options.virtual !== false;
  const emitter = createEmitter(warn);

  let session: SessionState = createSession({ app: options.app, layout, tuning });
  let ended = false;
  let resolved = false;
  let resolvePad: (pad: Pad) => void = () => {};

  /** Rises whenever the thing we are waiting for changes. Older callbacks check it and stop. */
  let generation = 0;
  let room = '';
  let roomTries = 0;
  /** A phone has connected on this room code before. The broker may be slow to free it. */
  let roomOpened = false;
  let channel: Channel | null = null;
  let kind: Pad['kind'] = 'phone';

  const ownsTransport = options.transport === undefined;
  let transport: Transport | null = options.transport ?? null;
  let ghost: GhostHandle | null = null;
  let ghostTransport: Transport | null = null;

  let hostPending = false;
  let attempt = 0;
  /** When hosting first failed in this pairing round, or null. */
  let failingSince: number | null = null;
  let hostStartedAt = 0;
  let retryTimer: unknown = null;
  let giveUpTimer: unknown = null;
  let pingTimer: unknown = null;

  // --- small helpers ---------------------------------------------------------

  const stopTimer = (id: unknown): null => {
    if (id !== null) clock.clearTimeout(id);
    return null;
  };

  function stopWaiting(): void {
    retryTimer = stopTimer(retryTimer);
    giveUpTimer = stopTimer(giveUpTimer);
  }

  function dropTransport(): void {
    // A transport we made ourselves is closed, which cancels its waiting host(). One the
    // caller passed in is left alone; if its old host() resolves later, the generation
    // check closes that channel.
    if (ownsTransport && transport) {
      closeTransport(transport);
      transport = null;
    }
    hostPending = false;
  }

  function stopGhost(): void {
    const old = ghost;
    ghost = null;
    if (old) {
      try {
        old.stop();
      } catch {
        // Nothing more to do for a ghost that will not stop.
      }
    }
    if (ghostTransport) closeTransport(ghostTransport);
    ghostTransport = null;
  }

  function detach(): void {
    const old = channel;
    channel = null;
    pingTimer = stopTimer(pingTimer);
    if (old) {
      try {
        old.close();
      } catch {
        // Already gone.
      }
    }
  }

  // --- session plumbing ------------------------------------------------------

  // Re-entrant on purpose: a handler may call a Pad method while an event is being
  // emitted. The session is updated before any effect runs, so the nested step sees
  // the latest state.
  function apply(input: SessionInput): void {
    const [next, effects] = sessionStep(session, input, clock.now());
    session = next;
    for (const effect of effects) {
      switch (effect.type) {
        case 'send':
          try {
            channel?.send(wire(effect.msg));
          } catch {
            warn('[planchette] could not send to the phone');
          }
          break;
        case 'emit':
          emitter.emit(effect.event, effect.payload);
          break;
        case 'greeted':
          if (!ended) onGreeted();
          break;
        case 'hangup':
          hangUp();
          break;
      }
    }
  }

  function attach(next: Channel, as: Pad['kind']): void {
    detach();
    channel = next;
    kind = as;
    apply({ type: 'opened' });
    next.onMessage((data) => {
      if (channel === next && !ended) apply({ type: 'text', data });
    });
    next.onClose(() => {
      if (channel !== next || ended) return;
      channel = null;
      onChannelClosed();
    });
  }

  function hangUp(): void {
    if (!channel) return;
    detach();
    if (session.status !== 'ended') onChannelClosed();
  }

  function onGreeted(): void {
    stopWaiting();
    failingSince = null;
    attempt = 0;
    roomTries = 0;
    ui.connected(kind);
    armPing();
    if (!resolved) {
      resolved = true;
      resolvePad(pad);
    }
  }

  function armPing(): void {
    pingTimer = stopTimer(pingTimer);
    const mine = channel;
    pingTimer = clock.setTimeout(() => {
      pingTimer = null;
      if (ended || channel !== mine || !mine) return;
      apply({ type: 'tick' });
      if (channel === mine) armPing();
    }, PING_EVERY_MS);
  }

  function onChannelClosed(): void {
    pingTimer = stopTimer(pingTimer);
    const was = session.status;
    apply({ type: 'dropped' });
    if (ended) return;
    if (kind === 'virtual') {
      // The ghost phone does not come back by itself.
      giveUp();
    } else if (was === 'connected') {
      startReconnect();
    } else if (session.status !== 'reconnecting') {
      // Someone connected and left before saying hello. Host again, on the schedule.
      onHostFailed(null);
    }
    // While reconnecting, the retry timer already running hosts again.
  }

  // --- hosting ---------------------------------------------------------------

  function host(): void {
    // A waiting host() can only be cancelled by closing its transport, and a closed
    // transport stays closed. So every attempt on a transport we made gets a new one.
    if (ownsTransport) {
      if (transport) closeTransport(transport);
      transport = env.makeTransport();
    }
    if (!transport) return;
    const mine = generation;
    hostPending = true;
    hostStartedAt = clock.now();
    let waiting: Promise<Channel>;
    try {
      waiting = transport.host(room);
    } catch (error) {
      waiting = Promise.reject(error);
    }
    waiting.then(
      (opened) => {
        if (mine !== generation || ended) {
          opened.close();
          return;
        }
        hostPending = false;
        roomOpened = true;
        attach(opened, 'phone');
      },
      (error: unknown) => {
        if (mine !== generation || ended) return;
        hostPending = false;
        onHostFailed(error);
      },
    );
  }

  function pairingView(): PairingView {
    const url = pairUrl(env.origin, room);
    return { room, url, tabsUrl: env.devTabs ? `${url}&dev=tabs` : null, virtual: offerGhost, motions: session.layout.gestures };
  }

  function startPairing(): void {
    generation++;
    stopWaiting();
    stopGhost();
    detach();
    hostPending = false;
    attempt = 0;
    failingSince = null;
    room = newRoomCode(env.random);
    roomOpened = false;
    ui.pairing(pairingView());
    host();
  }

  function onHostFailed(error: unknown): void {
    if (session.status === 'reconnecting') return; // the reconnect schedule is already running
    // A taken code means "pick another", unless it is our own code that the broker has
    // not freed yet after a phone left. That one is retried like any other failure.
    if (transportErrorCode(error) === 'unavailable-id' && !roomOpened && roomTries < MAX_ROOM_TRIES) {
      roomTries++;
      room = newRoomCode(env.random);
      ui.pairing(pairingView());
      host();
      return;
    }
    const now = clock.now();
    // The QR code may sit there for minutes. A broker that drops us now and then is not
    // a broker that cannot be reached, so only failures in a row count towards giving up.
    if (error !== null && now - hostStartedAt >= HOST_HEALTHY_MS) {
      failingSince = null;
      attempt = 0;
    }
    failingSince ??= now;
    const wait = retryWait(attempt);
    if (now - failingSince + wait >= GIVE_UP_MS) {
      giveUp();
      return;
    }
    attempt++;
    const mine = generation;
    retryTimer = stopTimer(retryTimer);
    retryTimer = clock.setTimeout(() => {
      retryTimer = null;
      if (mine === generation && !ended && !channel && !hostPending) host();
    }, wait);
  }

  function startReconnect(): void {
    generation++;
    const mine = generation;
    stopWaiting();
    hostPending = false;
    attempt = 0;
    ui.reconnecting();
    const next = (): void => {
      retryTimer = clock.setTimeout(() => {
        retryTimer = null;
        if (mine !== generation || ended) return;
        if (!channel && !hostPending) host();
        attempt++;
        next();
      }, retryWait(attempt));
    };
    next();
    giveUpTimer = clock.setTimeout(() => {
      giveUpTimer = null;
      if (mine === generation && !ended) giveUp();
    }, GIVE_UP_MS);
  }

  function giveUp(): void {
    generation++;
    stopWaiting();
    stopGhost();
    detach();
    dropTransport();
    attempt = 0;
    failingSince = null;
    roomTries = 0;
    apply({ type: 'gave-up' });
    if (!ended) ui.gaveUp({ virtual: offerGhost });
  }

  function startGhostPhone(): void {
    if (ended || !offerGhost) return;
    generation++;
    const mine = generation;
    stopWaiting();
    stopGhost();
    detach();
    dropTransport();
    const loopback = env.makeLoopback();
    ghostTransport = loopback;
    loopback.host(GHOST_ROOM).then(
      (opened) => {
        if (mine !== generation || ended) opened.close();
        else attach(opened, 'virtual');
      },
      () => {
        if (mine === generation && !ended) giveUp();
      },
    );
    try {
      ghost = env.startGhost({ transport: loopback, room: GHOST_ROOM, layout: session.layout, tuning });
    } catch {
      warn('[planchette] the ghost phone could not start');
      giveUp();
    }
  }

  // --- the Pad ---------------------------------------------------------------

  const guarded = (input: () => SessionInput): void => {
    if (ended) return;
    try {
      apply(input());
    } catch {
      warn('[planchette] a pad call failed');
    }
  };

  const pad: Pad = {
    get kind() {
      return kind;
    },
    get status() {
      return padStatus(session);
    },
    on: (event, handler) => emitter.on(event, handler),
    layout: (next) => guarded(() => ({ type: 'layout', layout: next })),
    display: (patch) => guarded(() => ({ type: 'display', patch })),
    vibrate: (pattern) => guarded(() => ({ type: 'vibrate', pattern })),
    recenter: () =>
      guarded(() => {
        // A mouse has no pose to re-zero: the ghost phone's neutral pose stays the centre.
        const frame = kind === 'virtual' && ghost ? ghost.neutralFrame() : undefined;
        return frame ? { type: 'recenter', frame } : { type: 'recenter' };
      }),
    close() {
      if (ended) return;
      try {
        apply({ type: 'close' });
      } catch {
        warn('[planchette] a pad call failed');
      }
      ended = true;
      emitter.seal();
      generation++;
      stopWaiting();
      stopGhost();
      detach();
      dropTransport();
      try {
        ui.remove();
      } catch {
        // The page may already be gone.
      }
    },
  };

  ui.bind({
    onVirtual: () => startGhostPhone(),
    onRescan: () => {
      if (!ended) startPairing();
    },
  });

  return new Promise<Pad>((resolve) => {
    resolvePad = resolve;
    startPairing();
  });
}
