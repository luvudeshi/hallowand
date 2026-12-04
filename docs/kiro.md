# How Kiro was used to build Planchette

> Living document. Every merged pull request adds its Kiro notes here. The final version becomes the "How we used Kiro" section of the Devpost submission.

## The short version

Planchette was built **spec-first by a team of Kiro CLI agents working in parallel**, coordinated through a GitHub project board. The whole kit API was written down in a steering doc before any code existed, so the kit and both apps could be built at the same time by different agents without stepping on each other.

| Kiro feature | How we used it | Where |
|---|---|---|
| **Steering** | Seven always-on docs: product, tech (incl. the kit's public API as a contract), structure, sensor conventions, design and voice, collaboration rules | `.kiro/steering/` |
| **Specs** | One spec per board issue — EARS requirements, design with numbered correctness properties, task list — written and committed before code | `.kiro/specs/*/` |
| **Property-based testing** | Every correctness property in a spec became a fast-check test (200+ runs). 621 tests on `main` by 01:15 | `tests/property/` |
| **Kiro CLI** | Each issue built by its own non-interactive Kiro CLI agent in its own git worktree, several running at once | — |
| **Hooks** | Run related tests on save; contract guard on the kit API; new-gesture scaffold; secret scan that blocks a write containing a key (`preToolUse`) | `.kiro/hooks/`, `.kiro/agents/builder.json` |
| **Custom agents** | `builder` (workspace file tools, may run typecheck/tests, protected paths always prompt) and `reviewer` (read-only, allow-listed git commands) | `.kiro/agents/` |
| **MCP** | Context7 documentation server, loaded for `builder`, deliberately not for `reviewer` | `.kiro/settings/mcp.json` |

## How the work was organised

1. **Steering before code.** The first commit contains no code at all: just steering. `tech.md` pins the kit's public TypeScript API (`connect()`, `Pad`, `PadLayout`, events) and the wire protocol. `sensors.md` pins the maths for turning phone orientation into steering and pointing, including the iPhone/Android sign differences.
2. **Board issues own files.** Thirteen issues, each listing the exact files it owns. A Kiro agent claims an issue on the board, builds it on a `task/<n>-<slug>` branch in its own worktree, and only touches its files. Rules in `AGENTS.md`, also loaded into every Kiro session through `.kiro/steering/collaboration.md`.
3. **Spec → tasks → commits.** Each agent writes `requirements.md`, `design.md` and `tasks.md`, commits the spec, then implements tasks in order — type check and tests after every task, one commit per task.
4. **Review and merge.** Each branch is checked (type check, tests, Kiroween rules check) and merged by squash.

## Per-feature notes

### Kit: protocol and room codes (#1, PR #14)

- **Spec shaped the code.** Writing the design first forced the exact message fields, that only `hello`/`welcome` carry a version, and the validation order kind → version → fields. One correctness property ("a wrong version beats every other fault") exists only because that order was written down as a requirement.
- **Steering changed decisions.** `tech.md`'s "decode never throws" became three layers of defence and a property that feeds `decode` arbitrary JSON values and corrupted valid messages. Its "discard any motion frame whose seq is not greater" exposed a reconnect hazard (a reconnected phone restarts at 0), now written into the design for the screen-side issue.
- **The spec step caught bugs before code existed:** JSON cannot carry `-0`; `JSON.parse('1e999')` is `Infinity`; a display patch keyed `__proto__` could change an object's prototype; `'ß'.toUpperCase()` is `'SS'`, which would have turned non-codes into valid room codes.
- **Property testing found a gap in the tests.** A mutation check (seven deliberately injected bugs) showed one bug was caught only by a hand-written unit test, because random strings almost never contain `ß`. The agent added a property drawing from tricky Unicode; it now catches the bug. 25 properties, 200 runs each.

### Last Ride: game logic (#6, PR #17)

- **The spec changed the API.** Writing "zero steer on a straight road keeps the lane" as a requirement *before* code showed it is false on a curving road, so `createGame` gained a `curveScale` option. "Obstacles depend only on the seed" is why spawning always draws four random numbers per slot; "a long step cannot skip an obstacle" is why collision sweeps the whole step.
- **Steering changed decisions.** `structure.md`'s "pure logic is separate from the DOM" ruled out `Math.random` and clocks: the random state lives inside the game state, making the game fully deterministic and replayable.
- **The spec was wrong twice and was fixed before the tests were committed** — two correctness properties overstated what the timing allows; writing the property tests exposed both.
- **A coverage guard caught vacuous properties.** The first generators never produced a collision, so the lives and invulnerability properties were passing without testing anything. Longer, gas-heavy runs fixed that.

### Kit: transports (#2, PR #18)

- **Spec → testable design.** Writing the interfaces first produced three injection points (BroadcastChannel, PeerJS factory, wire), so every transport runs in Node tests with no network — exactly what `tech.md` requires.
- **Property 3 ("close fires once, never after a message") shaped the core**: a single ordered queue with a close marker instead of separate message and close paths.
- **The spec stayed truthful.** A property first claimed a third browser tab "sees none" of a pair's messages; real BroadcastChannel delivers to every tab, so the property was rewritten to what actually matters: a third tab cannot change what the pair sees.
- **Surprise found while specifying:** PeerJS's `reliable: false` only makes a channel unordered, not lossy, so the protocol's sequence-number check (from #1) is what makes motion streaming safe.

### Clicker: deck logic, PDF rendering, sample deck (#8, PR #19)

- 134 tests across the repo at merge time, with properties for slide bounds, ink coordinates, timer formatting, notes storage and PDF fitting. Property tests found float-precision overshoot in the PDF fit-to-box maths and an overflow on extreme inputs; both fixed.

### Kit: sensors, filters and gestures (#3, PR #21)

- **The spec changed the code before code existed.** Asking "what happens on a bad frame?" while writing the interfaces produced three requirements nobody had asked for: stale acceleration is zeroed (a stalled motion stream would otherwise repeat one spike as endless shakes), calibration never stores NaN, and non-finite timestamps are rejected.
- **A property found an error in the spec.** The throttle bound in `design.md` (`floor(D/I) + 1` frames per window) only held for windows starting at the first frame; writing the property exposed it, and the spec, requirement and code were corrected to `+ 2`.
- **Mutation testing exposed vacuous properties.** fast-check doubles are spread by exponent, so `num(0, 600)` almost always produced values near 1e-80 — properties reported 200 passing runs while barely moving. Twenty-plus deliberate code mutations revealed it; new generators spread values evenly and include the range edges, and every mutation is now caught.
- **Steering made the platform differences tractable.** `sensors.md` (derive orientation only from beta/gamma because iPhone and Android acceleration signs are opposite; feature-detect the iOS permission, never sniff the user agent) defined the code's structure and its test seams.

### Kiro setup: hooks, agents, MCP (#11, PR #22)

- **Hooks tested live.** The `builder` agent was asked to write a file containing a fake AWS key: its own `preToolUse` secret-scan hook blocked the write and told the model why. `kiro-cli mcp list` confirmed Context7 loads for `builder` and not for `reviewer`.
- **Property tests found two real bugs in the hooks.** A Google-style key ending in `-` slipped past the scanner (no word boundary after `-`), and the run-related-tests matcher accepted a file with an empty name (`kit/src/gestures/.ts`). Both found by shrunk counterexamples, both fixed.
- **Collaboration rules shaped the hooks.** The new-gesture hook only writes into files its own issue owns; otherwise it hands the text to the owning issue — a hook that silently edited another team's file would have broken the claim protocol.

### More from Clicker deck logic (#8)

- Property `Ink stays in the unit square` shrank to `y = -0`: `clamp01(-0)` returned `-0` because `-0 < 0` is false. A unit test found `960 × (500/960)` = `500.00000000000006`, one float step wider than the box. Both fixed; the property now allows no tolerance.
- Writing the spec found a build problem early: the sample deck's planned path was not served by Vite, so the agent added a requirement and an asset-import loader instead of changing shared config.

## Pre-existing work

None. The repository was created on 4 December 2026. Only standard open source libraries from npm are used (listed in `.kiro/steering/tech.md`).
