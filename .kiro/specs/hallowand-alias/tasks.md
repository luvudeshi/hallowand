# Tasks: hallowand-alias

Tick a box when the task is done and `npm run typecheck` and `npm test` are green. Requirement numbers refer to `requirements.md`.

- [ ] 1. Comment on the issues that own `tests/unit/kit-readme.test.ts` (kit-docs) and `tests/unit/site-style.test.ts` (site), asking them to accept `hallowand` as well as `planchette` (lines named in `design.md`). Do not edit those files. Also ask whether `vitest.config.ts` and a new `tests/property/hallowand-alias.property.test.ts` may be added. _Requirements: 5.5, 7.1_
- [ ] 2. Add the alias to `vite.config.ts` (`resolve.alias`) and `tsconfig.json` (`paths`), keeping `planchette`. Add the alias example tests (both keys present, same absolute path, path is `kit/src/index.ts`) to `tests/unit/site-sample.test.ts`, written first and seen failing. _Requirements: 1.1 to 1.4, 2.1 to 2.4, 5.3_
- [ ] 3. Change line 1 of `site/sample/build-your-own.ts` to import from `hallowand`, check `index.html` and `site/sample/**` for any other mention of the module name, and update the import expectations in `tests/unit/site-sample.test.ts`. Add the test that the sample compiles with the repo's `tsconfig.json` and the alias-equivalence check (Properties 3 and 4). _Requirements: 3.1 to 3.5, 5.1, 5.2_
- [ ] 4. Update `kit/README.md`: samples and prose say `hallowand`, plus one sentence that `planchette` is an older name that still works. Keep every sentence that `tests/unit/kit-readme.test.ts` matches unless its owner has agreed to a change. _Requirements: 4.1 to 4.3_
- [ ] 5. Add one line about the alias under "Import alias" in `.kiro/steering/tech.md`, leaving the contract block untouched. _Requirements: 6.1, 6.2_
- [ ] 6. Final run of `npm run typecheck` and `npm test`; confirm with `git diff --stat main` that only owned files changed (Property 7); open the PR with `Closes #71` and the Kiro notes. _Requirements: 7.1 to 7.3_
