# Last Ride 3D world: requirements

## Introduction

Last Ride's race was drawn as a flat road trick on a 2D canvas (spec `last-ride-view`). It did not read as
3D. This spec moves the race world and the title screen to a real 3D scene drawn with WebGL through `three`:
true perspective, lit meshes, shadows, fog and glow. The race rules do not change. `apps/last-ride/src/race/`
and `apps/last-ride/src/logic/` stay as they are, and the 3D world reads the same `Frame` and `RideSnapshot`
the 2D world reads.

The look is still `.kiro/steering/design.md`: a candle-lit night, not a plastic party shop. Every colour is a
design token or a mix of tokens. Everything is made in code at load time: no model, texture or audio files.

Words used below:

- **the world**: the code in `apps/last-ride/src/view3d/` except `models/`.
- **the models**: `apps/last-ride/src/view3d/models/` (issue #42, spec `last-ride-3d-models`). The world only
  calls `buildKart`, `buildScenery`, `buildArch`, `buildMansion` and `buildObstacle`.
- **the track**: the 3D centre line of the road and the frame (position, forward, right, up) at each distance.
- **the flat world**: the 2D renderer from `last-ride-view`.
- **reduced motion**: the browser reports `prefers-reduced-motion: reduce`.

## Requirements

### Requirement 1: A track in three dimensions

**User story:** As a player, I want the road to bend, climb and fall in real space, so that I can read the
bends ahead and feel the speed.

#### Acceptance criteria

1. THE SYSTEM SHALL build the track's centre line by integrating the logic's `curvatureAt(seed, distance)`
   over distance, so that the drawn road bends the way the logic pushes the kart.
2. THE SYSTEM SHALL add hills to the track as a smooth function of distance that changes looks only, and
   SHALL bank the road into each bend.
3. WHEN asked for the frame at a distance THE SYSTEM SHALL return a position and three unit vectors
   (forward, right, up) that are at right angles to each other.
4. WHEN asked twice for the frame at the same seed and distance THE SYSTEM SHALL return the same answer,
   whatever was asked in between.
5. WHEN the distance changes by a small step THE SYSTEM SHALL move the position by no more than a small
   multiple of that step.
6. WHEN asked for the world position of a point `x` metres to the side at a distance THE SYSTEM SHALL return
   a point exactly `|x|` metres from the centre line point at that distance.
7. IF a distance, a side offset or a seed is not a finite number THEN THE SYSTEM SHALL treat it as zero and
   SHALL NOT throw.
8. THE SYSTEM SHALL keep the first metres of the track flat and straight, so the starting grid stands level.

### Requirement 2: The road

**User story:** As a player, I want a road with a surface, lines and kerbs that runs into the fog, so that it
looks like a place and not a diagram.

#### Acceptance criteria

1. THE SYSTEM SHALL draw the road as a ribbon built in chunks from at least 20 metres behind the camera to
   at least 300 metres ahead.
2. THE SYSTEM SHALL reuse a fixed pool of chunks: for any distance, the chunks in use cover the whole
   visible range, each in its own pool slot, and the pool never grows.
3. THE SYSTEM SHALL draw asphalt with grain, dashed lane lines, solid edge lines, kerb blocks in two
   alternating colours on bends, and verges that run wide into ground that reaches the horizon.
4. THE SYSTEM SHALL hide the far end of the road in fog, so that no chunk is seen appearing.
5. THE SYSTEM SHALL mark each lap line across the road and stand the bone arch just past it.

### Requirement 3: The night around the road

**User story:** As a player, I want a haunted night around me, so that the race feels like Halloween.

#### Acceptance criteria

1. THE SYSTEM SHALL draw a night sky with a gradient, stars, a huge low harvest moon with a halo and slow
   clouds.
2. THE SYSTEM SHALL draw far hills and a dead forest as silhouettes around the horizon.
3. THE SYSTEM SHALL stand the haunted mansion on a hill beside the road once in every lap.
4. THE SYSTEM SHALL place roadside scenery from the models by the same seeded rule the flat world uses
   (`sceneryAt`), on both sides, never on the road, and SHALL draw it with instanced meshes.
5. THE SYSTEM SHALL show lamp posts with pools of light, glowing pumpkins, bats, will-o'-the-wisps, falling
   leaves and ground fog.
6. WHILE reduced motion is on THE SYSTEM SHALL hold bats, leaves, wisps, clouds and fog still.

### Requirement 4: Karts and obstacles

**User story:** As a player, I want to see my kart and my rivals as solid things on the road, so that I can
judge gaps and overtakes.

#### Acceptance criteria

1. THE SYSTEM SHALL show the player's kart and each rival's kart as models from `buildKart`, placed on the
   track at their distance and side offset, facing along the road and turned by their steering.
2. THE SYSTEM SHALL call each kart's `tick` once per frame with its speed, steer, drift, boost, brake and hit.
3. THE SYSTEM SHALL show each obstacle in the snapshot as a model from `buildObstacle` at its place on the
   road, and SHALL hide a collected lantern.
4. WHILE the player cannot be hit THE SYSTEM SHALL blink the player's kart, or hold it steady when reduced
   motion is on.

### Requirement 5: The camera

**User story:** As a player, I want a camera that follows my kart and shows the road ahead, so that I can
steer by what I see.

#### Acceptance criteria

1. WHILE racing THE SYSTEM SHALL hold the camera behind and above the player's kart, looking down the road
   ahead of it.
2. THE SYSTEM SHALL keep the camera above the ground and every camera number finite, for any input.
3. WHEN the kart steers or drifts THE SYSTEM SHALL roll the camera a little into the bend.
4. WHEN a soul boost burns THE SYSTEM SHALL widen the field of view and show speed streaks.
5. WHEN the kart is hit THE SYSTEM SHALL shake the camera for a moment.
6. WHILE reduced motion is on THE SYSTEM SHALL NOT roll or shake the camera, change the field of view or
   show streaks.
7. WHILE the title screen or the finish screen is up THE SYSTEM SHALL sweep the camera slowly round the
   player's kart, behind it and never ahead of it, or hold one still view when reduced
   motion is on.
8. WHILE the countdown runs THE SYSTEM SHALL show the starting grid from a little further back and ease in.

### Requirement 6: Light and finish

**User story:** As a player, I want moonlight, shadows and glow, so that the night looks real.

#### Acceptance criteria

1. THE SYSTEM SHALL light the scene with one directional moon light that casts soft shadows, one hemisphere
   light, and at most two more real lights for the player's lanterns. Every other glow SHALL be faked with
   emissive parts, additive sprites and bloom.
2. THE SYSTEM SHALL use filmic tone mapping, sRGB output and distance fog.
3. THE SYSTEM SHALL cap the pixel ratio at 2.
4. WHEN the average frame time over a two second window is above 20 ms THE SYSTEM SHALL lower quality one
   step: first bloom off, then a smaller shadow map, then a lower pixel ratio. It SHALL never raise it again
   in the same visit.
5. THE SYSTEM SHALL NOT allocate objects in the per-frame path.

### Requirement 7: Effects

**User story:** As a player, I want to see what my kart is doing, so that drifts, boosts and hits feel good.

#### Acceptance criteria

1. WHILE the kart drifts THE SYSTEM SHALL throw sparks from the rear wheels in the colour of the boost tier.
2. WHILE a soul boost burns THE SYSTEM SHALL show a flame and a trail behind the kart.
3. WHILE the kart is off the road THE SYSTEM SHALL raise dust.
4. WHEN the kart is hit THE SYSTEM SHALL flash the edges of the screen.
5. WHILE reduced motion is on THE SYSTEM SHALL replace flying particles with steady glows.

### Requirement 8: The HUD and the screens stay

**User story:** As a player, I want the same read-outs as before, so that nothing I learned is lost.

#### Acceptance criteria

1. THE SYSTEM SHALL draw the HUD and the countdown from `last-ride-view` unchanged, on a clear 2D canvas
   stacked above the WebGL canvas.
2. THE SYSTEM SHALL keep the title text easy to read over the 3D scene (the dark gradient behind it stays).
3. WHILE the title screen is up THE SYSTEM SHALL show the scene a little out of focus, so the words come
   first.

### Requirement 9: The flat world is the fallback

**User story:** As a judge on any machine, I want the game to run even without WebGL, so that I am never
left with a blank page.

#### Acceptance criteria

1. WHERE the page address has `flat=1` THE SYSTEM SHALL use the flat world.
2. IF a WebGL context cannot be made THEN THE SYSTEM SHALL use the flat world.
3. IF the WebGL context is lost THEN THE SYSTEM SHALL switch to the flat world and keep the race running.
4. THE SYSTEM SHALL let every file of the world be imported in Node with no WebGL and no DOM.

### Requirement 10: Colours

**User story:** As the designer, I want the 3D world to use the same tokens as every other screen.

#### Acceptance criteria

1. THE SYSTEM SHALL take every colour of the world from one file that mirrors `kit/styles/tokens.css`, or
   mix it from those colours.

### Requirement 11: Views and looks on a key

**User story:** As a player, I want to pick how close I ride and what colour the night is, so that the race
looks the way I like it.

#### Acceptance criteria

1. WHEN the player presses C THE SYSTEM SHALL switch between the chase view and a close view that rides
   lower and nearer the kart, and still behind it.
2. WHEN the player presses V THE SYSTEM SHALL step to the next of three looks (harvest moon, witch light,
   blood moon), made with fog colour, light tints and tone only.
3. THE SYSTEM SHALL change the view or the look only on a key press, never by itself.

### Requirement 12: Feel (#61)

**User story:** As a first-time player, I want the road to bend often, the speed to feel alive and the karts to react when they touch, so that the race is fun to drive and never jolts.

#### Acceptance criteria

1. THE SYSTEM SHALL draw each bend of the race's road tighter than before (`TURN` up from 0.02 to 0.03 rad per metre per unit of curvature), so the road visibly winds, while the heading still never passes `HEADING_LIMIT` and a straight stays straight.
2. WHEN a rival spins after a bump THE SYSTEM SHALL turn that rival's kart once round its up axis over the spin, eased in and out, with a few sparks at the start. WHEN the view passes no spin for a rival THE SYSTEM SHALL start the same spin itself when the player's kart and that rival touch (the race's bump box).
3. WHEN the player's kart hits a hazard THE SYSTEM SHALL draw a short yaw wobble on the kart that fades with the hit glow. The rules for a hit do not change.
4. (Dropped for the Kiroween deadline, not built.) THE speed streaks SHALL follow the kart's speed as well as the boost, eased, so they grow and fade with no jump, and a boost SHALL start with a short burst of streaks (the punch).
5. (Dropped for the Kiroween deadline, not built.) WHERE the camera is given the kart's speed (an optional `speed`, 0..1 of top speed) THE SYSTEM SHALL widen the field of view a little with speed. Without it the camera is as before.
6. WITH reduced motion THE SYSTEM SHALL draw no spin turn, no wobble, no streaks and a fixed field of view (Requirement 5.6 still holds).
