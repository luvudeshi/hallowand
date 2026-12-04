# How Kiro was used to build Hallowand

> Living document. Every merged pull request adds its Kiro notes here. The final version becomes the "How we used Kiro" section of the Devpost submission.

## The short version

Hallowand was built **spec-first by a team of Kiro CLI agents working in parallel**, coordinated through a GitHub project board. The whole kit API was written down in a steering doc before any code existed, so the kit and both apps could be built at the same time by different agents without stepping on each other.

| Kiro feature | How we used it | Where |
|---|---|---|
| **Steering** | Seven always-on docs: product, tech (incl. the kit's public API as a contract), structure, sensor conventions, design and voice, collaboration rules | `.kiro/steering/` |
| **Specs** | One spec per board issue — EARS requirements, design with numbered correctness properties, task list — written and committed before code | `.kiro/specs/*/` |
| **Property-based testing** | Every correctness property in a spec became a fast-check test (200+ runs). 1,202 tests on `main` at 02:10 PT, 1,910 at 04:20 PT | `tests/property/` |
| **Kiro CLI** | Each issue built by its own non-interactive Kiro CLI agent in its own git worktree, several running at once | — |
| **Kiro IDE** | Spec panel and "Start task" in Supervised mode: Kiro ran a spec's tasks one by one, each command approved by hand, and ticked them in `tasks.md` | `.kiro/specs/hallowand-alias/` (`tasks.meta.json` is the IDE's execution record) |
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

### Kit: phone controller page (#5, PRs #34 and #37)

- Spec first (`.kiro/specs/kit-pad/`: EARS requirements, 15 numbered correctness properties, 19 tasks). The spec commit comes before any code.
- `structure.md`'s "pure logic stays apart from the DOM" gave the pad a reducer: every touch, message and timer is a pure step, and the properties run against the real `kit/src/gestures/zones.ts` from #3.
- **`design.md` turned into a test.** `pad-css.test.ts` reads `kit/styles/pad.css` and fails on a hex colour, an unknown token, text under the size floor, a transition that is not a transform, or motion outside the reduced-motion block.

### Kit: `connect()`, pairing overlay and virtual phone (#4, PRs #35 and #43)

- Spec first (`.kiro/specs/kit-screen/`: 15 numbered correctness properties). The session is a pure reducer, and properties 1 to 15 run it against the real #3 recognisers and the real #2 loopback transport.
- **Cross-team review set the design.** Reviews of #18 and #21 by the other side produced: a new transport object per attempt, re-hosting on close, retrying `unavailable-id`, resetting the last-seen `seq` on every `hello` (the reconnect hazard first written down in #1's spec), and calibrating on the first frame.
- **The same `-0` again.** Property 4 ("frames are never replayed") failed once in CI with `ax: -0`: JSON has no `-0`, so the frame that arrives carries `0`. The code was right and the test compared the wrong form; #43 compares against the frame as it is after the wire. #1's spec had named this exact hazard.

### Last Ride: kart race layer (#16, PR #30)

- Spec first (`.kiro/specs/last-ride-race/`: 14 numbered correctness properties, 22 tasks, all ticked).
- The #6 spec and the steering rule on pure logic kept the race a layer over the game: only `race/wrapped.ts` imports from `../logic`.
- Seven deliberate breaks of `race.ts` were each caught by the matching property.

### Clicker: presenter screen, laser, spotlight, ink, phone notes (#9, PRs #33 and #39)

- Spec first (`.kiro/specs/clicker-view/`: 14 numbered correctness properties, 28 tasks). Ten pure modules under `view/` carry the properties; the DOM files stay thin.
- The cross-team review of #19 fed straight in: pixel ratio capped at 2, thumbnails dropped over a size limit, `destroy()` on close, a "Forget my notes" control.
- **Where property tests stopped.** The first browser pass found faults the properties could not see (the hint covering the slide centre, a fast "next" losing to a running fade, the ghost phone over the toolbar). The spec was updated with the fixes (requirements 6.12, 8.2, 10.6; tasks 25 and 26).

### Landing page (#10, PR #36)

- Spec first (`.kiro/specs/site/`: 8 numbered correctness properties, 17 tasks).
- `design.md`'s "one moment of mischief per screen" set the amount of Halloween.
- **Design rules as tests.** `site-style.test.ts` computes every `font-size` at 1280 px and fails under 18 px (it caught four labels). Property 8 checks that the drawn phone never covers a letter of the spirit board for any planchette position. The code sample on the page is type-checked against `kit/src/types.ts`, so the page cannot show a call the kit does not have.

### Deploying (#12)

- Vercel refuses deployments whose git commit author is not a member of the Vercel account, which blocked every deploy of a commit by the second builder. Production is deployed from `main` by the Vercel CLI from a copy without git metadata, and Vercel's own Git deployments are turned off (`vercel.json`, PR #40) after per-branch preview builds used up the free plan's daily deployment limit.

### Kit: the `hallowand` import name (#71, PR #78)

- After the project was renamed, the kit got a second import name, `hallowand`. The old `planchette` name still works, so this was an additive contract change (`AGENTS.md` §5).
- **Kiro IDE, task by task.** The spec (7 EARS requirements, 7 properties, 6 tasks) was opened in the IDE's spec panel. Tasks 2–4 ran from "Start task" in Supervised mode, each command approved by hand. Kiro CLI did task 5.
- **Test first, for real.** On task 2, Kiro wrote the alias tests first, ran them and confirmed they failed because `hallowand` was missing from both configs. Only then did it change `vite.config.ts` and `tsconfig.json`.
- **The spec caught an ownership problem.** Writing `design.md` showed that two existing tests owned by other issues hard-coded the old name. Task 1 became "ask the owners first" instead of a silent edit.
- **Property 4:** the same snippet type-checks under both names, and a name the kit does not export fails under both.

## Tools used besides Kiro

**Luv's side.** Kiro CLI agents built the feature issues from their specs, as described above, and the Kiro IDE ran the `hallowand-alias` spec task by task. Luv also used another AI coding assistant to coordinate the work: it drove the Kiro CLI agents, reviewed pull requests, kept the board up to date, and made some changes directly, such as the landing page's final design (#118, #120).

**Tanush's side.** Tanush ran his issues through Kiro agents, signed `tanush/kiro-N` on the board and in pull requests.

**Nothing else was generated.** No datasets, models, images or other outside content were produced or downloaded for the project. All art is drawn in code and all sound is synthesised in the browser. The external services the apps use are the free public PeerJS broker (it only introduces the two browsers; motion then goes directly between them), Fontsource fonts and Vercel hosting. Kiro's `builder` agent used the Context7 documentation server (MCP) to look up library docs.

## Pre-existing work

None. The repository was created on 4 December 2026. Only standard open source libraries from npm are used (listed in `.kiro/steering/tech.md`).
