# Last Ride 3D world: design

## Overview

The world is a second renderer with the interface the flat renderer already has (`resize`, `draw(frame)`).
It draws the scene with `three` on a WebGL canvas and the unchanged HUD on a clear 2D canvas above it. The
app picks a renderer once, through one function, and can fall back to the flat one at any time.

All maths that decides where things are (track, camera, chunk pool, quality steps, scenery placement) lives
in pure files with no `three` scene and no DOM, so it is property-tested in Node. The files that touch
WebGL stay thin and build nothing until `makeRenderer3d` is called in a browser.

## Architecture

```
view/app.ts ── makeWorldRenderer(hudCanvas, makeRenderer) ── view3d/pick.ts
                                                     ├─ flat: view/renderer.ts (2D, as before)
                                                     └─ 3D:   view3d/renderer3d.ts
view3d/renderer3d.ts
  ├─ track.ts      pure   centre line, frames, surface heights
  ├─ camera.ts     pure   chase, orbit and countdown camera
  ├─ chunks.ts     pure   which road chunks are needed, which pool slot each uses
  ├─ quality.ts    pure   the adaptive quality steps
  ├─ placement.ts  pure   scenery items of one chunk, in the models' kinds
  ├─ palette3d.ts  pure   token mirror as numbers, and mixes
  ├─ road.ts       three  pooled ribbon chunks, lap line
  ├─ sky.ts        three  dome, stars, moon, clouds, silhouette rings, mansion hill
  ├─ scenery.ts    three  instanced roadside models, glow points, light pools
  ├─ actors.ts     three  karts and obstacles from the models
  ├─ particles.ts  three  sparks, flame, dust, leaves, wisps, fog, bats, speed streaks
  └─ models/       three  issue #42 (not part of this spec)
```

Axes follow the models contract: metres, +Y up, +Z forward at distance 0, so the driver's right is -X.

## Components and interfaces

```ts
// track.ts
export interface Vec3 { x: number; y: number; z: number }
export interface TrackFrame { position: Vec3; forward: Vec3; right: Vec3; up: Vec3 }
export interface Track {
  readonly seed: number;
  /** Writes the frame at `distance` into `out` and returns it. */
  frameAt(distance: number, out?: TrackFrame): TrackFrame;
  /** A point `lateral` metres to the right of the centre line, on the banked road plane. */
  toWorld(distance: number, lateral: number, out?: Vec3): Vec3;
  /** A point on the ground: the banked road near the centre, falling away to the verge far out. */
  surface(distance: number, lateral: number, out?: Vec3): Vec3;
  heading(distance: number): number; // radians, + = turned right
}
export function makeTrack(seed: number, curvature: (seed: number, distance: number) => number): Track;
export function hillAt(distance: number): number;

// camera.ts
export interface CameraInput {
  mode: 'chase' | 'orbit';
  distance: number; lateral: number; // the player's kart
  time: number; lean: number; slide: number; boost: number; hit: number;
  countdown: number; // seconds left, 0 once racing
  close: boolean; // the close chase view
  reduced: boolean;
}
export interface CameraPose { position: Vec3; target: Vec3; up: Vec3; fov: number }
export function cameraPose(track: Track, input: CameraInput, out?: CameraPose): CameraPose;

// chunks.ts
export const CHUNK_LENGTH = 20; export const BEHIND = 30; export const AHEAD = 300; export const POOL = 18;
export function visibleChunks(distance: number): { first: number; count: number };
export function slotOf(chunk: number): number;

// quality.ts
export interface Quality { level: 0 | 1 | 2 | 3; elapsed: number; frames: number; settled: boolean }
export function stepQuality(q: Quality, frameSeconds: number): Quality;
export function settingsOf(level: number, devicePixelRatio: number): { bloom: boolean; shadowSize: number; pixelRatio: number };

// placement.ts
export interface Placed { kind: SceneryKind; variant: number; distance: number; lateral: number; scale: number; turn: number }
export function placeChunk(chunk: number, lapLength: number, halfWidth: number): Placed[];

// renderer3d.ts
export function makeRenderer3d(world: HTMLCanvasElement, hud: HTMLCanvasElement, onLost: () => void): Renderer | null;

// pick.ts
export function wantsFlat(search: string): boolean;
export function makeWorldRenderer(hud: HTMLCanvasElement, makeFlat: (canvas: HTMLCanvasElement) => Renderer): Renderer;
```

### Track

- Heading: `dθ/ds = turnRate(c(s), θ)`, integrated from 0 in fixed 0.25 m steps and cached at every
  metre. `turnRate` is `TURN * c` (`TURN = 0.02` rad/m per unit of curvature, the bend the flat world
  drew, so the feel matches), made gentler when the bend turns the road further from where it began and a
  little sharper when it turns back. The heading never passes `HEADING_LIMIT = 1.2` rad, so the moon stays
  ahead. A bend never changes side and a straight stays straight.
- The cache only ever grows from the start, and each sample depends only on the ones before it, so a frame
  is a pure function of seed and distance. Distances at or below 0 are a straight, flat line.
- Hills: `hillAt(s)` is a sum of three sines, faded in over the first 80 m.
- Bank: the road rolls by `-BANK * c(s)` about its forward axis.
- `toWorld(d, x) = position(d) + right(d) * x`.

### Camera

- Chase: the camera sits at the track frame 7.5 m behind the kart, 3 m above the surface, and looks at a
  point 16 m ahead of the kart. Lean, drift and the road's bank roll its up vector. Boost widens the field
  of view. A hit adds a bounded shake. With reduced motion: up is exactly +Y, no shake, fixed field of view.
- Orbit: a slow sweep at 8.5 m behind the kart and to its left, aimed a little to the kart's side so the
  kart sits in the right half of the picture, clear of the title text, with the moon above it. The camera never
  goes ahead of the kart, where the rivals stand on the grid. With reduced motion the angle is fixed.
- Countdown: the chase camera starts further back and higher and eases in as the count runs out.
- Close view (`close: true`, the C key): the chase camera 5 m behind and 2.1 m up, looking 12 m ahead.

### Road chunks

- Chunk `i` covers distances `[20 i, 20 (i + 1)]`. A slot holds chunk `i` when `slotOf(i) = i mod POOL`.
  A slot is rebuilt in place (same buffers) when the chunk it should hold changes.
- Fog (`FogExp2`) reaches full strength before 300 m, so the far chunk is never seen arriving.

### Light and finish

- One `DirectionalLight` with a filtered (PCF) shadow map whose box follows the camera in whole texels, one
  `HemisphereLight`, two `SpotLight`s on the player's kart. ACES tone mapping, sRGB output.
- Bloom: `EffectComposer` with `RenderPass`, `UnrealBloomPass` and `OutputPass`. Glowing parts have emissive
  strength of 2 or more, so a bloom threshold near 1 picks them up and leaves lit surfaces alone.
- Quality steps: 0 full, 1 no bloom, 2 shadow map 1024, 3 pixel ratio 1.
- Title: the WebGL canvas gets a 2 px CSS blur (and a 2 % scale to hide the blur's clear edge) while the
  title screen is up. It is set once when the screen changes, not every frame.
- Looks (the V key): `LOOKS3` in `palette3d.ts` holds three gradings, each a fog colour, a moon light tint,
  two sky light tints, a tint for the sky dome and the moon, and an exposure. The first is the default.
  A look changes at once on the key press; nothing fades or cycles by itself.

## Data models

`Frame`, `Renderer` and `RideSnapshot` come unchanged from `apps/last-ride/src/view/`.

## Assumptions about the models (issue #42)

- `buildKart(id)` takes the race's rival kind (`witch`, `skeleton`, `pumpkin`, `vampire`, `mummy`,
  `scarecrow`, `reaper`) and `ghost` for the player. An unknown id gives a plain kart, so a wrong guess
  still draws.
- A model's origin is on the ground under its centre, +Z is forward.
- Scenery parts can go straight into an `InstancedMesh`.

## Correctness properties

1. **Frames are orthonormal.** For any seed and distance, `forward`, `right` and `up` each have length 1 and
   each pair has dot product 0, within 1e-9. _Validates: 1.3_
2. **The track is continuous.** For any seed, distance and step `h` in (0, 2], the positions at `d` and
   `d + h` are no more than `1.5 h` apart. _Validates: 1.5_
3. **Side offsets are exact.** For any seed, distance and offset `x`, `toWorld(d, x)` is `|x|` from
   `frameAt(d).position`, within 1e-9. _Validates: 1.6_
4. **The track is a pure function.** For any seed and any list of distances, asking in any order, on a
   fresh track or a used one, gives the same frames. _Validates: 1.4_
5. **Hostile numbers are safe.** For any seed, distance and offset, including NaN and the infinities, every
   number of the frame is finite. _Validates: 1.7_
6. **The camera is above the ground and finite.** For any camera input, every number of the pose is finite
   and the camera is at least 1 m above the track surface below it. _Validates: 5.2_
7. **The chase camera is behind the kart.** For any chase input, in the chase view or the close view, the
   camera lies behind the plane through the kart at right angles to the road. _Validates: 5.1, 11.1_
8. **Reduced motion is calm.** For any input with `reduced`, the pose's up is exactly (0, 1, 0), the field
   of view is the base one, and the pose does not depend on `hit`, `lean`, `slide` or `boost`. In orbit
   mode it does not depend on `time` either. _Validates: 5.6, 5.7_
9. **Chunks cover the view.** For any distance, the chunks from `visibleChunks` cover
   `[d - BEHIND, d + AHEAD]`, are no more than `POOL`, and no two share a slot. _Validates: 2.1, 2.2_
10. **Quality only falls.** For any run of frame times, the level never goes down in number, and it goes up
    only after a two second window whose average is above 20 ms. _Validates: 6.4_
11. **Scenery keeps off the road.** For any chunk, every placed item is at least `CLEAR` (2.6 m) beyond the
    road edge, where no kart can reach it, inside the chunk, and the same on every call. _Validates: 3.4_

## Error handling

- `makeRenderer3d` returns `null` when no WebGL context can be made. `makeWorldRenderer` then returns the
  flat renderer.
- On `webglcontextlost` the world calls `onLost`; the picker hides the WebGL canvas and sends every later
  `resize` and `draw` to the flat renderer on the HUD canvas.
- A throw while building the scene is caught once, reported as one `[planchette]` warning, and treated as
  "no WebGL".
- Non-finite inputs to the pure files are treated as zero.

## Testing strategy

- Property tests (fast-check, 200+ runs each) for properties 1 to 11 in
  `tests/property/last-ride-3d.property.test.ts`.
- Example tests in `tests/unit/last-ride-3d.test.ts`: the start of the track is flat and straight, the
  quality steps in order, `wantsFlat`, and that every world file imports in Node and `makeRenderer3d` is a
  function (no WebGL is touched at import).
- The picture is checked by eye in the browser at 1280x720, with a frame-rate count and the WebGL renderer
  name written next to it.

## Feel (#61)

- **Track.** `TURN` 0.02 → 0.03. The drawn bend is a look only: the race's push and drift read the logic's curvature, which is unchanged until `road.ts` allows more (see the race spec's notes and the diff sent for #6). `turnRate` still eases away from `HEADING_LIMIT`, so Properties 1 to 4 hold as they are.
- **Spin in `actors.ts`.** Each rival slot keeps `spin` (seconds left). It is set from the rival's own `spin` field when the snapshot carries one (0..1 share), otherwise when the player's kart and the rival overlap by the race's bump box (`|dz| < 3.2`, `|dx| < 1.6`) and no spin is running. The yaw added is `2π × smooth(1 − spin / SPIN_SECONDS)`. Mirrors `SPIN_SECONDS` of `race/constants.ts` in one constant with a comment. Eight sparks are asked for through `onSpin`, a callback the renderer may set.
- **Wobble.** The player's kart gets `sin(time × 30) × 0.22 × hit` of extra yaw while the hit glow lasts.
- **Streaks in `particles.ts`.** The ambient layer keeps a smoothed speed from the distance it is given each frame (`speed += (measured − speed) × min(1, dt × 4)`), and the streak strength is `max(boost, speedShare − 0.55)`-shaped, plus a punch that jumps to 1 when the boost rises past 0.05 and decays over 0.35 s.
- **Camera.** `CameraInput.speed?: number`. The chase field of view adds `SPEED_FOV × speed` (4 degrees). Reduced motion keeps the base field of view.
- **Property 12: The feel effects are bounded.** For any camera input with any `speed`, the field of view is within `BASE_FOV`..`BASE_FOV + BOOST_FOV + SPEED_FOV`, and with `reduced` it is `BASE_FOV`. For any seed the drawn heading still keeps within `HEADING_LIMIT`. _Validates: 12.1, 12.5, 12.6_
