# Design: kit-docs

Implements `requirements.md` in this folder. Two deliverables and no production code.

```
kit/README.md                    the guide
tests/unit/kit-readme.test.ts    keeps the guide honest (examples and properties)
```

The test file holds its helpers. The issue owns one test file, so the helpers stay private to it and are not exported. Property tests live in the same file as the example tests, in their own `describe` block, because the issue owns no file under `tests/property/`.

## Guide layout

```
# Planchette kit
  pitch paragraph
  diagram (mermaid)
## Quick start             one ts block, about ten lines
## Reference
### connect and ConnectOptions
### Pad
### Events (PadEvents)
### PadLayout, ZoneSpec, DisplaySpec
### Tuning                  table, defaults from DEFAULT_TUNING
### Other exports           types not covered above (PadStatus, GestureName, MotionFrame, DisplayPatch, Transport, Channel)
## How the phone reads motion
## Testing your app
## Limits
## Worked examples
```

## Why the checks are static

`typescript` 7 is the native compiler and has no JavaScript compiler API, so the test cannot build a `ts.Program`. Two checks replace it:

1. A **static name check** reads `kit/src/index.ts` and, through `export * from`, the files it re-exports. It collects exported names with a small regular expression, and cross-checks that every runtime key of `import * as kit from 'planchette'` is in that set (so a parser mistake shows up).
2. A **compile check** writes the quick-start block to a temporary folder with its own `tsconfig.json` (strict, `paths` pointing at `kit/src/index.ts`) and runs `node_modules/typescript/lib/tsc.js --noEmit` on it. That catches wrong event names, wrong option keys and wrong payload fields, which a name check cannot.

The compile check starts a child process. It uses no network and no DOM. If the compiler cannot be started the test fails; it never skips.

## Helpers (private to the test file)

```ts
/** First ```ts block after the "## Quick start" heading, up to the next heading. null if none. */
function extractQuickStart(markdown: string): string | null;

/** Lines of code that are neither blank nor comment-only. */
function codeLines(code: string): string[];

/** Names imported from `from` by import statements in `code`; `a as b` yields `a`; `import type` and `type X` count. */
function importedNames(code: string, from: string): string[];

/** Every module specifier named in an import or export-from in `code`. */
function moduleSpecifiers(code: string): string[];

/** Names exported by kit/src/index.ts, following `export * from './x'`. */
function exportedNames(entryFile: string): Set<string>;

/** Exported interface and type-alias names of one file. */
function typeNames(source: string): string[];

/** Rows of the Tuning table: key → default. */
function tuningTable(markdown: string): Record<string, number>;

/** Section text between a heading and the next heading of the same or higher level. */
function section(markdown: string, heading: string): string | null;

/** Compile `code` against the kit; returns compiler output, empty when clean. */
function compileSnippet(code: string): string;
```

## Example-based checks

- Guide exists; quick-start block found; at most 15 code lines; imports only from `planchette`; every import exported; calls `connect(`, `pad.on('tilt'`, `'point'`, `'shake'`, `'zone'`, `pad.display(`, `pad.vibrate(`; no `console`, `any`, `@ts-ignore`; compiles clean.
- Mutation checks: the same compile check fails for a snippet with a wrong event name, and the import check reports a made-up name. This proves the checks can fail.
- Pitch paragraph, mermaid block naming all five parts.
- Every type name from `types.ts` appears; every `PadEvents` key and `Pad` method appears; every `Tuning` key row has the default from `DEFAULT_TUNING`.
- `sensors.md` `up` formula line appears verbatim in the Guide.
- Section presence and required statements for testing, limits and examples; relative links resolve.
- Style: no emoji, no exclamation mark, prose is Latin letters only, headings in sentence case (no word after the first starts with a capital unless it is an exported name or a known proper name), no secret patterns, `kit/src` named only as `kit/src` and `kit/src/transport`.
- Testing section: the scripted-phone example compiles with its relative import pointed at this repository, imports only names that `kit/src/transport/index.ts` exports, and its `hello` and `zone` messages are accepted by `decode()` from `kit/src/protocol.ts`.

## Correctness properties

Each is a fast-check test with `numRuns: 200`, named in a comment as `// Property N (kit-docs R.C): …`.

| # | Property | Validates |
|---|---|---|
| 1 | For any markdown made of prose lines, other headings and other fenced blocks, with one `## Quick start` section holding one `ts` block, `extractQuickStart` returns exactly that block's code. | 1.1 |
| 2 | `ts` blocks that sit under any other heading are never returned: when the `## Quick start` heading is removed, `extractQuickStart` returns null. | 1.1, 1.7 |
| 3 | For any subset E of the exported names and any set M of names that are not exported, `importedNames` of an import statement listing E ∪ M (with random whitespace, line breaks and `as` aliases) returns exactly E ∪ M, and the names missing from `exportedNames` are exactly M. | 1.3 |
| 4 | `codeLines` is unchanged when blank lines and `//` comment lines are inserted anywhere in the code. | 1.2 |
| 5 | For any record of finite numbers keyed like `Tuning`, rendering it as table rows and reading it back with `tuningTable` gives the same record. | 3.3 |
