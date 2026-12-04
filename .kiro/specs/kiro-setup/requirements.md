# Kiro setup: requirements

Issue #11. The Kiro workspace configuration every builder shares: hooks, two custom agents, an MCP documentation server, and a README that explains them.

## Glossary

- **Hook file**: a JSON file in `.kiro/hooks/` using the v1 schema (`{ "version": "v1", "hooks": [...] }`). Used by the Kiro IDE and Kiro CLI V3.
- **Agent file**: a JSON file in `.kiro/agents/<name>.json`. Used by Kiro CLI. Hooks embedded in an agent file are the only hooks Kiro CLI 2.x runs.
- **Scanner**: `.kiro/hooks/secret-scan.mjs`, a dependency-free Node script that finds credentials in text, diffs and hook events.
- **Finding**: one credential-like match, with rule id, file, line and a redacted preview.
- **Contract block**: the TypeScript code block under "The kit contract" in `.kiro/steering/tech.md`.

## Requirements

### Requirement 1: Run related tests on save

**User story:** As a builder, I want the tests that relate to the file I just changed to run automatically, so that I learn about a broken property before I move on.

1.1. WHEN the agent saves a `.ts` file under `kit/src/` or under `apps/<app>/src/logic/`, THE hook SHALL run `npx vitest run --changed`.
1.2. THE hook matcher SHALL NOT match files outside those two locations, including `apps/<app>/src/view/`, `tests/`, `site/`, and `kit/styles/`.
1.3. IF no test is related to the changed files, THEN THE command SHALL exit with status 0.
1.4. THE hook SHALL set a timeout so that a hung test run cannot block the agent indefinitely.

### Requirement 2: Scaffold support for a new gesture

**User story:** As a builder adding a recogniser, I want a property-test stub and a README line created for me, so that no gesture ships without a test or documentation.

2.1. WHEN the agent creates a `.ts` file directly inside `kit/src/gestures/`, THE hook SHALL send the agent a prompt to add a matching property-test stub at `tests/property/<name>.property.test.ts` and one line to `kit/README.md`.
2.2. THE prompt SHALL require the stub to use fast-check with `{ numRuns: 200 }` or more and a comment that names the property and cites the requirement, as `tech.md` requires.
2.3. IF the issue the agent has claimed does not own `tests/property/<name>.property.test.ts` or `kit/README.md`, THEN THE prompt SHALL tell the agent to leave that file alone and report the text to add as a comment on the owning issue (AGENTS.md §3.5).
2.4. THE hook matcher SHALL NOT match files in other directories or in subdirectories of `kit/src/gestures/`.
2.5. THE prompt SHALL tell the agent to skip barrel files named `index.ts`.

### Requirement 3: Contract guard

**User story:** As a builder, I want a warning when `kit/src/types.ts` drifts from the contract in `tech.md`, so that apps built in parallel are not broken silently.

3.1. WHEN the agent saves `kit/src/types.ts`, THE hook SHALL send the agent a prompt to compare the file with the contract block in `.kiro/steering/tech.md`.
3.2. THE prompt SHALL ask the agent to classify each difference as additive (new optional field, new event, new export) or breaking (removed or renamed member, narrowed type, optional member made required, new required member).
3.3. THE prompt SHALL ask the agent to report differences and SHALL forbid editing `kit/src/types.ts` or `tech.md` from the hook (AGENTS.md §5).
3.4. WHEN a difference is additive, THE prompt SHALL remind the agent that a `contract` issue and a matching `tech.md` update in the same PR are required.
3.5. THE hook matcher SHALL match only the file `kit/src/types.ts`.

### Requirement 4: Secret scan

**User story:** As a builder, I want anything that looks like a key or token rejected before it is written or committed, so that the public repository never contains a credential (AGENTS.md §8).

4.1. THE scanner SHALL report a finding for each of: PEM private key headers, AWS access key ids, GitHub tokens, Slack tokens, Stripe live keys, Google API keys, Context7 keys (`ctx7sk-`), JSON Web Tokens, and quoted values of at least 20 characters containing a digit that are assigned to a name containing `key`, `secret`, `token`, `password`, `passwd`, `credential` or `auth`.
4.2. WHEN the agent is about to call a write tool or a shell tool, THE hook SHALL scan every string in the tool input, and IF there is a finding THEN THE hook SHALL exit with status 2 so that the tool call is blocked.
4.3. WHEN the agent is about to run a shell command that contains `git commit`, THE hook SHALL also scan all uncommitted changes, and IF there is a finding THEN THE hook SHALL exit with status 2.
4.4. WHEN the agent finishes a turn, THE hook SHALL scan all uncommitted changes (tracked diff against `HEAD` plus untracked files), and IF there is a finding THEN THE hook SHALL exit with a non-zero status and print the findings.
4.5. THE scanner SHALL offer a `--staged` mode that scans the index, so that a person can install it as a git `pre-commit` hook.
4.6. THE scanner output SHALL give the file, line number and rule id of each finding, and SHALL NOT print the full matched value or the full source line.
4.7. THE scanner SHALL NOT report placeholders (`${VAR}`, `<value>`, values containing `example`, `your`, `changeme`, `placeholder`, `dummy` or a run of `x`), and SHALL skip any line containing `secret-scan:allow`.
4.8. WHEN scanning a diff, THE scanner SHALL examine only added lines and SHALL report line numbers of the new file.
4.9. THE scanner SHALL return findings (and never throw) for any input string.
4.10. IF the hook event on standard input is not valid JSON or git cannot be run, THEN THE scanner SHALL exit with status 1 and a one-line `[secret-scan]` message, and SHALL NOT exit with status 2.

### Requirement 5: Builder agent

**User story:** As a builder, I want a Kiro CLI agent that can do the work of an issue but cannot wander outside the workspace or the web, so that I can run it with fewer approval prompts.

5.1. THE `builder` agent SHALL offer only the tools `read`, `write`, `shell`, `grep`, `glob`, `code` and `todo_list`, and SHALL NOT offer `web_fetch`, `web_search` or `use_aws`.
5.2. THE `builder` agent SHALL auto-approve writes only inside the workspace, and writes to `.kiro/steering/`, root config files, `kit/src/types.ts`, `LICENSE` and `.env*` SHALL require approval.
5.3. THE `builder` agent SHALL auto-approve `npm test`, `npm run typecheck`, `npx vitest`, read-only `git` commands, `git add` and `git commit`, and SHALL deny force push, `git reset --hard`, `git clean`, `rm -rf`, `sudo`, `curl`, `wget`, and `npm install`/`npm uninstall`.
5.4. THE `builder` agent SHALL load `AGENTS.md` and `.kiro/steering/*.md` as resources and its prompt SHALL state the claim protocol, the owned-files rule, and the definition of done.
5.5. THE `builder` agent SHALL embed the secret-scan hooks of Requirement 4 so that Kiro CLI 2.x runs them.
5.6. THE `builder` agent file SHALL pass `kiro-cli agent validate`.

### Requirement 6: Reviewer agent

**User story:** As a reviewer from the other team, I want an agent that checks a diff against the steering docs and the spec without being able to change anything, so that review is fast and safe.

6.1. THE `reviewer` agent SHALL NOT offer `write`, `code`, `web_fetch`, `web_search` or `use_aws`.
6.2. THE `reviewer` agent SHALL deny every shell command except read-only `git` commands (`status`, `diff`, `log`, `show`, `rev-parse`, `ls-files`, `merge-base`).
6.3. THE `reviewer` agent prompt SHALL list its checks: owned files only, contract unchanged, definition of done (AGENTS.md §6), every property in the spec's `design.md` has a test with 200 or more runs that cites the requirement, tasks ticked, no secrets, no `console.log`, no `any`, voice from `design.md` for visible text.
6.4. THE `reviewer` agent prompt SHALL require a final line `VERDICT: APPROVE` or `VERDICT: NEEDS_CHANGES`, and findings that name the file, the line and the rule they break.
6.5. THE `reviewer` agent file SHALL pass `kiro-cli agent validate`.

### Requirement 7: MCP documentation server

**User story:** As a builder, I want current library documentation available to my agent, without committing anyone's API key.

7.1. THE file `.kiro/settings/mcp.json` SHALL declare a `context7` server that points at Context7's hosted MCP endpoint.
7.2. THE file SHALL contain no literal credential: every `headers` or `env` value, if present, SHALL be a `${VAR}` reference.
7.3. THE file `.kiro/README.md` SHALL explain how a builder adds their own Context7 key through an environment variable and a local edit, and SHALL state that keyless use works with lower rate limits.
7.4. NO file under `.kiro/` SHALL be matched by any `.gitignore` rule (AGENTS.md §8).
7.5. THE `builder` agent SHALL load the servers in `.kiro/settings/mcp.json` (`useLegacyMcpJson`) without auto-approving their tools, and THE `reviewer` agent SHALL NOT load them. Custom agents do not read that file by default (`kiro-cli mcp list` shows `(empty)` for them).

### Requirement 8: Usage notes

**User story:** As a builder or judge opening `.kiro/`, I want one short page that says what each file does and how to use it.

8.1. THE file `.kiro/README.md` SHALL describe each hook (trigger, matcher, action), each agent (tools, limits, how to start it) and the MCP server.
8.2. THE file SHALL state which Kiro surface runs which hooks: standalone hook files on the IDE and CLI V3, agent-embedded hooks on CLI 2.x, and that file triggers fire only for edits made by the agent.
8.3. THE file SHALL show how to install the scanner as a git `pre-commit` hook and how to run it by hand.
8.4. THE file SHALL list which files the issue owns and that `AGENTS.md` is unchanged.

### Requirement 9: Configuration integrity

**User story:** As a maintainer, I want broken configuration to fail in `npm test`, so that a typo in a hook is not discovered during the demo.

9.1. FOR EVERY file in `.kiro/hooks/*.json`, THE test suite SHALL check: `version` is `"v1"`; hook names are unique across all files; `trigger` is one of the known triggers; `action.type` is `command` with a non-empty `command`, or `agent` with a non-empty `prompt`; `matcher`, where it is a regex, compiles; every `.kiro/...` or `node .kiro/...` path a command names exists.
9.2. FOR EVERY file in `.kiro/agents/*.json`, THE test suite SHALL check that it parses, its `name` equals its file name, and every hook command path it names exists.
9.3. THE test suite SHALL run the scanner over every file in `.kiro/` and find nothing.
