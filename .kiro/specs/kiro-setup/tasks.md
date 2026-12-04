# Kiro setup: tasks

Order matters: the scanner and its tests come first because three later tasks call it. After each task: tick it here, run `npm run typecheck` and `npm test`, then commit with a message ending `(#11)`.

- [x] 1. Scanner core: `.kiro/hooks/secret-scan.mjs` and `secret-scan.d.mts` with `RULES`, `ALLOW_MARKER`, `redact`, `scanText`, `formatFindings`. _Requirements 4.1, 4.6, 4.7, 4.9_
- [x] 2. Unit tests `tests/unit/secret-scan.test.ts` for task 1: one sample per rule built at run time, placeholders, allow marker, redaction, overlap between a specific rule and the generic rule. _Requirements 4.1, 4.6, 4.7_
- [x] 3. Property tests `tests/property/secret-scan.property.test.ts` for the text-level scanner:
  - [x] 3.1 Property 1: seeded credentials are found. _Requirements 4.1_
  - [x] 3.2 Property 2: benign text and placeholders yield nothing. _Requirements 4.7_
  - [x] 3.3 Property 3: output never reveals a secret. _Requirements 4.6_
  - [x] 3.4 Property 5: the allow marker suppresses. _Requirements 4.7_
  - [x] 3.5 Property 7 (`scanText` part): total, valid line numbers. _Requirements 4.9_
  - [x] 3.6 Property 8: scanning is line-local. _Requirements 4.9_
- [x] 4. Diff, hook event and CLI: add `scanDiff`, `collectStrings`, `scanHookEvent`, `isCommitCommand`, `run` and the `main` entry to `secret-scan.mjs` and `.d.mts`. _Requirements 4.2, 4.3, 4.4, 4.5, 4.8, 4.10_
- [x] 5. Unit tests for task 4 in `tests/unit/secret-scan.test.ts`: diff with renamed and deleted files, hook event for write and shell input, commit command adds the changed scan, exit codes (0, 1, 2), malformed stdin, `run` with fake `RunIo`, and a real run of the CLI in a temporary git repository (`--staged` and `--changed`). _Requirements 4.3, 4.4, 4.5, 4.10_
- [x] 6. Property tests in `tests/property/secret-scan.property.test.ts` for the structured scanner:
  - [x] 6.1 Property 4: diffs scan added lines only, at new-file line numbers. _Requirements 4.8_
  - [x] 6.2 Property 6: credentials are found anywhere in a hook event. _Requirements 4.2_
  - [x] 6.3 Property 7 (`scanHookEvent` part): total on any JSON value. _Requirements 4.9_
- [x] 7. Hook file `.kiro/hooks/secret-scan.json` with `secret-scan-write`, `secret-scan-shell` and `secret-scan-stop`. _Requirements 4.2, 4.3, 4.4_
- [x] 8. Hook file `.kiro/hooks/run-related-tests.json`. _Requirements 1.1, 1.2, 1.3, 1.4_
- [x] 9. Hook file `.kiro/hooks/new-gesture.json`. _Requirements 2.1, 2.2, 2.3, 2.4, 2.5_
- [x] 10. Hook file `.kiro/hooks/contract-guard.json`. _Requirements 3.1, 3.2, 3.3, 3.4, 3.5_
- [x] 11. Property test Property 9 in `tests/property/hook-matchers.property.test.ts`: the three matchers select exactly their targets. _Requirements 1.1, 1.2, 2.4, 3.5_
- [x] 12. Unit tests `tests/unit/kiro-config.test.ts` for hook files: schema, unique names, known triggers, matcher compiles, referenced paths exist. _Requirements 9.1_
- [x] 13. Agent `.kiro/agents/builder.json` and its tests in `tests/unit/kiro-config.test.ts` (tool list, deny lists, hooks, resources, name equals file name). Validate with `kiro-cli agent validate`. _Requirements 5.1–5.6, 9.2_
- [x] 14. Agent `.kiro/agents/reviewer.json` and its tests (no write or code tool, shell deny by default, prompt contains the checks and the verdict line). Validate with `kiro-cli agent validate`. _Requirements 6.1–6.5, 9.2_
- [x] 15. MCP `.kiro/settings/mcp.json` and its tests (context7 present, no literal credential in `headers` or `env`, no `.kiro/` path ignored by git). _Requirements 7.1, 7.2, 7.4, 7.5_
- [x] 16. `.kiro/README.md`: hooks, agents, MCP, surfaces, pre-commit install, how to add a Context7 key, ownership. A unit test checks that every hook name, agent name and the MCP server name appears in it. _Requirements 7.3, 8.1, 8.2, 8.3, 8.4_
- [x] 17. Scanner over `.kiro/` in `tests/unit/kiro-config.test.ts` finds nothing; run `kiro-cli agent validate` on both agents; run the scanner CLI over the whole branch diff. _Requirements 9.3_
