// The phone as the remote: connect() from the kit, with the layout of issue #9.
// Nothing here may break the presenter view. If connect() rejects, throws or never
// answers, the keyboard and mouse carry on and this file stays quiet.

import { connect, type DisplayPatch, type Pad, type PadStatus } from 'planchette';
import { zoneAction, type Action } from './actions';
import type { UnitPoint } from './geometry';
import { CLICKER_APP_NAME, CLICKER_LAYOUT } from './pad-layout';

/**
 * none: no phone and nothing pending. pairing: the kit's pairing overlay is up.
 * waiting: the presenter put the overlay away; a phone can still scan and join.
 * failed: connect() said no; summon() tries again.
 * closed: the pad gave up. It is kept with its handlers, because the kit's "Scan again"
 * brings the same pad back. summon() closes it and asks for a new one.
 */
export type PhoneStatus = 'none' | 'pairing' | 'waiting' | 'failed' | 'connected' | 'reconnecting' | 'closed';

export interface PhoneHandlers {
  onAction(action: Action): void;
  /** A stage point, or null when the phone points off the screen. */
  onPoint(point: UnitPoint | null): void;
  onStatus(status: PhoneStatus): void;
}

export interface Phone {
  readonly status: PhoneStatus;
  /** A real phone or the kit's virtual one. Null while there is no pad. */
  readonly kind: Pad['kind'] | null;
  /** Ask for a phone: calls connect(), or brings the pairing overlay back. */
  summon(): void;
  /** Put the pairing overlay away. True if it was showing. */
  dismissPairing(): boolean;
  /** Update read-outs on the phone. Values that have not changed are not sent again. */
  display(patch: DisplayPatch): void;
  recenter(): void;
  close(): void;
}

export function createPhone(mount: HTMLElement, handlers: PhoneHandlers, connectFn: typeof connect = connect): Phone {
  let pad: Pad | null = null;
  let status: PhoneStatus = 'none';
  let attempt = 0;
  let warned = false;
  let closed = false;
  let unsubscribe: Array<() => void> = [];
  let sent: Record<string, string | number> = {};

  function setStatus(next: PhoneStatus): void {
    if (status === next) return;
    status = next;
    // The mount also holds the kit's toasts and the virtual phone, so it is
    // only hidden while the presenter has put the pairing overlay away.
    mount.hidden = next === 'waiting';
    handlers.onStatus(next);
  }

  function drop(): void {
    for (const off of unsubscribe) off();
    unsubscribe = [];
    pad = null;
    sent = {};
  }

  function fail(error: unknown): void {
    if (!warned) {
      warned = true;
      const reason = error instanceof Error ? error.message : String(error);
      console.warn(`[planchette] Clicker has no phone (${reason}). The keyboard and mouse still work.`);
    }
    mount.replaceChildren();
    setStatus('failed');
  }

  function onPadStatus(next: PadStatus): void {
    // A pad that gave up is kept: the kit can bring the same one back. The phone may be
    // a fresh page by then, so the read-outs are sent again.
    if (next === 'closed') sent = {};
    setStatus(next);
  }

  function adopt(next: Pad): void {
    pad = next;
    sent = {};
    unsubscribe = [
      next.on('zone', (zone) => {
        const action = zoneAction(zone.id, zone.phase);
        if (action !== null) handlers.onAction(action);
      }),
      next.on('point', (point) => handlers.onPoint(point.onScreen ? { x: point.x, y: point.y } : null)),
      next.on('status', onPadStatus),
    ];
    onPadStatus(next.status);
  }

  return {
    get status() {
      return status;
    },
    get kind() {
      return pad?.kind ?? null;
    },
    summon() {
      if (closed) return;
      if (pad !== null) {
        if (pad.status !== 'closed') return;
        // The old pad gave up. Close it before letting go, so nothing of it stays behind.
        const old = pad;
        drop();
        old.close();
      } else if (status === 'waiting') {
        setStatus('pairing');
        return;
      } else if (status === 'pairing') return;

      const mine = ++attempt;
      setStatus('pairing');
      let pending: Promise<Pad>;
      try {
        pending = connectFn({ app: CLICKER_APP_NAME, layout: CLICKER_LAYOUT, mount });
      } catch (error) {
        fail(error);
        return;
      }
      pending.then(
        (next) => {
          // The deck was closed, or a newer attempt replaced this one, while we waited.
          if (closed || mine !== attempt) next.close();
          else adopt(next);
        },
        (error: unknown) => {
          if (!closed && mine === attempt) fail(error);
        },
      );
    },
    dismissPairing() {
      if (status !== 'pairing') return false;
      setStatus('waiting');
      return true;
    },
    display(patch) {
      if (pad === null) return;
      const changed: Record<string, string | number> = {};
      let any = false;
      for (const [id, value] of Object.entries(patch)) {
        if (sent[id] === value) continue;
        sent[id] = value;
        changed[id] = value;
        any = true;
      }
      if (any) pad.display(changed);
    },
    recenter() {
      pad?.recenter();
    },
    close() {
      closed = true;
      const open = pad;
      drop();
      open?.close();
      mount.replaceChildren();
    },
  };
}
