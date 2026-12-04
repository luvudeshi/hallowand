# Design: hallowand-alias

Implements `requirements.md` in this folder. Two config lines, a one-word change in the sample and the guide, and tests. No kit code changes.

## Current state (read before writing this spec)

- `vite.config.ts`: `resolve.alias: { planchette: resolve(root, 'kit/src/index.ts') }`.
- `tsconfig.json`: `compilerOptions.paths: { "planchette": ["./kit/src/index.ts"] }`. `include` already covers `site/**/*.ts`, so the page sample is type-checked by `npm run typecheck`.
- `site/sample/build-your-own.ts` line 1 is `import { connect } from 'planchette';`. `index.html` has no import line. It holds an empty `<code id="sample">` that `site/sample/render.ts` fills from the sample file, so `index.html` only needs a change if its prose names the module.
- `kit/README.md` imports from `planchette` at lines 29 and 209 and names it in prose at lines 50, 227 and 238.
- `tests/unit/site-sample.test.ts` asserts `imports` equals `['planchette']` and line 1 equals the `planchette` import.

## Changes

```
vite.config.ts      alias: { planchette: ENTRY, hallowand: ENTRY }
tsconfig.json       paths: { "planchette": [ENTRY], "hallowand": [ENTRY] }
site/sample/build-your-own.ts   line 1 imports from 'hallowand'
index.html          only if prose near the sample names the module
kit/README.md       samples and prose say hallowand, plus one line about the old name
tech.md             one line under "Import alias"
tests/unit/site-sample.test.ts  expectations updated, alias test added
```

Both aliases point at the same file path, so Vite and `tsc` see one module. Vite normalises both to the same resolved id, which gives one module instance.

## Decisions

- **Additive, not a rename.** Existing code, tests and the Guide's older readers keep working. `planchette` is removed in no file.
- **No `vitest.config.ts` change.** Tests that run in Node import the kit by `planchette` already. The new tests read `vite.config.ts` and `tsconfig.json` as data, so no runtime `hallowand` import is needed under Vitest. If a later test needs to `import 'hallowand'` at runtime, that needs a `shared-file` issue for `vitest.config.ts`.
- **Reading the config in tests.** `tsconfig.json` is parsed with `ts.readConfigFile`, which accepts comments. The Vite alias is read by importing the config factory and calling it with `{ command: 'serve', mode: 'development' }`, then reading `resolve.alias`. The alias is an object, so no regex on source is needed.

## Known conflicts with files this issue does not own

Two existing tests assert the old name and will fail once the sample and the Guide change. Per AGENTS.md section 3.5 they must be changed by their owners, so the implementation must comment on the owning issue first.

- `tests/unit/kit-readme.test.ts` (kit-docs): requires the quick-start imports to come only from `planchette` (around line 461), checks `importedNames(..., 'planchette')` on the worked example (line 738), and matches the sentence "are not exported from `planchette`" (line 764).
- `tests/unit/site-style.test.ts` (site): the boundary test allows `planchette$` only (line 546) and forbids it outside `build-your-own.ts` (line 555). The sample now imports `hallowand`, which the regex rejects.

Each needs a one-line change to accept `hallowand` (and keep `planchette`). Until they land, either those edits ride in a follow-up approved on the owning issues, or the Guide keeps the exact sentences those tests match. Task 1 resolves this before any edit.

## Correctness properties

- **Property 1: both import names resolve to the same module** (requirements 1.1 to 1.3, 2.1 to 2.3). In `vite.config.ts` and in `tsconfig.json` the targets of `hallowand` and `planchette` resolve to the same absolute path, and that path is `kit/src/index.ts`.
- **Property 2: `planchette` is still mapped** (1.2, 2.2). Removing either key from either file fails a test.
- **Property 3: the page sample compiles against the kit** (3.5). Compiling `site/sample/build-your-own.ts` with the repo's `tsconfig.json` reports no errors, and every name it imports from `hallowand` is an export of the kit entry.
- **Property 4: the alias does not change the kit's exports** (2.3). Compiling the same snippet once with `from 'hallowand'` and once with `from 'planchette'` gives the same result (both clean). A snippet using a name the kit does not export fails under both names.
- **Property 5: the page sample keeps its shape** (3.1 to 3.3). Ten lines, at most 72 characters each, imports exactly `['hallowand']`, first line exact, one `connect(`, a `pad.on('tilt'` listener, and no `console.`, `any` or `@ts-`.
- **Property 6: the sample text is preserved by the highlighter** (3.3). `tokenise(sample)` joined gives back the sample, character for character. Already tested. It must still pass with the new first line.
- **Property 7: nothing else moved** (1.4, 2.4, 7.1). The diff against `main` touches only the files listed in the issue's Owns, plus the three spec files.

Example tests cover 1 to 5. Property 4 is a small fast-check property over names drawn from the kit's real exports (200 runs): for any exported name `n`, `import { n } from 'hallowand'` and from `planchette` both compile. It lives in `tests/property/hallowand-alias.property.test.ts` only if the issue's Owns list is extended to allow it. Otherwise it runs as an example test in `site-sample.test.ts`.
