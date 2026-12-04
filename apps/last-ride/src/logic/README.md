# Last Ride game logic

The pure heart of the game: no canvas, no DOM, no timers. It runs in Node, which is how it is tested.

```ts
import { createGame, step } from './logic';

let state = createGame(seed);                          // same seed, same road
state = step(state, { steer: 0.3, gas: true, brake: false }, dt); // dt in seconds, clamped to 0.1
for (const e of state.events) { /* 'hit' | 'lantern' | 'offroad' | 'gameover' */ }
```

- `step` returns a new state and never changes the one you pass in. `state.events` lists only what happened in that step.
- Units are metres and seconds. `state.x` is metres from the road centre (+ = right), `state.distance` is metres driven.
- Obstacles have a `z` (metres along the road). Draw those with `z - state.distance` ahead of the hearse.
- `createGame(seed, { curveScale: 0 })` gives a straight road, useful for tests.
- Every tunable number is in `constants.ts`.

Spec: `.kiro/specs/last-ride-logic/` (requirements, design with numbered correctness properties, tasks).
Tests: `tests/unit/last-ride-*.test.ts`, `tests/property/last-ride-*.property.test.ts`.
