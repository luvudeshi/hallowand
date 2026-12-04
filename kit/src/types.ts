// The Planchette contract. Apps and the kit are built against this file in
// parallel, so change it only through a `contract` issue (see AGENTS.md §5).
// Mirrors the "kit contract" section of .kiro/steering/tech.md.

export type PadStatus = 'connected' | 'reconnecting' | 'closed';

export interface ConnectOptions {
  /** Shown on the phone, e.g. "Last Ride". */
  app: string;
  /** What the phone shows and which gestures run. */
  layout: PadLayout;
  /** Where the pairing overlay is drawn. Default: document.body. */
  mount?: HTMLElement;
  /** Offer the virtual phone in the overlay. Default: true. */
  virtual?: boolean;
  /** Override the transport, for tests. */
  transport?: Transport;
  /** Gesture ranges and smoothing. */
  tuning?: Partial<Tuning>;
}

export interface Pad {
  readonly kind: 'phone' | 'virtual';
  readonly status: PadStatus;
  /** Subscribe to an event. Returns an unsubscribe function. */
  on<E extends keyof PadEvents>(event: E, handler: (payload: PadEvents[E]) => void): () => void;
  /** Replace what the phone shows. */
  layout(layout: PadLayout): void;
  /** Update read-outs on the phone. */
  display(patch: DisplayPatch): void;
  /** Vibrate the phone. Silent no-op where unsupported (iOS). */
  vibrate(pattern: number | number[]): void;
  /** The current pose becomes neutral for tilt and point. */
  recenter(): void;
  close(): void;
}

export interface PadEvents {
  /** steer and pitch are each -1..1; steer + = right. */
  tilt: { steer: number; pitch: number; t: number };
  /** x, y are 0..1 from the top-left, clamped. */
  point: { x: number; y: number; onScreen: boolean; t: number };
  /** strength is 0..1. */
  shake: { strength: number; t: number };
  zone: { id: string; phase: 'down' | 'up' | 'tap'; t: number };
  status: PadStatus;
  raw: MotionFrame;
}

export type GestureName = 'tilt' | 'point' | 'shake';

export interface PadLayout {
  orientation: 'portrait' | 'landscape';
  /** Only these recognisers run. */
  gestures: GestureName[];
  title?: string;
  theme?: 'ember' | 'spectral';
  zones: ZoneSpec[];
  display?: DisplaySpec[];
}

export interface ZoneSpec {
  id: string;
  label: string;
  area: 'left' | 'right' | 'top' | 'bottom' | 'center' | 'full';
  mode: 'tap' | 'hold';
}

export interface DisplaySpec {
  id: string;
  kind: 'text' | 'number' | 'meter' | 'image' | 'notes';
  label?: string;
}

/** Display id → value. For `image`, the value is a data URL. */
export type DisplayPatch = Record<string, string | number>;

export interface MotionFrame {
  /** Increases by 1 per frame. */
  seq: number;
  /** Milliseconds, phone clock. */
  t: number;
  /** Degrees, W3C deviceorientation. */
  alpha: number;
  beta: number;
  gamma: number;
  /** m/s², gravity removed. */
  ax: number;
  ay: number;
  az: number;
  /** Unit "up" vector in device coordinates (see .kiro/steering/sensors.md). */
  up: [number, number, number];
}

export interface Tuning {
  /** Angle that maps to steer = ±1. Default 40. */
  steerMaxDeg: number;
  /** Default 2. */
  steerDeadDeg: number;
  /** Half-width of the pointing cone. Default 22. */
  pointYawDeg: number;
  /** Default 13. */
  pointPitchDeg: number;
  /** 0 = raw, 1 = heavy. Default 0.5. */
  smoothing: number;
  /** m/s². Default 14. */
  shakeThreshold: number;
}

export const DEFAULT_TUNING: Tuning = {
  steerMaxDeg: 40,
  steerDeadDeg: 2,
  pointYawDeg: 22,
  pointPitchDeg: 13,
  smoothing: 0.5,
  shakeThreshold: 14,
};

export interface Transport {
  /** Screen side. */
  host(room: string): Promise<Channel>;
  /** Phone side. */
  join(room: string): Promise<Channel>;
}

export interface Channel {
  send(data: string, opts?: { reliable?: boolean }): void;
  onMessage(handler: (data: string) => void): void;
  onClose(handler: () => void): void;
  close(): void;
}
