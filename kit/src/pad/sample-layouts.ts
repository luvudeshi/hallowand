// The two layouts the pad must serve well. Used by the tests and by ?demo=.
// They mirror what the two apps send; the apps own the real ones. Pure.

import type { PadLayout } from '../types';

/** Last Ride: phone held sideways like a wheel, a thumb on each edge. */
export const LAST_RIDE_LAYOUT: PadLayout = {
  orientation: 'landscape',
  gestures: ['tilt'],
  title: 'Last Ride',
  theme: 'ember',
  zones: [
    { id: 'brake', label: 'Brake', area: 'left', mode: 'hold' },
    { id: 'gas', label: 'Gas', area: 'right', mode: 'hold' },
  ],
  display: [
    { id: 'speed', kind: 'number', label: 'Speed' },
    { id: 'lanterns', kind: 'number', label: 'Lanterns' },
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
    { id: 'prev', label: 'Prev', area: 'left', mode: 'tap' },
    { id: 'next', label: 'Next', area: 'right', mode: 'tap' },
    { id: 'spotlight', label: 'Spotlight', area: 'bottom', mode: 'hold' },
    { id: 'ink', label: 'Ink', area: 'top', mode: 'hold' },
    { id: 'recenter', label: 'Recenter', area: 'center', mode: 'tap' },
  ],
  display: [
    { id: 'slide', kind: 'text', label: 'Slide' },
    { id: 'timer', kind: 'text', label: 'Timer' },
    { id: 'next', kind: 'image', label: 'Next' },
    { id: 'notes', kind: 'notes', label: 'Notes' },
  ],
};
