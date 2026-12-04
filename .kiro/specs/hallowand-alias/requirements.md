# Requirements: hallowand-alias

Issue #71 (labels `shared-file`, `contract`). The product is called Hallowand, but the kit is imported as `planchette`. This change adds `hallowand` as a second import name for the same module, and shows that name on the landing page and in the kit guide. It is additive: `planchette` keeps working everywhere.

Files this issue may edit: `vite.config.ts`, `tsconfig.json`, `.kiro/steering/tech.md` (one line), `index.html`, `site/sample/**`, `kit/README.md`, `tests/unit/site-sample.test.ts`, `.kiro/specs/hallowand-alias/**`.

## Glossary

- **Kit entry**: the file `kit/src/index.ts`.
- **Alias**: a module name that the bundler and the type checker map to the Kit entry. The existing one is `planchette`. The new one is `hallowand`.
- **Page sample**: the code shown on the landing page, in `site/sample/build-your-own.ts`, drawn into `index.html` by `site/main.ts`.
- **Guide**: `kit/README.md`.

## Requirement 1: Second alias in the build

**User story:** As a developer, I want to import the kit as `hallowand`, so the import matches the product name.

1. THE build configuration SHALL map the module name `hallowand` to the Kit entry in `vite.config.ts`.
2. THE build configuration SHALL keep the existing mapping of `planchette` to the Kit entry in `vite.config.ts`.
3. WHEN a file imports from `hallowand` or from `planchette`, THE bundler SHALL load the same module instance.
4. THE change to `vite.config.ts` SHALL add one entry and SHALL NOT alter `build.rollupOptions.input`, `plugins` or any other setting.

## Requirement 2: Second alias in the type checker

1. THE `paths` setting in `tsconfig.json` SHALL map `hallowand` to `./kit/src/index.ts`.
2. THE `paths` setting SHALL keep `planchette` mapped to `./kit/src/index.ts`.
3. WHEN `npm run typecheck` runs, THE type checker SHALL resolve `hallowand` and `planchette` to the same exports, with no change to `kit/src/types.ts`.
4. THE change to `tsconfig.json` SHALL NOT alter any setting other than `paths`.

## Requirement 3: Page sample uses the new name

1. THE first line of the Page sample SHALL be `import { connect } from 'hallowand';`.
2. THE Page sample SHALL import from `hallowand` and from no other module.
3. THE Page sample SHALL keep its current shape: exactly ten lines, no line over 72 characters, one call to `connect(`, a `pad.on('tilt'` listener, and no console output, `any` or `ts-ignore`.
4. WHERE `index.html` shows the module name in prose or markup next to the sample, THE page SHALL say `hallowand`. Product links that name the GitHub repository `planchette` SHALL NOT change.
5. WHEN `npm run typecheck` runs, THE Page sample SHALL compile against the kit's exports through the `hallowand` alias.

## Requirement 4: Guide uses the new name

1. THE Guide SHALL import from `hallowand` in its quick-start block and in its other code samples.
2. THE Guide SHALL state, once and in plain words, that `planchette` is an older name for the same module and still works.
3. WHERE the Guide says what apps import "from `planchette`", it SHALL say `hallowand`.

## Requirement 5: Tests follow the new name

1. THE test file `tests/unit/site-sample.test.ts` SHALL expect the Page sample's only import to be `hallowand` and its first line to be `import { connect } from 'hallowand';`.
2. THE test file SHALL fail if the Page sample imports from `planchette`, from any other module, or from nothing.
3. THE test file SHALL check that `vite.config.ts` and `tsconfig.json` each map both `hallowand` and `planchette` to the Kit entry.
4. THE tests SHALL NOT touch the network, the DOM or unfaked timers.
5. IF another test file asserts the old module name in a file this issue changes, THEN the author SHALL ask on the issue that owns that test file and SHALL NOT edit it.

## Requirement 6: Steering

1. `.kiro/steering/tech.md` SHALL gain one line under "Import alias" saying that `hallowand` is a second alias of `kit/src/index.ts` and that `planchette` still works.
2. THE change to `tech.md` SHALL NOT alter the kit contract code block.

## Requirement 7: Nothing else moves

1. THE change SHALL NOT edit `package.json`, `package-lock.json`, `vitest.config.ts`, `vercel.json` or `kit/src/types.ts`.
2. THE change SHALL NOT rename the GitHub repository, the broker peer id `planchette-v1-{CODE}`, or the pair URL.
3. `npm run typecheck` and `npm test` SHALL pass.
