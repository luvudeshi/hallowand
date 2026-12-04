# Last Ride 3D models: requirements

## Introduction

Last Ride's race moves from a flat canvas to a real 3D scene (issue #41). This spec covers the things that go in
that scene (issue #42): eight karts with riders, the roadside scenery, the bone arch, the mansion and one model per
obstacle kind. Every model is built in code with three.js at load time. There are no model files and no texture files.

The world (#41) imports everything from one file, `apps/last-ride/src/view3d/models/index.ts`. Its exports are a
fixed contract between the two issues. Axes: metres, +Y up, +Z forward, origin on the ground under the centre.

## Requirements

### Requirement 1: one kart per racer

**User story:** As a player, I want every racer to have its own kart and rider, so that I can tell who is ahead of me at a glance.

#### Acceptance criteria

1. WHEN `buildKart` is called with the player's id or any rival kind in `ROSTER` THE SYSTEM SHALL return a kart with a rider for that racer.
2. THE SYSTEM SHALL give each of the eight karts a different outline from behind and one bright colour of its own.
3. THE SYSTEM SHALL keep each kart about 1.5 m wide and 2.3 m long, with the top of the rider between 1.6 m and 1.9 m.
4. THE SYSTEM SHALL keep each kart with its rider at or under 8,000 triangles.
5. IF `buildKart` is called with an unknown id THEN THE SYSTEM SHALL return a plain kart and not throw.
6. THE SYSTEM SHALL accept a racer by kind (`'witch'`), by roster index (`'0'`), by name (`'Granny Hex'`) and the player as `'player'` or `'ghost'`.

### Requirement 2: karts move

**User story:** As a player, I want the karts to look alive, so that the race feels fast and physical.

#### Acceptance criteria

1. WHEN `tick` is called with a speed above zero THE SYSTEM SHALL turn every wheel, and a higher speed SHALL turn them further in the same time.
2. WHEN `pose.steer` is not zero THE SYSTEM SHALL turn the front wheels to that side.
3. WHEN `pose.steer` or `pose.drift` is not zero THE SYSTEM SHALL lean the body, and a drift SHALL lean it more.
4. WHILE `pose.reduced` is false THE SYSTEM SHALL bob the rider a little with `pose.time`.
5. WHILE `pose.reduced` is true THE SYSTEM SHALL not bob the rider and SHALL not flicker any glow.
6. WHEN `pose.hit` is above zero THE SYSTEM SHALL squash the body by an amount that follows `pose.hit`.
7. WHEN `pose.brake` is true THE SYSTEM SHALL light the brake glow.
8. WHEN `pose.boost` is above zero THE SYSTEM SHALL show soul flames that grow with `pose.boost`.
9. THE SYSTEM SHALL not allocate objects inside `tick`.
10. IF any number in the pose is not finite THEN THE SYSTEM SHALL treat it as zero, so every transform stays finite.

### Requirement 3: roadside scenery

**User story:** As a player, I want a graveyard at the side of the road, so that the night feels like Halloween.

#### Acceptance criteria

1. THE SYSTEM SHALL build ten kinds: tombstone, cross, dead tree, pumpkin, lamp post, fence, mausoleum, scarecrow, candles and coffins.
2. THE SYSTEM SHALL give each kind four variants (0 to 3) with shapes that differ.
3. THE SYSTEM SHALL return 1 to 3 parts per variant, each one geometry with one material, so the world can instance them.
4. THE SYSTEM SHALL report a footprint radius and a height that contain the geometry.
5. WHERE a kind glows (pumpkin, lamp post, candles) THE SYSTEM SHALL return a glowing part and a `light` with colour, height and strength.
6. THE SYSTEM SHALL keep each variant at or under 1,200 triangles.
7. WHEN `buildScenery` is called twice with the same kind and variant THE SYSTEM SHALL return the same geometry.
8. IF the variant is outside 0 to 3 or not a whole number THEN THE SYSTEM SHALL wrap it into range and not throw.

### Requirement 4: the arch and the mansion

**User story:** As a player, I want a start line and a landmark, so that a lap has a beginning and the place has a story.

#### Acceptance criteria

1. WHEN `buildArch(roadWidth)` is called THE SYSTEM SHALL return a bone arch whose posts stand outside the road and whose span clears a kart by at least 3 m.
2. THE SYSTEM SHALL hang two glowing lanterns on the arch.
3. THE SYSTEM SHALL keep the arch at or under 4,000 triangles.
4. WHEN `buildMansion()` is called THE SYSTEM SHALL return a house about 30 m wide with crooked towers, steep roofs, a porch and lit windows that glow.
5. THE SYSTEM SHALL keep the mansion at or under 10,000 triangles.
6. IF `roadWidth` is not a finite positive number THEN THE SYSTEM SHALL use a default width and not throw.

### Requirement 5: obstacles

**User story:** As a player, I want what I see to be what I hit, so that a crash feels fair.

#### Acceptance criteria

1. THE SYSTEM SHALL build one model for each key of `OBSTACLE_SPECS`.
2. THE SYSTEM SHALL size each model so its width is within the spec's `halfWidth` on each side (a small overhang of 15% is allowed for glow and wisps).
3. THE SYSTEM SHALL keep each obstacle at or under 1,500 triangles.
4. IF `buildObstacle` is called with an unknown kind THEN THE SYSTEM SHALL return a tombstone and not throw.

### Requirement 6: materials and rules for every model

**User story:** As the builder of the world, I want every model to follow the same rules, so that light, bloom and shadows work without special cases.

#### Acceptance criteria

1. THE SYSTEM SHALL use `MeshStandardMaterial`, with vertex colours where one mesh has several colours.
2. THE SYSTEM SHALL mark every glowing mesh with `userData.glow = true` and an emissive strength of 2 or more.
3. THE SYSTEM SHALL set `castShadow` and `receiveShadow` on its own meshes.
4. THE SYSTEM SHALL put no lights inside a model.
5. THE SYSTEM SHALL build every model in Node with no `document` and no WebGL.
6. THE SYSTEM SHALL take its colours from one palette file that mirrors `kit/styles/tokens.css`.
7. THE SYSTEM SHALL have no NaN in any vertex position.

### Requirement 7: a gallery for looking at the models

**User story:** As the owner, I want one page that shows every model, so that I can judge the shapes before they go in the race.

#### Acceptance criteria

1. WHEN the dev server serves `apps/last-ride/src/view3d/models/gallery.html` THE SYSTEM SHALL show every model in rows on a dark stage with a moon light, soft shadows, a ground plane and name labels.
2. WHEN the address has `?only=<name>` THE SYSTEM SHALL show that one model, large.
3. WHILE the page is open THE SYSTEM SHALL turn the models slowly, unless reduced motion is on.
4. THE SYSTEM SHALL keep the gallery out of the build inputs, so it does not ship.
