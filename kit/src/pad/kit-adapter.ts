// The ONE place the phone page touches code owned by other issues:
//   #2 kit/src/transport/   (broadcastTransport, peerTransport; both take { joinTimeoutMs })
//   #3 kit/src/sensors/     (needsPermission, requestPermission, readMotion)
//   #3 kit/src/gestures/zones.ts  (emptyZoneState, zoneStep)
//
// Those files are found with import.meta.glob, which gives an empty result when a file
// is not there. So this branch builds on its own, and uses the real modules with no edit
// once they are on main. Where a module or an export is missing, the stand-ins in
// ./standin/ are used. When #2 and #3 are on main, replace the look-ups with plain
// imports and delete ./standin/ (kit-pad tasks.md, task 13).
// Spec: .kiro/specs/kit-pad/design.md → "kit-adapter.ts" and "Assumptions".

import type { MotionFrame, PadEvents, Transport, ZoneSpec } from '../types';
import * as standinSensors from './standin/sensors';
import * as standinZones from './standin/zones';

// --- Zone helper (pure) ------------------------------------------------------

export type ZoneTouch =
  | { phase: 'down'; pointer: number; zone: string; t: number }
  | { phase: 'move'; pointer: number; inside: boolean; t: number }
  | { phase: 'up' | 'cancel'; pointer: number; t: number };

/** The helper's own state. The pad passes it back and never looks inside. */
export type ZoneStateLike = object;

export interface ZoneKit {
  emptyZoneState(): ZoneStateLike;
  zoneStep(state: ZoneStateLike, touch: ZoneTouch, zones: readonly ZoneSpec[]): [ZoneStateLike, PadEvents['zone'][]];
}

type Loose = Record<string, unknown>;

const zoneModules = import.meta.glob<Loose>('../gestures/zones.ts', { eager: true });
const sensorModules = import.meta.glob<Loose>('../sensors/index.ts');
const transportModules = import.meta.glob<Loose>('../transport/index.ts');

function warn(what: string): void {
  console.warn(`[planchette] ${what}`);
}

export const standinZoneKit: ZoneKit = {
  emptyZoneState: standinZones.emptyZoneState,
  zoneStep: (state, touch, zones) => standinZones.zoneStep(state as standinZones.ZoneState, touch, zones),
};

function pickZoneKit(): { kit: ZoneKit; source: 'kit' | 'stand-in' } {
  const mod = Object.values(zoneModules)[0];
  if (mod !== undefined && typeof mod.emptyZoneState === 'function' && typeof mod.zoneStep === 'function') {
    return {
      kit: {
        emptyZoneState: mod.emptyZoneState as ZoneKit['emptyZoneState'],
        zoneStep: mod.zoneStep as ZoneKit['zoneStep'],
      },
      source: 'kit',
    };
  }
  return { kit: standinZoneKit, source: 'stand-in' };
}

const pickedZones = pickZoneKit();
/** The real zone helper when it is in the build, else the stand-in. */
export const zoneKit: ZoneKit = pickedZones.kit;
export const zoneKitSource: 'kit' | 'stand-in' = pickedZones.source;

// --- Sensors (DOM) -----------------------------------------------------------

export interface SensorKit {
  needsPermission(): boolean;
  requestPermission(): Promise<'granted' | 'denied'>;
  readMotion(onFrame: (frame: MotionFrame) => void, options?: { onUnavailable?: () => void }): () => void;
}

export async function loadSensors(): Promise<SensorKit> {
  const load = Object.values(sensorModules)[0];
  if (load !== undefined) {
    try {
      const mod = await load();
      if (
        typeof mod.needsPermission === 'function' &&
        typeof mod.requestPermission === 'function' &&
        typeof mod.readMotion === 'function'
      ) {
        return {
          needsPermission: mod.needsPermission as SensorKit['needsPermission'],
          requestPermission: mod.requestPermission as SensorKit['requestPermission'],
          readMotion: mod.readMotion as SensorKit['readMotion'],
        };
      }
      warn('the sensors module has no readMotion yet; using the stand-in');
    } catch {
      warn('the sensors module did not load; using the stand-in');
    }
  }
  return standinSensors;
}

// --- Transport ---------------------------------------------------------------

/** Same shape as TransportError in kit/src/transport/errors.ts: an Error with a `code`. */
class PadTransportError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
    this.name = 'TransportError';
  }
}

function noTransport(why: string): Transport {
  warn(why);
  const fail = (): Promise<never> => Promise.reject(new PadTransportError('unsupported', why));
  return { host: fail, join: fail };
}

/** Makes one transport. Use a new one for every join: a closed transport stays closed. */
export type TransportFactory = (options?: { joinTimeoutMs?: number }) => Transport;

/**
 * `tabs`: the broadcast transport (two tabs of one browser, both opened with ?dev=tabs).
 * Otherwise PeerJS. The module is loaded once; the factory it returns is cheap to call.
 */
export async function loadTransportFactory(dev: 'tabs' | null): Promise<TransportFactory> {
  const load = Object.values(transportModules)[0];
  if (load === undefined) return () => noTransport('no transport in this build yet');
  try {
    const mod = await load();
    const make = dev === 'tabs' ? mod.broadcastTransport : mod.peerTransport;
    if (typeof make === 'function') return make as TransportFactory;
    return () => noTransport(dev === 'tabs' ? 'no broadcast transport in this build yet' : 'no peer transport in this build yet');
  } catch {
    return () => noTransport('the transport module did not load');
  }
}

/** The `code` of a TransportError, or `failed` for anything else. */
export function errorCode(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code: unknown }).code;
    if (typeof code === 'string') return code;
  }
  return 'failed';
}
