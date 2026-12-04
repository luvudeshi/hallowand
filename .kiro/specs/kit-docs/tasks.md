# Tasks: kit-docs

Tick a box when the task is done and `npm run typecheck` and `npm test` are green. Requirement numbers refer to `requirements.md`.

- [x] 1. Create `tests/unit/kit-readme.test.ts` with the private helpers `extractQuickStart`, `codeLines`, `importedNames`, `moduleSpecifiers`, `exportedNames`, `typeNames`, `tuningTable`, `section`, `compileSnippet`, and example tests for each helper on small inline inputs. _Requirements: 1.1, 1.2, 1.3, 3.3_
- [x] 2. Property tests for the helpers in the same file. _Requirements: 1.1, 1.2, 1.3, 1.7, 3.3_
  - [x] 2.1 Property 1: extraction returns the quick-start block exactly
  - [x] 2.2 Property 2: no quick-start heading, no block
  - [x] 2.3 Property 3: import names are read and checked against the exports
  - [x] 2.4 Property 4: code line count ignores blanks and comments
  - [x] 2.5 Property 5: tuning table round trip
- [x] 3. Write `kit/README.md`: title, pitch, Mermaid diagram and the `## Quick start` block. Add the example tests for the quick start (found, at most 15 lines, imports exported, required calls, banned tokens, compiles, and the two mutation checks). _Requirements: 1.1 to 1.7, 2.1 to 2.3_
- [x] 4. Add the reference: `connect` and `ConnectOptions`, `Pad`, events, `PadLayout`, `ZoneSpec`, `DisplaySpec`, other exports, and the `Tuning` table. Add tests that every type name, event key, `Pad` method and `Tuning` default is in the Guide. _Requirements: 3.1 to 3.6_
- [x] 5. Add `How the phone reads motion`, summarising `sensors.md`. Add the test that the `up` formula line is verbatim and that the iPhone, sign, `alpha` and calibration points are present. _Requirements: 4.1 to 4.7_
- [x] 6. Add `Testing your app`, `Limits` and `Worked examples`. Add tests for required statements, for the `kit/src/transport` import path, and that every relative link resolves. _Requirements: 5.1 to 5.5, 6.1, 6.2, 7.1, 7.2_
- [x] 7. Style checks (no emoji, no exclamation mark, sentence-case headings, no secrets) and final run of `npm run typecheck` and `npm test`; confirm with `git status` that only owned files changed. _Requirements: 8.1 to 8.4_
