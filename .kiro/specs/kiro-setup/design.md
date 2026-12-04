# Kiro setup: design

## Overview

Three kinds of file, all under `.kiro/` and all committed:

```
.kiro/
├── hooks/
│   ├── run-related-tests.json    PostFileSave   command   Requirement 1
│   ├── new-gesture.json          PostFileCreate agent     Requirement 2
│   ├── contract-guard.json       PostFileSave   agent     Requirement 3
│   ├── secret-scan.json          PreToolUse x2, Stop      Requirement 4
│   ├── secret-scan.mjs           scanner and CLI (plain Node, no dependencies)
│   └── secret-scan.d.mts         types for tests
├── agents/
│   ├── builder.json              Requirement 5
│   └── reviewer.json             Requirement 6
├── settings/
│   └── mcp.json                  Requirement 7
└── README.md                     Requirement 8
```

Tests that guard the configuration live in `tests/unit/` and `tests/property/`, named after the code they test (AGENTS.md §4).

### Decisions

| Decision | Alternatives | Why |
|---|---|---|
| Hook files use the v1 schema (`.kiro/hooks/*.json`, PascalCase triggers). | The older IDE `.kiro.hook` format (`when`/`then`). | The v1 schema is the one Kiro documents today and it is shared by IDE and CLI V3. The legacy format is being migrated away. |
| The secret scanner is a plain `.mjs` script with a `.d.mts` type file. | A `.ts` script run through a loader; a shell script with `grep`. | `node` runs it with no build step and no dependency. The `.d.mts` lets `tests/` import it with full types under `strict`. A shell script could not be property-tested. |
| The scanner blocks with exit 2 on `PreToolUse` and reports with exit 1 on `Stop`. | Always exit 2. | Kiro documents that only `Pre*` triggers can block. On `Stop` the work is already written, so the useful behaviour is an error the agent must fix. |
| Secret-scan hooks appear both as a standalone hook file and inside the `builder` agent. | Standalone only. | Kiro CLI 2.x reads hooks only from the agent file. In IDE and CLI V3 the scan runs twice. It is idempotent and silent when clean. |
| The gesture hook and the contract hook use agent actions. | Command actions with custom scripts. | The issue asks for agent hooks. Both need judgement (what is a breaking change, what does a stub look like) that a script cannot make. |
| `mcp.json` ships keyless. | `headers` with `Bearer ${CONTEXT7_API_KEY}` committed. | Kiro leaves an unset `${VAR}` in the header as literal text, so a builder without a key would send `Bearer ${CONTEXT7_API_KEY}`. Context7 works without a key at a lower rate limit. The README shows the header block to add locally. |
| Reviewer cannot run tests. | Allow `npm test`. | The issue says read-only. The builder's PR comment already reports test results. |

### Surfaces

| Surface | Reads standalone `.kiro/hooks/*.json` | Reads hooks in agent files | Reads `.kiro/settings/mcp.json` |
|---|---|---|---|
| Kiro IDE | yes | n/a | yes |
| Kiro CLI V3 | yes | yes | yes |
| Kiro CLI 2.x | no | yes | see README |

File triggers (`PostFileCreate`, `PostFileSave`) fire only for changes made by the agent, not for edits a person makes in an editor.

## The scanner

`.kiro/hooks/secret-scan.mjs` exports pure functions and also runs as a CLI when executed directly.

```ts
// .kiro/hooks/secret-scan.d.mts

export interface Rule {
  readonly id: string;              // e.g. 'aws-access-key-id'
  readonly description: string;
  readonly pattern: RegExp;         // global flag set. If it has a capture group, group 1 is the secret part
  /** Optional extra test on the secret part. Returning false drops the match. */
  readonly accept?: (secret: string) => boolean;
}

export interface Finding {
  readonly rule: string;            // Rule.id
  readonly description: string;
  readonly file: string;            // '' when scanning text with no file
  readonly line: number;            // 1-based
  readonly preview: string;         // redact(match); never the full value
}

export const RULES: readonly Rule[];
export const ALLOW_MARKER: 'secret-scan:allow';

/** First 4 characters, an ellipsis, and the length: 'AKIA…(20 chars)'. */
export function redact(value: string): string;

/** Scans every line. Never throws. Findings are ordered by line, then column. */
export function scanText(text: string, file?: string): Finding[];

/** Scans only the added lines of a unified diff (any -U value). */
export function scanDiff(diff: string): Finding[];

/** All string values (not keys) anywhere inside a JSON value, depth-first. */
export function collectStrings(value: unknown): string[];

/** Scans the strings of `event.tool_input`. Never throws. */
export function scanHookEvent(event: unknown): Finding[];

/** True when a shell tool input contains `git commit`. */
export function isCommitCommand(event: unknown): boolean;

/** One line per finding: `path:line  rule-id  preview`, then a closing hint. '' when empty. */
export function formatFindings(findings: readonly Finding[]): string;

export type Mode = 'hook' | 'changed' | 'staged';
/** Runs a mode. Returns the process exit code. Reads stdin only for 'hook'. */
export function run(mode: Mode, io: RunIo): Promise<number>;

export interface RunIo {
  readonly stdin: () => Promise<string>;
  readonly git: (args: readonly string[]) => string;     // execFileSync('git', args), no shell
  readonly readUntracked: () => Array<{ file: string; text: string }>;
  readonly stderr: (line: string) => void;
}
```

### Rules

Specific rules run first, the generic assignment rule last. When two matches on one line cover the same text, the first rule wins, so a GitHub token assigned to `token = "ghp_..."` is reported once, as `github-token`.

| id | Matches |
|---|---|
| `private-key` | `-----BEGIN [A-Z ]*PRIVATE KEY( BLOCK)?-----` |
| `aws-access-key-id` | `\b(AKIA\|ASIA\|AGPA\|AIDA\|AROA\|ANPA\|ANVA)[A-Z0-9]{16}\b` |
| `github-token` | `\bgh[pousr]_[A-Za-z0-9]{36,}\b` and `\bgithub_pat_[A-Za-z0-9_]{22,}\b` |
| `slack-token` | `\bxox[abprs]-[A-Za-z0-9-]{10,}` |
| `stripe-live-key` | `\b[sr]k_live_[A-Za-z0-9]{16,}\b` |
| `google-api-key` | `\bAIza[0-9A-Za-z_-]{35}\b` |
| `context7-key` | `\bctx7sk-[A-Za-z0-9-]{16,}` |
| `jwt` | `\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}` |
| `secret-assignment` | name containing `key`, `secret`, `token`, `passw(or)?d`, `credential` or `auth`, then `:` or `=`, then a quoted value of 20 or more characters from `[A-Za-z0-9/+_=.~-]`. `accept` requires a digit and no placeholder word. |

Placeholder words: `example`, `your`, `changeme`, `placeholder`, `dummy`, and a run of four or more `x` (any case).

### Diff parsing

`scanDiff` walks the diff line by line. A `@@ -a,b +c,d @@` header sets the next new-file line number to `c` and the hunk's remaining old and new line counts to `b` and `d` (each defaults to 1 when omitted). While a hunk has lines remaining, a line beginning `+` is added content, even if it begins `+++`. Outside a hunk, `+++ b/<path>` sets the current file and `+++ /dev/null` clears it.

### Modes

| Mode | Input | Output on findings | Exit |
|---|---|---|---|
| `hook` | Hook event JSON on stdin | `formatFindings` on stderr | 2 |
| `changed` | `git diff HEAD --unified=0` plus untracked regular files under 1 MB with no NUL byte | same | 1 |
| `staged` | `git diff --cached --unified=0` | same | 1 |

In `hook` mode, when `isCommitCommand(event)` is true, the `changed` scan is added to the scan of the tool input. Unreadable stdin, invalid JSON, or a failing `git` produces `[secret-scan] <reason>` on stderr and exit 1.

## Hook files

Hook files use `version: "v1"`. Command hooks run in the project root.

| File | Hook name | Trigger | Matcher (regex on path or tool name) | Action |
|---|---|---|---|---|
| `run-related-tests.json` | `run-related-tests` | `PostFileSave` | `(^\|/)(kit/src\|apps/[^/]+/src/logic)/(.+/)?[^/]+\.ts$` | command `npx vitest run --changed`, timeout 120 s |
| `new-gesture.json` | `new-gesture` | `PostFileCreate` | `(^\|/)kit/src/gestures/[^/]+\.ts$` | agent prompt, see below |
| `contract-guard.json` | `contract-guard` | `PostFileSave` | `(^\|/)kit/src/types\.ts$` | agent prompt, see below |
| `secret-scan.json` | `secret-scan-write` | `PreToolUse` | `write` | command `node .kiro/hooks/secret-scan.mjs --hook` |
| | `secret-scan-shell` | `PreToolUse` | `shell` | same command |
| | `secret-scan-stop` | `Stop` | none | command `node .kiro/hooks/secret-scan.mjs --changed` |

Requirement 1.3 needs no extra flag: vitest 5 prints "No affected test files found" and exits 0 when `--changed` selects nothing (checked on a clean tree).

### Agent prompts

`new-gesture`:

1. Take `<name>` from the file name. If it is `index`, stop.
2. Create `tests/property/<name>.property.test.ts` with one `it.todo('Property N (<spec> R.x): ...')` per property that `sensors.md` and the spec list for this recogniser, above one commented `fc.assert(fc.property(...), { numRuns: 200 })` skeleton. Todos show in test output, cannot pass by accident, and do not turn `npm test` red for the builder's other tasks.
3. Add one line to `kit/README.md` in the gesture list: name, one-sentence purpose, event it emits.
4. If your claimed issue does not own the test file or `kit/README.md`, do not create or edit it. Comment the exact text on the owning issue.

`contract-guard`:

1. Read the contract block in `.kiro/steering/tech.md` and `kit/src/types.ts`.
2. List every difference in exports, members, optionality and types.
3. Label each additive or breaking, using the definitions in `AGENTS.md` §5.
4. Report the list. Do not edit either file.
5. For additive differences, state that a `contract` issue and a `tech.md` update in the same PR are needed.

## Agent files

Both agents use the fields documented for Kiro CLI: `name`, `description`, `prompt`, `tools`, `allowedTools`, `toolsSettings`, `resources`, `hooks`.

### `builder`

```ts
interface BuilderAgent {
  name: 'builder';
  tools: ['read', 'write', 'shell', 'grep', 'glob', 'code', 'todo_list'];
  allowedTools: ['read', 'grep', 'glob', 'code', 'todo_list'];   // write and shell prompt unless a setting below allows it
  toolsSettings: {
    read:  { allowedPaths: ['./**'] };
    write: {
      allowedPaths: ['./**'];
      deniedPaths: string[];            // forces approval; see list below
    };
    shell: {
      allowedCommands: string[];        // anchored regexes; argument classes exclude ; & | < > $ `
      deniedCommands: string[];
      autoAllowReadonly: true;
    };
  };
  resources: string[];                  // AGENTS.md and the steering files
  useLegacyMcpJson: true;               // loads .kiro/settings/mcp.json; its tools are not in allowedTools
  hooks: { preToolUse: [...]; stop: [...] };   // the three secret-scan hooks
}
```

`deniedPaths` for `write`: `.kiro/steering/**`, `package.json`, `package-lock.json`, `vite.config.ts`, `tsconfig.json`, `vitest.config.ts`, `vercel.json`, `kit/src/types.ts`, `LICENSE`, `.env*`.

`allowedCommands`: `^npm test$`, `^npm run typecheck$`, `^npx vitest( [^;&|<>$`]*)?$`, `^git (status|diff|log|show|rev-parse|ls-files|branch)( [^;&|<>$`]*)?$`, `^git add( [^;&|<>$`]*)?$`, `^git commit( [^;&|<>$`]*)?$`.

`deniedCommands`: `^git push .*(--force|-f)\b`, `^git reset --hard`, `^git clean`, `^rm -rf`, `^sudo `, `^(curl|wget|ssh|scp|nc) `, `^npm (install|i|uninstall|update|ci)\b`.

### `reviewer`

```ts
interface ReviewerAgent {
  name: 'reviewer';
  tools: ['read', 'grep', 'glob', 'shell'];
  allowedTools: ['read', 'grep', 'glob', 'shell'];
  toolsSettings: {
    shell: { allowedCommands: string[]; denyByDefault: true };
  };
  resources: string[];
}
```

`allowedCommands`: `^git (status|diff|log|show|rev-parse|ls-files|merge-base)( [^;&|<>$`]*)?$`. `denyByDefault` makes every other command a silent denial.

## MCP

Workspace `.kiro/settings/mcp.json` is read by the default agent and the IDE. A custom agent does not read it unless it sets `useLegacyMcpJson` (checked with `kiro-cli mcp list`: the builder showed `(empty)` until the field was added). The builder sets it. The reviewer does not, so it stays offline.

```json
{ "mcpServers": { "context7": { "url": "https://mcp.context7.com/mcp" } } }
```

## Correctness properties

Each property is a fast-check property in `tests/property/` with `{ numRuns: 200 }` or more.

**Property 1: Seeded credentials are found.** For every credential family in Requirement 4.1, and for any benign prefix and suffix that contain no newline, `scanText(prefix + credential + suffix)` reports a finding with the expected rule id on line 1. (Validates 4.1)

**Property 2: Benign text yields nothing.** For any text over the alphabet of lowercase letters, spaces, commas, full stops and newlines, `scanText` returns `[]`. For any placeholder value (`${NAME}`, `<value>`, or a string containing a placeholder word) assigned to a secret-looking name, `scanText` returns `[]`. (Validates 4.7)

**Property 3: Output never reveals a secret.** For any seeded credential of at least 12 characters in a longer line, `formatFindings(scanText(line, file))` contains the file name and the line number, does not contain the credential, and does not contain the surrounding text of the line. (Validates 4.6)

**Property 4: Diffs scan added lines only, at new-file line numbers.** For any generated diff made of hunks that mix context, removed and added lines, with a credential in exactly one line, the scanner reports a finding if and only if that line is an added line, and then reports the new-file line number and file path. Added lines whose content starts with `++` or `--` are treated as content. (Validates 4.8)

**Property 5: The allow marker suppresses.** Appending ` secret-scan:allow` to any line that has findings removes all findings for that line and no others. (Validates 4.7)

**Property 6: Credentials are found anywhere in a hook event.** For any JSON value of nested objects and arrays in which one string leaf contains a credential, `scanHookEvent({ tool_input: value })` reports at least one finding. For the same value with the credential replaced by a benign word, it reports none. A credential used as an object key, not a value, is ignored. (Validates 4.2)

**Property 7: The scanner is total and its line numbers are valid.** For any string (including arbitrary Unicode, very long lines, lone surrogates and `\r\n`), `scanText` does not throw and every finding's `line` is between 1 and the number of lines. For any JSON-like value, including `null`, empty containers and nesting 1000 levels deep, `scanHookEvent` does not throw. (Validates 4.9)

**Property 8: Scanning is line-local.** For any two texts `a` and `b`, `scanText(a + "\n" + b)` equals `scanText(a)` followed by `scanText(b)` with each line number increased by the line count of `a`. (Validates 4.9)

**Property 9: Matchers select exactly their targets.** For any generated path built from path segments, with or without a leading absolute prefix: the `run-related-tests` matcher matches if and only if the path ends `.ts` and lies under `kit/src/` or under `apps/<one segment>/src/logic/`; the `new-gesture` matcher matches if and only if the path is a `.ts` file directly inside `kit/src/gestures/`; the `contract-guard` matcher matches if and only if the path is `kit/src/types.ts`. (Validates 1.1, 1.2, 2.4, 3.5)

Examples in `tests/unit/` cover the specific cases: each rule with a real-shaped sample built at run time (so the repository never contains one), every hook and agent file against Requirement 9, the `.gitignore` check of 7.4, the tool lists of 5.1 and 6.1, and the scanner run over `.kiro/` (9.3).
