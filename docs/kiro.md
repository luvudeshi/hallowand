# How Kiro was used to build Planchette

> Living document. Every merged pull request adds its Kiro notes here. The final version becomes the "How we used Kiro" section of the Devpost submission.

## The short version

Planchette was built **spec-first by a team of Kiro CLI agents working in parallel**, coordinated through a GitHub project board. The whole kit API was written down in a steering doc before any code existed, so the kit and both apps could be built at the same time by different agents without stepping on each other.

| Kiro feature | How we used it | Where |
|---|---|---|
| **Steering** | Seven always-on docs: product, tech (incl. the kit's public API as a contract), structure, sensor conventions, design and voice, collaboration rules | `.kiro/steering/` |
| **Specs** | One spec per board issue — EARS requirements, design with numbered correctness properties, task list — written and committed before code | `.kiro/specs/*/` |
| **Property-based testing** | Every correctness property in a spec became a fast-check test (200+ runs) | `tests/property/` |
| **Kiro CLI** | Each issue built by its own non-interactive Kiro CLI agent in its own git worktree, several running at once | — |
| **Hooks** | _(issue #11 — in progress)_ | `.kiro/hooks/` |
| **Custom agents** | _(issue #11 — in progress)_ | `.kiro/agents/` |
| **MCP** | _(issue #11 — in progress)_ | `.kiro/settings/mcp.json` |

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

## Pre-existing work

None. The repository was created on 4 December 2026. Only standard open source libraries from npm are used (listed in `.kiro/steering/tech.md`).
