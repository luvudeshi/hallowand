# `.kiro/`: how this repository uses Kiro

Everything Kiro reads from this repository lives here and is committed. Never add `.kiro` to a `.gitignore` (AGENTS.md §8).

| Folder | What it holds |
|---|---|
| `steering/` | The binding rules: product, tech and the kit contract, structure, sensors, design and voice, collaboration. |
| `specs/` | One folder per issue: `requirements.md`, `design.md`, `tasks.md`. Builders work from these and tick `tasks.md`. |
| `hooks/` | Automations that run on file saves, tool calls and the end of an agent turn. |
| `agents/` | Two Kiro CLI agents: `builder` and `reviewer`. |
| `settings/` | MCP servers (`mcp.json`). |

This page is owned by issue #11 (`.kiro/hooks/**`, `.kiro/agents/**`, `.kiro/settings/**`, `.kiro/README.md`). `AGENTS.md` has no section for it on purpose.

## Hooks

Hook files use Kiro's v1 schema (`"version": "v1"`). Command hooks run in the repository root.

| Hook | Trigger | Matches | What it does |
|---|---|---|---|
| `run-related-tests` | file save | `.ts` files under `kit/src/` or `apps/<app>/src/logic/` | Runs `npx vitest run --changed`. Prints "No affected test files found" and exits 0 when nothing relates to the change. |
| `new-gesture` | file create | a `.ts` file directly in `kit/src/gestures/` | Asks the agent to add `tests/property/<name>.property.test.ts` (one `it.todo` per property, and a 200-run fast-check skeleton) and one line in `kit/README.md`. If your issue does not own those files, the agent reports the text instead of writing it. Skips `index.ts`. |
| `contract-guard` | file save | `kit/src/types.ts` only | Asks the agent to compare the file with the contract block in `steering/tech.md`, label each difference additive or breaking, and report. It does not edit either file. Contract changes still go through a `contract` issue (AGENTS.md §5). |
| `secret-scan-write` | before a `write` tool call | tool `write` | Blocks the call (exit 2) if the content looks like a key or token. |
| `secret-scan-shell` | before a `shell` tool call | tool `shell` | Blocks the call if the command holds a key or token. For `git commit`, it also scans every uncommitted change and blocks if one holds a key. |
| `secret-scan-stop` | end of an agent turn | every turn | Scans uncommitted changes. If it finds one, it prints `file:line  rule  preview` and exits 1, so the agent sees the error and removes it. |

### Which Kiro runs which hook

| Surface | Standalone `hooks/*.json` | Hooks inside `agents/*.json` |
|---|---|---|
| Kiro IDE | yes | not used |
| Kiro CLI V3 | yes | yes |
| Kiro CLI 2.x | **no** | yes |

So the secret-scan hooks are also written into `agents/builder.json`. On IDE and CLI V3 they then run twice. That is harmless: the scan is quiet when clean.

The file triggers (`new-gesture`, `contract-guard`, `run-related-tests`) fire only for changes the **agent** makes. Saving a file by hand in an editor does not fire them. Run `npx vitest run --changed` yourself in that case.

Only `PreToolUse` hooks can block. On `Stop` the files are already written, so the scan reports an error for the agent to fix.

### The secret scanner

`.kiro/hooks/secret-scan.mjs` is plain Node with no dependencies. It looks for PEM private key headers, AWS access key ids, GitHub, Slack, Stripe, Google and Context7 keys, JSON Web Tokens, and quoted values of 20 or more characters (with a digit) assigned to a name containing `key`, `secret`, `token`, `password`, `credential` or `auth`.

It never prints the full value or the full line, only the file, the line number, the rule and the first four characters. It ignores `${VAR}` references, `<placeholders>`, values containing `example`, `your`, `changeme`, `placeholder`, `dummy` or `xxxx`, and any line that contains `secret-scan:allow`. Use the marker only for test fixtures, and prefer building a fixture at run time from pieces, as `tests/unit/secret-scan.test.ts` does.

```bash
node .kiro/hooks/secret-scan.mjs --changed   # working tree against HEAD, plus untracked files. Exit 1 on a finding.
node .kiro/hooks/secret-scan.mjs --staged    # only what is staged. Exit 1 on a finding.
```

Only added lines are scanned, so a credential that was committed long ago is not reported again (rotate it, and remove it from history, if there is one).

**Refuse bad commits yourself.** Agents are covered by the hooks above. For your own `git commit`, install the scanner as a git `pre-commit` hook. This works in a worktree too, because it asks git where the hooks folder is:

```bash
hook="$(git rev-parse --git-path hooks)/pre-commit"
printf '#!/bin/sh\nnode .kiro/hooks/secret-scan.mjs --staged\n' > "$hook"   # only if you have no pre-commit hook yet
chmod +x "$hook"
```

## Agents

Start one with Kiro CLI from the repository root:

```bash
kiro-cli chat --agent builder
kiro-cli chat --agent reviewer
# or inside a chat:  /agent swap reviewer
```

### `builder`

Builds one issue from its spec.

- **Tools:** `read`, `write`, `shell`, `grep`, `glob`, `code`, `todo_list`. No web tools and no AWS tool.
- **No file or shell tool is trusted outright.** Reads, searches and writes inside the workspace (`./**`) run without a prompt. Anything outside the workspace asks first.
- **Writes that always ask:** `.kiro/steering/**`, `package.json`, `package-lock.json`, `vite.config.ts`, `tsconfig.json`, `vitest.config.ts`, `vercel.json`, `kit/src/types.ts`, `LICENSE`, `.env*`. These are the files AGENTS.md says only a labelled issue may change.
- **Shell without a prompt:** `npm test`, `npm run typecheck`, `npx vitest ...`, read-only `git` (`status`, `diff`, `log`, `show`, `rev-parse`, `ls-files`, listing branches), `git add`, `git commit`. Commands with `;`, `&`, `|`, `<`, `>`, `$` or a backtick in the arguments fall outside these rules and ask.
- **Shell that is refused:** force push, `git reset --hard`, `git clean`, `rm -rf`, `sudo`, `curl`, `wget`, `ssh`, `scp`, `nc`, and `npm install`, `uninstall`, `update` or `ci`. A new dependency needs a `shared-file` issue.
- **Context:** loads `AGENTS.md` and all steering files. The prompt tells it to follow the claim protocol, edit only the files its issue owns, tick `tasks.md` after each task, and meet the definition of done.
- **MCP:** loads `settings/mcp.json`. Its tools ask before each use.

### `reviewer`

Checks a diff. It cannot change anything.

- **Tools:** `read`, `grep`, `glob`, `shell`. No `write`, no `code`, no web.
- **Shell:** denied unless the command is a read-only `git` command (`status`, `diff`, `log`, `show`, `rev-parse`, `ls-files`, `merge-base`). Redirects, pipes, `--output` and `--ext-diff` are refused.
- **Offline:** it does not load the MCP settings.
- **Output:** findings ranked BLOCKER, MAJOR, MINOR, each with file, line and the rule broken, then a last line `VERDICT: APPROVE` or `VERDICT: NEEDS_CHANGES`.
- **Checks:** owned files only, contract unchanged, every spec requirement met and every task ticked, every listed property tested with 200 or more runs, the definition of done (AGENTS.md §6), structure rules, voice, commit style and Kiro notes in the PR.

Try it: `kiro-cli chat --agent reviewer` and ask "Review `git diff main...HEAD` for issue #11".

## MCP: library documentation

`settings/mcp.json` declares one server, `context7`, at `https://mcp.context7.com/mcp`. It gives an agent current documentation for libraries such as PeerJS, qrcode, pdf.js and Vite. It works **without a key**, at Context7's lower rate limit. No key is stored in the repository.

To use your own key, which raises the limit:

1. Create a key at <https://context7.com/dashboard> and put it in your shell profile, outside the repository:

   ```bash
   export CONTEXT7_API_KEY="<your key>"
   ```

2. In your working copy, add a `headers` block to the server in `.kiro/settings/mcp.json`. The file references the variable. It never contains the key:

   ```json
   { "mcpServers": { "context7": {
       "url": "https://mcp.context7.com/mcp",
       "headers": { "Authorization": "Bearer ${CONTEXT7_API_KEY}" }
   } } }
   ```

3. Keep that edit local so it is not committed: `git update-index --skip-worktree .kiro/settings/mcp.json`. Builders without a key would otherwise send the text `Bearer ${CONTEXT7_API_KEY}`, because Kiro leaves a variable that is not set unexpanded.

4. In the Kiro IDE, approve the variable under the setting "Mcp Approved Env Vars" when asked.

Run `kiro-cli mcp list` to see which agents loaded the server. Custom agents load it only if they set `useLegacyMcpJson`, which the `builder` does.

## Checking this setup

```bash
npm run typecheck && npm test                              # includes tests/unit/kiro-config.test.ts and the scanner and matcher property tests
kiro-cli agent validate --path .kiro/agents/builder.json
kiro-cli agent validate --path .kiro/agents/reviewer.json  # prints nothing when the file is valid
```

`kiro-cli agent validate` exits 0 even when the file is wrong; it prints the error and you must read the output. It also accepts fields it does not know, so the tests in `tests/unit/kiro-config.test.ts` check the fields that matter.

## If a hook does not fire

- The file trigger fires only for edits the agent made. Edit through the agent, or run the command by hand.
- Check the hook is listed: `/hooks` in Kiro CLI, or the Agent Hooks panel in the IDE.
- Check the matcher against the path with `node -e "console.log(new RegExp(process.argv[1]).test(process.argv[2]))" '<matcher>' '<path>'`.
- A hook with `enabled: false` is skipped.
