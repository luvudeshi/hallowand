// Reads the pad page's address: /kit/pad/?r=CODE[&dev=tabs][&demo=last-ride|clicker]. Pure.
// Spec: .kiro/specs/kit-pad/ (requirement 1).

import { normaliseRoomCode } from '../room';

export type DemoName = 'last-ride' | 'clicker';

export interface PadQuery {
  /** A valid room code, or null when there is none to use. */
  room: string | null;
  /** `tabs`: pair with another tab of this browser through the broadcast transport. */
  dev: 'tabs' | null;
  /** Run against the in-page stand-in screen. */
  demo: DemoName | null;
}

/** Never throws. Anything unreadable becomes null. */
export function readQuery(search: string): PadQuery {
  let params: URLSearchParams;
  try {
    params = new URLSearchParams(typeof search === 'string' ? search : '');
  } catch {
    return { room: null, dev: null, demo: null };
  }
  const r = params.get('r');
  const demo = params.get('demo');
  return {
    room: r === null ? null : normaliseRoomCode(r),
    dev: params.get('dev') === 'tabs' ? 'tabs' : null,
    demo: demo === 'last-ride' || demo === 'clicker' ? demo : null,
  };
}
