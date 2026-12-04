---
inclusion: always
---

# Tech

## Stack

- **TypeScript, strict.** No framework. DOM and Canvas 2D directly. The kit must stay readable by someone who has never seen it.
- **Last Ride's race world is WebGL through `three`.** Only `apps/last-ride/src/view3d/` imports it. The kit, Clicker, the landing page and Last Ride's HUD stay DOM and Canvas 2D, and Last Ride falls back to its Canvas 2D world when WebGL is missing or with `?flat=1`.
- **Vite** multi-page build. Entries: `index.html`, `kit/pad/index.html`, `apps/last-ride/index.html`, `apps/clicker/index.html`.
- **Vitest + fast-check** for unit and property-based tests, Node environment.
- **Static hosting on Vercel.** No server code, no environment variables, no secrets.

## Dependencies (complete list — do not add others without saying why)

Runtime: `peerjs` (WebRTC data channels + public broker), `qrcode` (QR rendering), `pdfjs-dist` (Clicker only), `@fontsource-variable/fraunces`, `@fontsource/ibm-plex-sans`, `@fontsource/ibm-plex-mono`, `three` (Last Ride only: the 3D race world, with soft shadows, tone mapping, fog and bloom; MIT).

Dev: `typescript`, `vite`, `@vitejs/plugin-basic-ssl` (LAN testing on a real phone), `vitest`, `fast-check`, `@types/qrcode`, `@types/three` (types for `three`), `pdf-lib` (build-time sample deck only).

## Scripts

`dev`, `dev:lan` (HTTPS on the LAN so a phone can reach it), `build`, `preview`, `typecheck` (`tsc --noEmit`), `test` (`vitest run`), `test:watch`.

Import alias: `hallowand` is the name to use; `planchette` is the older name and still works. Both map to `kit/src/index.ts` (in `tsconfig.json` paths and in `vite.config.ts`/`vitest.config.ts`).

Hosted module: `build` also writes `kit/hallowand.js` from `kit/src/standalone.ts`. It exports the same public API as `kit/src/index.ts` and nothing more, loads the kit's styles itself, and points the pairing code at the site that serves it. A page on any site, or a file opened from disk, can use the kit with `import { connect } from 'https://<site>/kit/hallowand.js'` and no build step. The file name has no hash, so the address stays the same between builds. The contract below applies to it unchanged.

## The kit contract (public API — apps and specs must conform exactly)

```ts
// kit/src/types.ts — exported from 'planchette'

export function connect(options: ConnectOptions): Promise<Pad>;

export interface ConnectOptions {
  app: string;                    // shown on the phone, e.g. "Last Ride"
  layout: PadLayout;              // what the phone shows and which gestures run
  mount?: HTMLElement;            // where the pairing overlay is drawn (default: document.body)
  virtual?: boolean;              // offer the virtual phone in the overlay (default: true)
  transport?: Transport;          // override, for tests
  tuning?: Partial<Tuning>;       // gesture ranges and smoothing
}

export interface Pad {
  readonly kind: 'phone' | 'virtual';
  readonly status: PadStatus;                       // 'connected' | 'reconnecting' | 'closed'
  on<E extends keyof PadEvents>(event: E, handler: (payload: PadEvents[E]) => void): () => void; // returns unsubscribe
  layout(layout: PadLayout): void;                  // replace what the phone shows
  display(patch: DisplayPatch): void;               // update read-outs on the phone
  vibrate(pattern: number | number[]): void;        // no-op where unsupported
  recenter(): void;                                 // current pose becomes neutral for tilt and point
  close(): void;
}

export interface PadEvents {
  tilt:   { steer: number; pitch: number; t: number };          // each -1..1; steer + = right
  point:  { x: number; y: number; onScreen: boolean; t: number }; // x,y 0..1 from top-left, clamped
  shake:  { strength: number; t: number };                        // 0..1
  zone:   { id: string; phase: 'down' | 'up' | 'tap'; t: number };
  status: PadStatus;
  raw:    MotionFrame;
}

export interface PadLayout {
  orientation: 'portrait' | 'landscape';
  gestures: Array<'tilt' | 'point' | 'shake'>;      // only these recognisers run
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

export type DisplayPatch = Record<string, string | number>;   // display id → value (image: data URL)

export interface MotionFrame {
  seq: number;                       // increases by 1 per frame
  t: number;                         // ms, phone clock
  alpha: number; beta: number; gamma: number;   // degrees, W3C deviceorientation
  ax: number; ay: number; az: number;           // m/s², gravity removed
  up: [number, number, number];      // unit "up" vector in device coordinates (see sensors.md)
}

export interface Tuning {
  steerMaxDeg: number;      // default 40   — angle that maps to steer = ±1
  steerDeadDeg: number;     // default 2
  pointYawDeg: number;      // default 22   — half-width of the pointing cone
  pointPitchDeg: number;    // default 13
  smoothing: number;        // default 0.5  — 0 = raw, 1 = heavy
  shakeThreshold: number;   // default 14   — m/s²
}

export interface Transport {
  host(room: string): Promise<Channel>;   // screen side
  join(room: string): Promise<Channel>;   // phone side
}
export interface Channel {
  send(data: string, opts?: { reliable?: boolean }): void;
  onMessage(handler: (data: string) => void): void;
  onClose(handler: () => void): void;
  close(): void;
}
```

### Design decisions behind the contract

- **The phone is thin.** It reads sensors, sends `MotionFrame`s and zone events, and renders whatever layout the screen sends. Apps never write phone-side code.
- **Recognisers run on the screen side**, as pure functions `(state, frame, tuning) → (state, event | null)`. That makes them property-testable and lets the virtual phone and recorded traces use the same code path.
- **Three transports behind one interface**: `peerTransport` (real phones, PeerJS), `broadcastTransport` (two tabs of one browser — local dev), `loopbackTransport` (in memory — tests and the virtual phone).
- **The virtual phone injects synthetic `MotionFrame`s** into the same pipeline. It is not a separate code path with fake events.

## Protocol

- JSON text messages, each with a `k` (kind) field. Version constant `PROTOCOL_VERSION = 1`, sent in `hello` and `welcome`.
- Phone → screen: `hello`, `motion`, `zone`, `pong`. Screen → phone: `welcome` (with layout), `layout`, `display`, `vibrate`, `ping`, `bye`.
- `motion` is sent unreliable and may be dropped or reordered; the receiver discards any frame whose `seq` is not greater than the last one seen. Everything else is sent reliable.
- `decode()` **never throws**. It returns `{ ok: true, msg }` or `{ ok: false, reason }`. Unknown kinds and wrong versions are reasons, not crashes.
- Motion is capped at 60 frames per second on the phone.

## Rooms and pairing

- Room code: 5 characters from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (no 0/O/1/I).
- Pair URL: `{origin}/kit/pad/?r={CODE}`. Broker peer id: `planchette-v1-{CODE}`.
- The phone page with no code shows a field to type the code shown under the QR.

## Testing

- Every pure module gets example tests in `tests/unit/` and, where a property is listed in its spec's design.md, a property test in `tests/property/`.
- Property tests are named after the property they check and cite the requirement, e.g. `// Property 3 (kit-protocol 2.4): decode never throws`.
- Use at least 200 runs per property (`{ numRuns: 200 }`).
- No test may touch the network, the DOM or timers that are not faked.

## Quality bar

- `npm run typecheck` and `npm test` are green before any task is marked done.
- No `any` in the kit's public types. No `// @ts-ignore`.
- No console output in production paths except one-line warnings prefixed `[planchette]`.
- Works in current Chrome, Safari (iOS 16+) and Firefox. Phone page must not depend on APIs iOS Safari lacks (Vibration, orientation lock, fullscreen).
