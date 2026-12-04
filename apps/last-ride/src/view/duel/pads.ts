// One phone per seat. Like view/phone.ts, but with no ghost phone on offer: the ghost phone
// takes the arrow keys and A and D for itself, and those keys belong to the two players here.
// Nothing here may break the race: connect() can reject or never settle, and a phone can drop
// at any moment; that seat's keys keep driving all the same.

import { connect } from 'planchette';
import type { Pad } from 'planchette';
import { NO_PAD, reducePad } from '../input';
import type { PadInput } from '../input';
import { RIDE_LAYOUT, readoutPatch } from '../readouts';
import type { Readouts } from '../readouts';
import type { PhoneStatus } from './flow';

export interface SeatPadHandlers {
  status(event: PhoneStatus): void;
  /** The phone was shaken: spend that seat's boost. */
  shake(): void;
  /** The gas zone was pressed. */
  gas(): void;
}

export interface SeatPad {
  summon(): void;
  readonly input: PadInput | null;
  show(readouts: Readouts): void;
  vibrate(pattern: number | number[]): void;
  recenter(): void;
}

export function makeSeatPad(mount: HTMLElement, handlers: SeatPadHandlers): SeatPad {
  let pad: Pad | null = null;
  let live = false;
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
    console.warn(`[planchette] Last Ride: no phone for this seat (${why}). Its keys still drive.`);
    handlers.status('failed');
  }

  function attach(next: Pad): void {
    asking = false;
    pad = next;
    live = next.status === 'connected';
    input = NO_PAD;
    sent = null;
    next.on('tilt', (tilt) => {
      input = reducePad(input, { type: 'tilt', steer: tilt.steer });
    });
    next.on('zone', (zone) => {
      input = reducePad(input, { type: 'zone', id: zone.id, phase: zone.phase });
      if (zone.id === 'gas' && zone.phase === 'down') handlers.gas();
    });
    next.on('shake', () => handlers.shake());
    next.on('status', (status) => {
      input = reducePad(input, { type: 'status', status });
      live = status === 'connected';
      if (status === 'connected') sent = null;
      handlers.status(status);
    });
    handlers.status(live ? 'connected' : 'reconnecting');
  }

  return {
    summon() {
      if (asking || pad) return;
      asking = true;
      try {
        connect({ app: 'Last Ride', layout: RIDE_LAYOUT, mount, virtual: false }).then(attach).catch(fail);
      } catch (error) {
        fail(error);
      }
    },
    get input() {
      return live ? input : null;
    },
    show(readouts) {
      if (!pad || !live) return;
      const patch = readoutPatch(sent, readouts);
      if (!patch) return;
      try {
        pad.display(patch);
        sent = readouts;
      } catch {
        // Tried again on the next change.
      }
    },
    vibrate(pattern) {
      if (!pad || !live) return;
      try {
        pad.vibrate(pattern);
      } catch {
        // A nicety; the race does not depend on it.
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
