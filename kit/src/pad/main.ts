// The phone page, /kit/pad/?r=CODE. This file is wiring only: browser events go in as
// PadEvents, the reducer answers with a new model and PadEffects, and the effects are
// run here. Every decision is in reducer.ts, every rectangle in plan.ts.
// Spec: .kiro/specs/kit-pad/.

import '@fontsource-variable/fraunces/index.css';
import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/500.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import '../../styles/tokens.css';
import '../../styles/pad.css';

import { decode, encode } from '../protocol';
import type { Channel } from '../types';
import { demoTransport } from './demo';
import { feelFromPointer, feelStep, freshFeel, type Feel } from './feel';
import {
  errorCode,
  needsPermission,
  readMotion,
  requestPermission,
  transportFactory,
  zoneKit,
  type TransportFactory,
} from './kit-adapter';
import { readQuery } from './query';
import { RETRY_JOIN_TIMEOUT_MS, initialModel, reduce, type PadEffect, type PadEvent, type PadModel } from './reducer';
import { createView } from './view';

/** Room code shown by ?demo= when the address has none. Nothing is joined over the network. */
const DEMO_ROOM = 'GHAST';

function warn(what: string): void {
  console.warn(`[planchette] ${what}`);
}

function start(root: HTMLElement): void {
  const query = readQuery(window.location.search);
  const makeTransport: TransportFactory = query.demo !== null ? demoTransport(query.demo) : transportFactory(query.dev);

  let model: PadModel = initialModel();
  let channel: Channel | null = null;
  /** Rises with every join effect, so an answer to an older join is dropped. */
  let joinRun = 0;
  let joinTimer: ReturnType<typeof setTimeout> | undefined;
  /** readMotion is started once and never restarted: its `seq` would start again at 0. */
  let motionStarted = false;
  let motionWanted = false;
  let drawQueued = false;
  /** What the pad shows of the hand (feel.ts). Worked out here per frame, drawn once per animation frame. */
  let feelState = freshFeel();
  let feel: Feel = feelState.feel;
  let framesSeen = 0;
  let busy = false;
  const queue: PadEvent[] = [];

  const view = createView(root, {
    onCode: (input) => dispatch({ type: 'code', input }),
    onTap: () => {
      // Only iOS gets here (see `needsTap` below). First thing in the tap, before anything
      // is awaited: Safari only allows the request here.
      const asked = needsPermission() ? requestPermission() : Promise.resolve<'granted' | 'denied'>('granted');
      dispatch({ type: 'tap' });
      void asked.then((result) => dispatch({ type: 'permission', result }));
    },
    onRetry: () => dispatch({ type: 'retry' }),
  });

  const viewport = () => ({ w: window.innerWidth, h: window.innerHeight });

  function draw(): void {
    drawQueued = false;
    view.render(model);
    view.feel(feel);
  }

  function dispatch(event: PadEvent): void {
    queue.push(event);
    if (busy) return;
    busy = true;
    try {
      for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
        const [after, effects] = reduce(model, next, zoneKit);
        model = after;
        for (const effect of effects) run(effect);
      }
    } finally {
      busy = false;
    }
    if (!drawQueued) {
      drawQueued = true;
      requestAnimationFrame(draw);
    }
  }

  function hangUp(): void {
    const old = channel;
    channel = null;
    if (old !== null) {
      try {
        old.close();
      } catch {
        warn('the channel did not close cleanly');
      }
    }
  }

  function join(room: string, retry: boolean): void {
    const mine = joinRun;
    let joining: Promise<Channel>;
    try {
      // A new transport for every join: a closed one stays closed.
      joining = makeTransport(retry ? { joinTimeoutMs: RETRY_JOIN_TIMEOUT_MS } : undefined).join(room);
    } catch (error) {
      joining = Promise.reject(error);
    }
    joining.then(
      (joined) => {
        if (mine !== joinRun) {
          joined.close();
          return;
        }
        channel = joined;
        joined.onMessage((text) => {
          if (channel !== joined) return;
          const result = decode(text);
          if (result.ok) dispatch({ type: 'message', msg: result.msg });
        });
        joined.onClose(() => {
          if (channel !== joined) return;
          channel = null;
          dispatch({ type: 'closed' });
        });
        dispatch({ type: 'joined' });
        if (model.link !== 'open' && channel === joined) hangUp();
      },
      (error: unknown) => {
        if (mine === joinRun) dispatch({ type: 'join-failed', code: errorCode(error) });
      },
    );
  }

  function keepAwake(): void {
    if (!('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
    // Refused on low battery or without a gesture: the pad works the same, the screen just dims.
    navigator.wakeLock.request('screen').catch(() => undefined);
  }

  function run(effect: PadEffect): void {
    switch (effect.type) {
      case 'join': {
        joinRun++;
        clearTimeout(joinTimer);
        hangUp();
        const { room, retry } = effect;
        joinTimer = setTimeout(() => join(room, retry), effect.delayMs);
        return;
      }
      case 'send':
        try {
          channel?.send(encode(effect.msg), { reliable: effect.reliable });
        } catch {
          // The link is going down; its close handler starts the rejoin.
        }
        return;
      case 'vibrate':
        if (typeof navigator.vibrate === 'function') navigator.vibrate(effect.pattern);
        return;
      case 'sensors':
        motionWanted = effect.on;
        if (effect.on && !motionStarted) {
          motionStarted = true;
          readMotion(
            (frame) => {
              if (!motionWanted) return;
              if (model.layout !== null) {
                framesSeen++;
                [feelState, feel] = feelStep(feelState, frame, model.layout, model.side);
              }
              dispatch({ type: 'frame', frame });
            },
            { onUnavailable: () => dispatch({ type: 'motion-unavailable' }) },
          );
        }
        return;
      case 'wake-lock':
        keepAwake();
        return;
      case 'hang-up':
        joinRun++;
        clearTimeout(joinTimer);
        hangUp();
        return;
    }
  }

  // --- Browser events → PadEvents ---------------------------------------------

  const onStage = (target: EventTarget | null): boolean =>
    target instanceof Element && target.closest('.pad-stage') !== null && target.closest('.pad-notes') === null;

  const pointer = (phase: 'down' | 'move' | 'up' | 'cancel') => (event: PointerEvent) => {
    if (phase === 'down' && (!onStage(event.target) || (event.pointerType === 'mouse' && event.button !== 0))) return;
    dispatch({ type: 'pointer', phase, pointer: event.pointerId, x: event.clientX, y: event.clientY, t: performance.now() });
  };
  root.addEventListener('pointerdown', pointer('down'));
  window.addEventListener('pointermove', pointer('move'));
  if (query.demo !== null) {
    // No sensor on a desktop: in the demo only, a mouse leans the horizon and moves the
    // wisp, so the page can be looked at. A real frame takes over for good.
    window.addEventListener('pointermove', (event) => {
      if (event.pointerType !== 'mouse' || framesSeen > 0) return;
      const size = viewport();
      feel = feelFromPointer(event.clientX / Math.max(1, size.w), event.clientY / Math.max(1, size.h), feel.jolts);
      if (!drawQueued) {
        drawQueued = true;
        requestAnimationFrame(draw);
      }
    });
  }
  window.addEventListener('pointerup', pointer('up'));
  window.addEventListener('pointercancel', pointer('cancel'));

  const resize = (): void => dispatch({ type: 'resize', viewport: viewport(), insets: view.insets() });
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', resize);
  window.visualViewport?.addEventListener('resize', resize);

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') dispatch({ type: 'visible' });
    else dispatch({ type: 'hidden', t: performance.now() });
  });
  window.addEventListener('pagehide', () => dispatch({ type: 'hidden', t: performance.now() }));
  window.addEventListener('blur', () => dispatch({ type: 'hidden', t: performance.now() }));

  // Keep the browser's own gestures off the pad: no long-press menu, no pinch, no rubber band.
  // The notes panel is the one place that scrolls.
  const inNotes = (target: EventTarget | null): boolean => target instanceof Element && target.closest('.pad-notes') !== null;
  root.addEventListener('contextmenu', (event) => event.preventDefault());
  root.addEventListener('dragstart', (event) => event.preventDefault());
  document.addEventListener('gesturestart', (event) => event.preventDefault());
  document.addEventListener(
    'touchmove',
    (event) => {
      if (!inNotes(event.target) && event.cancelable) event.preventDefault();
    },
    { passive: false },
  );

  dispatch({
    type: 'start',
    room: query.room ?? (query.demo !== null ? DEMO_ROOM : null),
    canVibrate: typeof navigator.vibrate === 'function',
    viewport: viewport(),
    insets: view.insets(),
    // Android and desktop ask for nothing, so motion is on from the start and there is no
    // tap screen. iOS keeps the one tap: Safari only allows the request inside it.
    needsTap: needsPermission(),
  });
}

const root = document.getElementById('app');
if (root === null) warn('the pad page has no #app element');
else start(root);
