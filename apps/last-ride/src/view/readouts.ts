// What the phone shows: the pad layout and the read-outs sent to it. Pure.
// Types come from the kit; nothing here runs kit code.

import type { DisplayPatch, PadLayout } from 'planchette';
import { formatLap, ordinal } from './hud';
import { clamp, finite } from './ride';
import type { RideSnapshot } from './ride';
import type { Screen } from './screens';

/** The controller layout Last Ride asks the phone to draw. */
export const RIDE_LAYOUT: PadLayout = {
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
    { id: 'lap', kind: 'text' },
    { id: 'speed', kind: 'text', label: 'Speed' },
    { id: 'boost', kind: 'meter', label: 'Soul boost' },
    { id: 'status', kind: 'text' },
  ],
};

export interface Readouts {
  place: string;
  lap: string;
  speed: string; // "142 km/h"
  boost: number; // 0..1 in steps of 0.05
  status: string;
}

/** The one line of status the phone shows for a screen. */
export function statusLine(screen: Screen, snapshot: RideSnapshot): string {
  switch (screen) {
    case 'title':
      return 'Hold gas to start.';
    case 'paused':
      return 'Paused. The road will wait.';
    case 'finished':
      return `Finished ${ordinal(snapshot.finishPlace)}. Hold gas to ride again.`;
    case 'over':
      return 'The candles are out. Hold gas to ride again.';
    case 'racing':
      if (snapshot.countdown > 0) return 'Ready.';
      if (snapshot.boostTier > 0) return 'Shake to boost.';
      return 'Tilt to steer.';
  }
}

export function readoutsOf(snapshot: RideSnapshot, screen: Screen): Readouts {
  return {
    place: `${ordinal(snapshot.position)} of ${Math.max(1, Math.round(finite(snapshot.racers, 1)))}`,
    lap: `Lap ${formatLap(snapshot.lap, snapshot.laps)}`,
    speed: `${Math.round(clamp(finite(snapshot.speed) * 3.6, 0, 999))} km/h`,
    boost: Math.round(clamp(finite(snapshot.boostCharge), 0, 1) * 20) / 20,
    status: statusLine(screen, snapshot),
  };
}

const READOUT_IDS = ['place', 'lap', 'speed', 'boost', 'status'] as const;

/** Only the read-outs that changed since `prev`, or null when none did. */
export function readoutPatch(prev: Readouts | null, next: Readouts): DisplayPatch | null {
  const patch: DisplayPatch = {};
  let changed = false;
  for (const id of READOUT_IDS) {
    if (prev === null || prev[id] !== next[id]) {
      patch[id] = next[id];
      changed = true;
    }
  }
  return changed ? patch : null;
}
