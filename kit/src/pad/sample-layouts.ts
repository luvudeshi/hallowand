// The two layouts the pad must serve well. Used by the tests and by ?demo=.
// They mirror what the two apps send; the apps own the real ones. Pure.

import type { PadLayout } from '../types';

/** Last Ride, the kart race: phone held sideways like a wheel, a thumb on each edge, shake to boost. */
export const LAST_RIDE_LAYOUT: PadLayout = {
  orientation: 'landscape',
  gestures: ['tilt', 'shake'],
  title: 'Last Ride',
  theme: 'ember',
  zones: [
    { id: 'brake', label: 'Brake', area: 'left', mode: 'hold' },
    { id: 'gas', label: 'Gas', area: 'right', mode: 'hold' },
  ],
  display: [
    { id: 'place', kind: 'text', label: 'Place' },
    { id: 'lap', kind: 'text', label: 'Lap' },
    { id: 'speed', kind: 'text', label: 'Speed' },
    { id: 'boost', kind: 'meter', label: 'Soul boost' },
    { id: 'status', kind: 'text', label: 'Status' },
  ],
};

/** Clicker: phone held upright like a remote, one thumb. */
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
    { id: 'recenter', label: 'Re-centre', area: 'center', mode: 'tap' },
  ],
  display: [
    { id: 'slide', kind: 'text', label: 'Slide' },
    { id: 'timer', kind: 'text', label: 'Time' },
    { id: 'next', kind: 'image', label: 'Next' },
    { id: 'notes', kind: 'notes', label: 'Notes' },
  ],
};
