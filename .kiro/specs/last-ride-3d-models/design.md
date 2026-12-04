# Last Ride 3D models: design

## Overview

Every model is made from a few simple building blocks (rounded boxes, lathes, tubes along a curve, spheres) that are
coloured per vertex and merged into as few meshes as possible. A kart ends up as a handful of meshes in a small tree
of groups, so `tick` only has to change a few transforms and a few material numbers. A scenery variant ends up as one
to three merged geometries with no tree at all, so the world can put each part straight into an `InstancedMesh`.

Nothing here needs a canvas or WebGL. Building is plain maths on typed arrays, so the tests run in Node.

## Architecture

```
apps/last-ride/src/view3d/models/
  index.ts        the contract: the five build functions (the only file the world imports)
  types.ts        the contract's types
  palette.ts      colour numbers, mirrored once from kit/styles/tokens.css
  kit.ts          building blocks: Sculpt (collect, colour, transform, merge), rounded box, lathe, tube,
                  prism, shared materials, a seeded random
  karts/
    rig.ts        the shared kart rig: groups, wheels, flames, brake glow, and the one `tick`
    parts.ts      parts many karts share: wheels, lantern, axles, tail lights, arms
    ghost.ts witch.ts skeleton.ts pumpkin.ts vampire.ts mummy.ts scarecrow.ts reaper.ts plain.ts
    index.ts      id lookup and `buildKart`
  scenery/
    shared.ts stones.ts trees.ts pumpkins.ts ironwork.ts buildings.ts figures.ts candles.ts coffins.ts
    index.ts      `buildScenery`, `SCENERY_KINDS`; measures `radius` and `height` from the built geometry
  arch.ts         `buildArch`
  mansion.ts      `buildMansion`
  obstacles.ts    `buildObstacle`
  gallery.html, gallery.ts   the dev-only viewing page
```

Imports go one way: `index.ts` → the builders → `kit.ts`, `palette.ts`, `types.ts` → `three`. The only imports from
outside the folder are `ROSTER` (`../../race`) and `OBSTACLE_SPECS` (`../../logic`).

## Components and interfaces

The public interface is the contract between #41 and #42, copied into `index.ts` word for word:

```ts
export interface KartPose { time: number; speed: number; steer: number; drift: number; boost: number; brake: boolean; hit: number; reduced: boolean }
export interface KartModel { root: Group; tick(pose: KartPose, dt: number): void; dispose(): void }
export function buildKart(racerId: string): KartModel;
export type SceneryKind = 'tombstone' | 'cross' | 'dead-tree' | 'pumpkin' | 'lamp-post' | 'fence' | 'mausoleum' | 'scarecrow' | 'candles' | 'coffins';
export const SCENERY_KINDS: readonly SceneryKind[];
export interface SceneryPart { geometry: BufferGeometry; material: Material; castShadow: boolean }
export interface SceneryModel { parts: SceneryPart[]; radius: number; height: number; light: { color: number; height: number; strength: number } | null }
export function buildScenery(kind: SceneryKind, variant: number): SceneryModel;
export function buildArch(roadWidth: number): Group;
export function buildMansion(): Group;
export function buildObstacle(kind: string): Group;
```

Two additive exports, for the gallery and the tests: `RACER_IDS` (the eight ids `buildKart` knows, player first) and
`SCENERY_VARIANTS` (4).

### Racer ids

`ROSTER` entries have a `kind` and a `name`, and a rival's numeric `id` is its index. `buildKart` therefore accepts,
after trimming and lower-casing: the kind (`'witch'`), the index (`'0'` to `'6'`), the name (`'granny hex'`), and
`'player'`, `'ghost'` or `'you'` for the player's ghost. Anything else gives the plain kart.

### The building blocks (`kit.ts`)

```ts
interface Place { p?: readonly [number, number, number]; r?: readonly [number, number, number]; s?: number | readonly [number, number, number] }
class Sculpt {
  add(geometry: BufferGeometry, color: number, at?: Place): this; // bake the colour into vertices, apply the transform
  box(w: number, h: number, d: number, color: number, at?: Place): this;
  rbox(w: number, h: number, d: number, bevel: number, color: number, at?: Place): this;
  ball(r: number, color: number, at?: Place): this;
  cyl(rTop: number, rBottom: number, h: number, color: number, at?: Place, sides?: number): this;
  cone(r: number, h: number, color: number, at?: Place, sides?: number): this;
  lathe(profile: ReadonlyArray<readonly [number, number]>, color: number, at?: Place, sides?: number): this;
  tube(points: ReadonlyArray<readonly [number, number, number]>, radius: number, color: number, at?: Place, taper?: number): this;
  build(): BufferGeometry;            // one non-indexed geometry with position, normal and color
  mesh(material: Material): Mesh;
}
function matte(): MeshStandardMaterial;                 // vertex-coloured, shared by every solid part
function glowMaterial(color: number, strength?: number): MeshStandardMaterial; // emissive
function triangles(target: Object3D | BufferGeometry): number;
```

### The kart rig (`karts/rig.ts`)

```
root
├─ lean            rolls into bends and drifts, squashes on a hit
│  ├─ body         merged kart body (vertex colours)
│  ├─ bodyGlow     merged glowing parts of the body (lanterns, eyes on the kart)
│  ├─ rider        bobs
│  │  ├─ riderMesh
│  │  └─ riderGlow
│  ├─ brake        glow mesh, emissive follows pose.brake
│  └─ flames       cones at the exhausts, scale follows pose.boost
└─ wheels[4]       pivot (steers, front only) → spin (rotates on X) → wheel mesh
```

Wheels stay on the ground and do not lean. `tick` writes only numbers into existing objects.

## Data models

- `KartSpec`: what a kart file hands to the rig: body `Sculpt`, body glow `Sculpt` and its colour, rider `Sculpt`, rider
  glow, wheel radius, width and positions, exhaust positions, brake light positions, flame colour.
- `SceneryModel`, `SceneryPart`: as in the contract.
- Glow colours: ember for fire and lamps, spectral for souls and ghost light, blood for brake lights.

## Correctness properties

1. **Finite transforms.** For any pose made of finite numbers, and any `dt` from 0 to 1, after `tick` every position, rotation and scale in the kart is finite. _Validates: 2.1 to 2.8, 2.10_
2. **Bad numbers are safe.** For any pose where numbers may be NaN or infinite, after `tick` every transform is still finite. _Validates: 2.10_
3. **Reduced motion is still.** For any two times and any pose with `reduced` true, the rider's transform and every glow strength are the same after a tick at each time. _Validates: 2.5_
4. **Faster turns further.** For any two speeds 0 ≤ a < b and the same `dt` > 0, a fresh kart ticked at b has turned its wheels further than one ticked at a. _Validates: 2.1_
5. **Same in, same out.** For any scenery kind and any variant number, two builds give equal position arrays, and the variant wraps into 0 to 3. _Validates: 3.7, 3.8_
6. **Models stay in their box.** For any scenery kind and variant, every vertex is within `radius` of the Y axis (in the ground plane) and between 0 and `height`. _Validates: 3.4_
7. **The arch fits any road.** For any road width from 4 m to 30 m, the arch has no vertex over the road below 3 m, is finite, and stays under its triangle limit. _Validates: 4.1, 4.3, 4.6_
8. **Unknown names fall back.** For any string, `buildKart` and `buildObstacle` return a model and do not throw. _Validates: 1.5, 5.4_

## Error handling

- Unknown racer id: the plain kart. Unknown obstacle kind: the tombstone obstacle. Neither logs.
- Variant not a whole number or out of range: floored and wrapped into 0 to 3. NaN becomes 0.
- A bad `roadWidth`: 12 m.
- Non-finite pose numbers are read as 0, and every pose number is clamped to its range before use.
- `dispose` frees the kart's own geometries and its own materials. Shared materials are left alone.

## Testing strategy

- Unit tests (`tests/unit/last-ride-3d-models-karts.test.ts`, `-scenery.test.ts`, `-landmarks.test.ts`): every racer, every scenery kind and variant, the arch, the mansion
  and every obstacle builds; no NaN; bounding box inside the contract's sizes; triangle count under the limit; a glow
  mesh where the contract says it glows; no lights inside; variants differ from each other; fallbacks.
- Property tests (`tests/property/last-ride-3d-models-karts.property.test.ts`, `-scenery.property.test.ts`, `-landmarks.property.test.ts`), 200 or more runs each, for Properties 1 to 8.
- Looks are checked by eye on the gallery page at 1280 by 720: each kart from behind and from the front quarter.

## Which way things face

- Karts drive towards +Z. A rival is seen from its -Z side, so each kart's own colour and outline are strongest there.
- Scenery, the arch and the mansion show their front to +Z. A fence runs along X. The world turns them to face the road.
- Obstacles show their face to -Z, towards the kart that is driving at them.

## Assumptions about the world (#41)

- The world adds `KartModel.root` to its scene and sets position and quaternion. It does not scale it.
- The world fakes light from `SceneryModel.light` and from meshes with `userData.glow`.
- The world calls `tick` once per frame per kart, with `dt` in seconds.
