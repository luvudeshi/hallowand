// The preview phone: the kit's real pad page (reducer, plan, view and pad.css) running in a
// phone-sized frame inside the Workshop. It is the loop of kit/src/pad/main.ts, with two
// differences: it joins on the channel the Workshop hands it, and its motion comes from the
// Workshop's ghost pose maths instead of the sensors. Everything it sends goes through the
// pad reducer and the protocol, the same path as a real phone's.
// Spec: .kiro/specs/kit-workshop/ (requirements 3.1, 3.3, 3.7).

import '@fontsource-variable/fraunces/index.css';
import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/500.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import '../../styles/tokens.css';
import '../../styles/pad.css';

import { encode, decode } from '../protocol';
import type { Channel, MotionFrame } from '../types';
import { feelStep, freshFeel, type Feel } from '../pad/feel';
import { zoneKit } from '../pad/kit-adapter';
import { toViewport } from '../pad/geometry';
import { initialModel, reduce, type PadEffect, type PadEvent, type PadModel } from '../pad/reducer';
import { createView } from '../pad/view';
import { pageApiFrom, type FrameApi } from './bridge';

/** Pointer ids for presses made with number keys. Far from any real pointer's id. */
const KEY_POINTER = 9000;

export function startFrame(root: HTMLElement): void {
  const page = pageApiFrom(window);
  document.documentElement.dataset.workshopFrame = '';

  let model: PadModel = initialModel();
  let channel: Channel | null = null;
  /** The channel the next join gets. */
  let offered: Channel | null = null;
  let joinRun = 0;
  let motionWanted = false;
  let drawQueued = false;
  let feelState = freshFeel();
  let feel: Feel = feelState.feel;
  let busy = false;
  const queue: PadEvent[] = [];

  const view = createView(root, {
    onCode: () => {},
    onTap: () => dispatch({ type: 'tap' }),
    onRetry: () => dispatch({ type: 'retry' }),
  });

  const viewport = () => ({ w: window.innerWidth, h: window.innerHeight });

  function draw(): void {
    drawQueued = false;
    view.render(model);
    view.feel(feel);
  }

  function queueDraw(): void {
    if (drawQueued) return;
    drawQueued = true;
    requestAnimationFrame(draw);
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
    queueDraw();
  }

  function hangUp(): void {
    const old = channel;
    channel = null;
    try {
      old?.close();
    } catch {
      // Already gone.
    }
  }

  function join(): void {
    const mine = joinRun;
    const joined = offered;
    offered = null;
    if (joined === null) {
      dispatch({ type: 'join-failed', code: 'peer-unavailable' });
      return;
    }
    if (mine !== joinRun) return;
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
  }

  function run(effect: PadEffect): void {
    switch (effect.type) {
      case 'join':
        joinRun++;
        hangUp();
        // The Workshop's channel is already open: no wait, no retry schedule.
        join();
        return;
      case 'send':
        try {
          channel?.send(encode(effect.msg), { reliable: effect.reliable });
        } catch {
          // The link is going down.
        }
        return;
      case 'vibrate':
        page?.vibrate(effect.pattern);
        return;
      case 'sensors':
        motionWanted = effect.on;
        return;
      case 'wake-lock':
        return;
      case 'hang-up':
        joinRun++;
        hangUp();
        return;
    }
  }

  // --- the page's side -------------------------------------------------------

  const api: FrameApi = {
    attach(next, room) {
      joinRun++;
      hangUp();
      offered = next;
      model = initialModel();
      feelState = freshFeel();
      feel = feelState.feel;
      dispatch({ type: 'start', room, canVibrate: true, viewport: viewport(), insets: view.insets(), needsTap: false });
    },
    frame(frame: MotionFrame) {
      if (!motionWanted) return;
      if (model.layout !== null) [feelState, feel] = feelStep(feelState, frame, model.layout, model.side);
      dispatch({ type: 'frame', frame });
    },
    press(index, down) {
      const plan = model.plan;
      const placed = plan?.zones.find((z) => z.index === index);
      if (!plan || !placed) return;
      const centre = { x: placed.inner.x + placed.inner.w / 2, y: placed.inner.y + placed.inner.h / 2 };
      const p = toViewport(centre, model.viewport, plan.rotation);
      dispatch({ type: 'pointer', phase: down ? 'down' : 'up', pointer: KEY_POINTER + index, x: p.x, y: p.y, t: performance.now() });
    },
  };

  // --- browser events → PadEvents, as in kit/src/pad/main.ts ---------------------

  const onStage = (target: EventTarget | null): boolean =>
    target instanceof Element && target.closest('.pad-stage') !== null && target.closest('.pad-notes') === null;

  const pointer = (phase: 'down' | 'move' | 'up' | 'cancel') => (event: PointerEvent) => {
    if (phase === 'down' && (!onStage(event.target) || (event.pointerType === 'mouse' && event.button !== 0))) return;
    dispatch({ type: 'pointer', phase, pointer: event.pointerId, x: event.clientX, y: event.clientY, t: performance.now() });
  };
  root.addEventListener('pointerdown', pointer('down'));
  window.addEventListener('pointermove', pointer('move'));
  window.addEventListener('pointerup', pointer('up'));
  window.addEventListener('pointercancel', pointer('cancel'));
  root.addEventListener('contextmenu', (event) => event.preventDefault());
  root.addEventListener('dragstart', (event) => event.preventDefault());

  window.addEventListener('resize', () => dispatch({ type: 'resize', viewport: viewport(), insets: view.insets() }));

  // Keys pressed while the frame has focus still drive the phone.
  const key = (down: boolean) => (event: KeyboardEvent) => {
    if (page?.key(event.key, down, event.repeat)) event.preventDefault();
  };
  window.addEventListener('keydown', key(true));
  window.addEventListener('keyup', key(false));

  page?.ready(api);
}
