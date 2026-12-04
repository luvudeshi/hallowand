// The hand that holds the preview phone: a tilt track, an aim pad and a shake button,
// with the arrow keys and the space bar. Input becomes MotionFrames through the ghost
// phone's own pose maths, so the screen sees the poses a real phone would send.
// Spec: .kiro/specs/kit-workshop/ (requirements 3.4 to 3.7).

import { DEFAULT_TUNING, type MotionFrame, type PadLayout } from '../types';
import { NO_GHOST_INPUT, freshGhost, ghostFrame, ghostSent, ghostStep, type GhostInput, type GhostState } from '../screen/virtual-model';
import { COPY } from './copy';

/** Full lock in degrees, as the ghost phone works it out for the default tuning. */
const LOCK_DEG = Math.min(85, Math.max(1, DEFAULT_TUNING.steerMaxDeg * 1.05 + 0.5));

export interface Hand {
  readonly element: HTMLElement;
  /** Show only the controls the layout's motions need. */
  setLayout(layout: PadLayout): void;
  /** Arrow keys and space. True when the key was used. */
  key(key: string, down: boolean, repeat: boolean): boolean;
  /** -1..1: how far the phone is turned right now. */
  readonly steer: number;
  shake(): void;
  stop(): void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

/**
 * `send` gets one frame per animation frame while a motion is on. `onTurn` hears the
 * steer (-1..1) so the page can turn the drawn phone with it.
 */
export function createHand(send: (frame: MotionFrame) => void, onTurn: (steer: number) => void): Hand {
  let layout: PadLayout | null = null;
  let state: GhostState = freshGhost();
  let input: GhostInput = { ...NO_GHOST_INPUT };
  /** -1..1 while the tilt track is dragged, else null and the keys steer. */
  let drag: number | null = null;
  let shakeNext = false;
  let last = 0;
  let raf = 0;
  let stopped = false;

  const element = el('div', 'ws-hand');
  element.setAttribute('role', 'group');
  element.setAttribute('aria-label', 'Move the phone');

  // Tilt: a track with a knob. Drag it, or hold the arrow keys.
  const tilt = el('div', 'ws-hand__part ws-tilt');
  const tiltName = el('span', 'ws-hand__name', COPY.tiltControl);
  const track = el('div', 'ws-tilt__track');
  track.tabIndex = 0;
  track.setAttribute('role', 'slider');
  track.setAttribute('aria-label', COPY.tiltControl);
  track.setAttribute('aria-valuemin', '-1');
  track.setAttribute('aria-valuemax', '1');
  track.setAttribute('aria-valuenow', '0');
  const knob = el('span', 'ws-tilt__knob');
  track.append(el('span', 'ws-tilt__mid'), knob);
  tilt.append(tiltName, track, el('span', 'ws-hand__hint', COPY.tiltHint));

  // Aim: a small screen. Move over it to point.
  const aim = el('div', 'ws-hand__part ws-aim');
  const aimPad = el('div', 'ws-aim__pad');
  aimPad.setAttribute('aria-label', COPY.aimHint);
  aimPad.setAttribute('role', 'img');
  const aimDot = el('span', 'ws-aim__dot');
  aimPad.append(aimDot);
  aim.append(el('span', 'ws-hand__name', COPY.aimControl), aimPad, el('span', 'ws-hand__hint', COPY.aimHint));

  // Shake: one button. Space does the same.
  const shake = el('div', 'ws-hand__part ws-shake');
  const shakeButton = el('button', 'ws-btn ws-shake__btn', COPY.shakeControl);
  shakeButton.type = 'button';
  shake.append(shakeButton, el('span', 'ws-hand__hint', COPY.shakeHint));

  const none = el('p', 'ws-hand__none', COPY.noMotion);

  element.append(tilt, aim, shake, none);

  // --- input -----------------------------------------------------------------

  const fromTrack = (clientX: number): number => {
    const box = track.getBoundingClientRect();
    return clamp(((clientX - box.left) / Math.max(1, box.width)) * 2 - 1, -1, 1);
  };
  track.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    track.setPointerCapture(event.pointerId);
    drag = fromTrack(event.clientX);
    event.preventDefault();
    track.focus({ preventScroll: true });
  });
  track.addEventListener('pointermove', (event) => {
    if (drag !== null && track.hasPointerCapture(event.pointerId)) drag = fromTrack(event.clientX);
  });
  const endDrag = (): void => {
    drag = null;
  };
  track.addEventListener('pointerup', endDrag);
  track.addEventListener('pointercancel', endDrag);
  track.addEventListener('lostpointercapture', endDrag);

  const aimAt = (event: PointerEvent): void => {
    const box = aimPad.getBoundingClientRect();
    const x = clamp((event.clientX - box.left) / Math.max(1, box.width), 0, 1);
    const y = clamp((event.clientY - box.top) / Math.max(1, box.height), 0, 1);
    input = { ...input, aim: { x, y } };
    aimDot.style.transform = `translate(${(x - 0.5) * box.width}px, ${(y - 0.5) * box.height}px)`;
  };
  aimPad.addEventListener('pointermove', aimAt);
  aimPad.addEventListener('pointerdown', aimAt);

  shakeButton.addEventListener('click', () => {
    shakeNext = true;
  });

  // --- the loop --------------------------------------------------------------

  function tick(now: number): void {
    raf = 0;
    if (stopped || layout === null || layout.gestures.length === 0) return;
    const dt = last === 0 ? 16 : now - last;
    last = now;
    if (drag !== null) {
      state = { steerDeg: drag * LOCK_DEG, seq: state.seq };
    } else {
      state = ghostStep(state, input, dt, DEFAULT_TUNING);
    }
    const frame = ghostFrame(state, { ...input, shake: shakeNext }, layout, DEFAULT_TUNING, now);
    shakeNext = false;
    state = ghostSent(state);
    send(frame);
    const steer = layout.gestures.includes('tilt') ? clamp(state.steerDeg / LOCK_DEG, -1, 1) : 0;
    const reach = Math.max(0, (track.clientWidth - knob.offsetWidth) / 2);
    knob.style.transform = `translateX(${(steer * reach).toFixed(1)}px)`;
    track.setAttribute('aria-valuenow', steer.toFixed(2));
    onTurn(steer);
    raf = requestAnimationFrame(tick);
  }

  function wake(): void {
    if (raf === 0 && !stopped) {
      last = 0;
      raf = requestAnimationFrame(tick);
    }
  }

  return {
    element,
    setLayout(next) {
      layout = next;
      const has = (m: 'tilt' | 'point' | 'shake'): boolean => next.gestures.includes(m);
      tilt.hidden = !has('tilt');
      aim.hidden = !has('point');
      shake.hidden = !has('shake');
      none.hidden = next.gestures.length > 0;
      element.dataset.parts = String(next.gestures.length);
      if (!has('tilt')) {
        state = { steerDeg: 0, seq: state.seq };
        input = { ...input, left: false, right: false };
        onTurn(0);
      }
      if (!has('point')) {
        // Back to the middle, so the dot and the reading agree when Point comes back.
        input = { ...input, aim: null };
        aimDot.style.transform = '';
      }
      if (next.gestures.length > 0) wake();
    },
    key(key, down, repeat) {
      if (layout === null) return false;
      if ((key === 'ArrowLeft' || key === 'ArrowRight') && layout.gestures.includes('tilt')) {
        input = key === 'ArrowLeft' ? { ...input, left: down } : { ...input, right: down };
        return true;
      }
      if (key === ' ' && layout.gestures.includes('shake')) {
        if (down && !repeat) shakeNext = true;
        return true;
      }
      return false;
    },
    get steer() {
      return clamp(state.steerDeg / LOCK_DEG, -1, 1);
    },
    shake() {
      shakeNext = true;
    },
    stop() {
      stopped = true;
      if (raf !== 0) cancelAnimationFrame(raf);
      raf = 0;
    },
  };
}
