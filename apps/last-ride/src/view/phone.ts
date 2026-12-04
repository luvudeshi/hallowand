// The phone as a steering wheel. This is the only file that calls the kit.
// Nothing here may break the game: connect() can reject, never settle, or the
// phone can drop at any moment, and the keyboard keeps driving all the same.

import { connect } from 'planchette';
import type { Pad } from 'planchette';
import { NO_PAD, reducePad } from './input';
import type { PadInput } from './input';
import { RIDE_LAYOUT, readoutPatch } from './readouts';
import type { Readouts } from './readouts';

export type PhoneEvent = 'connected' | 'reconnecting' | 'closed' | 'failed';

export interface PhoneHandlers {
  status(event: PhoneEvent): void;
  /** The gas zone was pressed: starts a race from the title or an end screen. */
  gas(): void;
  /** The phone was shaken: spend the boost. */
  shake(): void;
}

export interface Phone {
  /** Ask the kit for a pad. Does nothing while one is connected or being asked for. */
  summon(): void;
  /** What the pad holds right now, or null when no pad is connected. */
  readonly input: PadInput | null;
  readonly connected: boolean;
  readonly asking: boolean;
  /** Which pad is connected: a real phone, the kit's ghost phone, or null for none. */
  readonly kind: 'phone' | 'virtual' | null;
  /**
   * Let go of the pad, for "Change controller": the phone or the ghost phone is closed
   * and the next summon() asks the kit for a fresh one. No status event is sent for this.
   * Does nothing while the kit is still waiting for a first phone.
   */
  release(): void;
  /** Send the read-outs that changed since the last call. */
  show(readouts: Readouts): void;
  vibrate(pattern: number | number[]): void;
  /** Make the way the phone is held right now mean "straight ahead". */
  recenter(): void;
}

export function makePhone(mount: HTMLElement, handlers: PhoneHandlers): Phone {
  let pad: Pad | null = null;
  let live = false; // the pad is connected right now
  let asking = false;
  let input: PadInput = NO_PAD;
  let sent: Readouts | null = null;

  function fail(reason: unknown): void {
    asking = false;
    pad = null;
    live = false;
    input = NO_PAD;
    sent = null;
    const why = reason instanceof Error ? reason.message.replace(/^\[planchette\]\s*/, '') : String(reason);
    console.warn(`[planchette] Last Ride: no phone (${why}). Arrow keys or WASD still drive.`);
    handlers.status('failed');
  }

  function attach(next: Pad): void {
    asking = false;
    pad = next;
    live = next.status === 'connected';
    input = NO_PAD;
    sent = null;
    // A pad that was let go of (see release) may still speak once. It is not heard.
    next.on('tilt', (tilt) => {
      if (pad !== next) return;
      input = reducePad(input, { type: 'tilt', steer: tilt.steer });
    });
    next.on('zone', (zone) => {
      if (pad !== next) return;
      input = reducePad(input, { type: 'zone', id: zone.id, phase: zone.phase });
      if (zone.id === 'gas' && zone.phase === 'down') handlers.gas();
    });
    next.on('shake', () => {
      if (pad === next) handlers.shake();
    });
    next.on('status', (status) => {
      if (pad !== next) return;
      input = reducePad(input, { type: 'status', status });
      live = status === 'connected';
      if (status === 'connected') sent = null; // a phone that came back gets every read-out again
      // On 'closed' the Pad and these handlers are kept: the kit's "Scan again" revives the same Pad.
      handlers.status(status);
    });
    handlers.status(live ? 'connected' : 'reconnecting');
  }

  return {
    summon() {
      // A pad that closed is still ours: the kit's own screen offers "Scan again" for it.
      if (asking || pad) return;
      asking = true;
      try {
        connect({ app: 'Last Ride', layout: RIDE_LAYOUT, mount }).then(attach).catch(fail);
      } catch (error) {
        fail(error);
      }
    },
    get input() {
      return live ? input : null;
    },
    get connected() {
      return live;
    },
    get asking() {
      return asking;
    },
    get kind() {
      return pad && live ? pad.kind : null;
    },
    release() {
      const old = pad;
      if (!old) return;
      pad = null;
      live = false;
      input = NO_PAD;
      sent = null;
      try {
        old.close(); // the kit takes its overlay and its ghost phone away with it
      } catch {
        // A pad that will not close is still let go of.
      }
    },
    show(readouts) {
      if (!pad || !live) return;
      const patch = readoutPatch(sent, readouts);
      if (!patch) return;
      try {
        pad.display(patch);
        sent = readouts;
      } catch {
        // A read-out that cannot be sent is tried again on the next change.
      }
    },
    vibrate(pattern) {
      if (!pad || !live) return;
      try {
        pad.vibrate(pattern);
      } catch {
        // Vibration is a nicety; the race does not depend on it.
      }
    },
    recenter() {
      if (!pad || !live) return;
      try {
        pad.recenter();
      } catch {
        // The old centre is still a centre.
      }
    },
  };
}
