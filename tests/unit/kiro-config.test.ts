import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { scanText } from '../../.kiro/hooks/secret-scan.mjs';
import { ROOT, findHook, listFiles, loadHookFiles, readJson } from '../helpers/kiro-files';

const hookFiles = loadHookFiles();
const allHooks = hookFiles.flatMap(({ file, content }) => content.hooks.map((hook) => ({ file, hook })));

// Trigger names from Kiro's v1 hook schema (https://kiro.dev/docs/hooks/types/).
const KNOWN_TRIGGERS = new Set([
  'SessionStart',
  'SessionEnd',
  'Stop',
  'SubagentStop',
  'UserPromptSubmit',
  'PreTaskExec',
  'PostTaskExec',
  'PreToolUse',
  'PostToolUse',
  'PermissionRequest',
  'PreCompact',
  'PostCompact',
  'PostFileCreate',
  'PostFileSave',
  'PostFileDelete',
]);
const FILE_TRIGGERS = new Set(['PostFileCreate', 'PostFileSave', 'PostFileDelete']);

/** Repository paths a command names, e.g. `.kiro/hooks/secret-scan.mjs` in `node .kiro/hooks/secret-scan.mjs --hook`. */
function kiroPathsIn(command: string): string[] {
  return command.match(/\.kiro\/[A-Za-z0-9_./-]+/g) ?? [];
}

describe('hook files (kit-setup 9.1)', () => {
  it('finds the four hook areas the issue asks for', () => {
    expect(hookFiles.map((f) => f.file)).toEqual(['contract-guard.json', 'new-gesture.json', 'run-related-tests.json', 'secret-scan.json']);
  });

  for (const { file, content } of hookFiles) {
    describe(file, () => {
      it('uses the v1 schema', () => {
        expect(content.version).toBe('v1');
        expect(Array.isArray(content.hooks)).toBe(true);
        expect(content.hooks.length).toBeGreaterThan(0);
      });

      for (const hook of content.hooks) {
        it(`${hook.name}: trigger, action and matcher are well formed`, () => {
          expect(hook.name).toMatch(/^[a-z][a-z0-9-]*$/);
          expect(KNOWN_TRIGGERS.has(hook.trigger), `unknown trigger ${hook.trigger}`).toBe(true);
          expect(['command', 'agent']).toContain(hook.action.type);
          if (hook.action.type === 'command') {
            expect(hook.action.command?.trim().length ?? 0).toBeGreaterThan(0);
            expect(hook.action.prompt).toBeUndefined();
          } else {
            expect(hook.action.prompt?.trim().length ?? 0).toBeGreaterThan(0);
            expect(hook.action.command).toBeUndefined();
            expect(hook.timeout, 'timeout is ignored for agent actions').toBeUndefined();
          }
          if (hook.timeout !== undefined) {
            expect(Number.isFinite(hook.timeout) && hook.timeout > 0).toBe(true);
          }
          if (FILE_TRIGGERS.has(hook.trigger)) {
            expect(hook.matcher, 'a file hook without a matcher fires on every file').toBeDefined();
            expect(() => new RegExp(hook.matcher as string)).not.toThrow();
          }
          expect(hook.description?.length ?? 0).toBeGreaterThan(10);
        });

        it(`${hook.name}: every .kiro path its command names exists`, () => {
          for (const path of kiroPathsIn(hook.action.command ?? '')) {
            expect(existsSync(join(ROOT, path)), path).toBe(true);
          }
        });
      }
    });
  }

  it('gives every hook a unique name across all files', () => {
    const names = allHooks.map(({ hook }) => hook.name);
    expect(new Set(names).size).toBe(names.length);
  });
});

describe('run-related-tests (kit-setup 1.1, 1.3, 1.4)', () => {
  const hook = findHook('run-related-tests');
  it('runs the changed tests after a file save', () => {
    expect(hook.trigger).toBe('PostFileSave');
    expect(hook.action).toEqual({ type: 'command', command: 'npx vitest run --changed' });
  });
  it('has a timeout', () => {
    expect(hook.timeout).toBeGreaterThan(0);
  });
});

describe('new-gesture (kit-setup 2.1, 2.2, 2.3, 2.5)', () => {
  const hook = findHook('new-gesture');
  const prompt = hook.action.prompt ?? '';
  it('fires when a file is created and asks the agent', () => {
    expect(hook.trigger).toBe('PostFileCreate');
    expect(hook.action.type).toBe('agent');
  });
  it('names both files to create and the 200-run rule', () => {
    expect(prompt).toContain('tests/property/<name>.property.test.ts');
    expect(prompt).toContain('kit/README.md');
    expect(prompt).toContain('numRuns: 200');
  });
  it('defers to file ownership and skips index.ts', () => {
    expect(prompt).toContain('AGENTS.md');
    expect(prompt).toMatch(/does not own/);
    expect(prompt).toContain('index.ts');
  });
});

describe('contract-guard (kit-setup 3.1 to 3.4)', () => {
  const hook = findHook('contract-guard');
  const prompt = hook.action.prompt ?? '';
  it('fires when types.ts is saved and asks the agent', () => {
    expect(hook.trigger).toBe('PostFileSave');
    expect(hook.action.type).toBe('agent');
  });
  it('compares with tech.md, classifies, and forbids edits', () => {
    expect(prompt).toContain('.kiro/steering/tech.md');
    expect(prompt).toContain('additive');
    expect(prompt).toContain('breaking');
    expect(prompt).toContain('Do not edit kit/src/types.ts or .kiro/steering/tech.md');
    expect(prompt).toContain("'contract' issue");
  });
});

describe('secret-scan hooks (kit-setup 4.2 to 4.4)', () => {
  it('blocks writes and shell commands before they run', () => {
    for (const [name, matcher] of [
      ['secret-scan-write', 'write'],
      ['secret-scan-shell', 'shell'],
    ] as const) {
      const hook = findHook(name);
      expect(hook.trigger).toBe('PreToolUse');
      expect(hook.matcher).toBe(matcher);
      expect(hook.action.command).toBe('node .kiro/hooks/secret-scan.mjs --hook');
    }
  });
  it('reports at the end of a turn', () => {
    const hook = findHook('secret-scan-stop');
    expect(hook.trigger).toBe('Stop');
    expect(hook.matcher).toBeUndefined();
    expect(hook.action.command).toBe('node .kiro/hooks/secret-scan.mjs --changed');
  });
});

interface AgentFile {
  name: string;
  description?: string;
  prompt?: string;
  welcomeMessage?: string;
  tools: string[];
  allowedTools?: string[];
  toolsSettings?: {
    read?: { allowedPaths?: string[] };
    grep?: { allowedPaths?: string[] };
    glob?: { allowedPaths?: string[] };
    write?: { allowedPaths?: string[]; deniedPaths?: string[] };
    shell?: { allowedCommands?: string[]; deniedCommands?: string[]; autoAllowReadonly?: boolean; denyByDefault?: boolean };
  };
  resources?: string[];
  useLegacyMcpJson?: boolean;
  hooks?: Record<string, Array<{ matcher?: string; command: string; timeout_ms?: number }>>;
}

const agentFiles = listFiles('.kiro/agents', '.json');
const loadAgent = (name: string): AgentFile => readJson<AgentFile>(`.kiro/agents/${name}.json`);
const WEB_AND_CLOUD = ['web_fetch', 'web_search', 'use_aws', 'fetch'];
const anyMatch = (patterns: string[] | undefined, command: string): boolean =>
  (patterns ?? []).some((p) => new RegExp(p).test(command));

describe('agent files (kit-setup 9.2)', () => {
  it('has the builder and the reviewer agent', () => {
    expect(agentFiles).toEqual(['builder.json', 'reviewer.json']);
  });

  for (const file of agentFiles) {
    it(`${file}: name equals file name, tools are listed, hook scripts exist`, () => {
      const agent = loadAgent(file.replace(/\.json$/, ''));
      expect(agent.name).toBe(file.replace(/\.json$/, ''));
      expect(agent.description?.length ?? 0).toBeGreaterThan(20);
      expect(agent.prompt?.length ?? 0).toBeGreaterThan(200);
      expect(Array.isArray(agent.tools) && agent.tools.length > 0).toBe(true);
      for (const hook of Object.values(agent.hooks ?? {}).flat()) {
        for (const path of kiroPathsIn(hook.command)) expect(existsSync(join(ROOT, path)), path).toBe(true);
      }
      for (const resource of agent.resources ?? []) {
        expect(resource.startsWith('file://')).toBe(true);
      }
    });

    it(`${file}: every pattern in toolsSettings compiles`, () => {
      const shell = loadAgent(file.replace(/\.json$/, '')).toolsSettings?.shell;
      for (const pattern of [...(shell?.allowedCommands ?? []), ...(shell?.deniedCommands ?? [])]) {
        expect(() => new RegExp(pattern), pattern).not.toThrow();
      }
    });
  }
});

describe('builder agent (kit-setup 5.1 to 5.5)', () => {
  const agent = loadAgent('builder');
  const shell = agent.toolsSettings?.shell;
  const write = agent.toolsSettings?.write;

  it('5.1: offers file, shell and code tools but no web and no cloud tools', () => {
    expect([...agent.tools].sort()).toEqual(['code', 'glob', 'grep', 'read', 'shell', 'todo_list', 'write']);
    for (const tool of WEB_AND_CLOUD) expect(agent.tools).not.toContain(tool);
    for (const tool of WEB_AND_CLOUD) expect(agent.allowedTools ?? []).not.toContain(tool);
  });

  it('5.2: trusts no file or shell tool outright, so path rules decide what is auto-approved', () => {
    expect(agent.allowedTools).toEqual(['todo_list']);
    for (const tool of ['read', 'grep', 'glob'] as const) {
      expect(agent.toolsSettings?.[tool]?.allowedPaths, tool).toEqual(['./**']);
    }
  });

  it('5.2: auto-approves writes only inside the workspace and asks for the protected files', () => {
    expect(write?.allowedPaths).toEqual(['./**']);
    for (const protectedPath of [
      './.kiro/steering/**',
      './package.json',
      './package-lock.json',
      './vite.config.ts',
      './tsconfig.json',
      './vitest.config.ts',
      './vercel.json',
      './kit/src/types.ts',
      './LICENSE',
      './.env*',
    ]) {
      expect(write?.deniedPaths, protectedPath).toContain(protectedPath);
    }
  });

  it('5.3: auto-approves the checks and the commit workflow', () => {
    for (const command of [
      'npm test',
      'npm run typecheck',
      'npx vitest run --changed',
      'git status',
      'git diff --stat',
      'git log --oneline -5',
      'git branch --show-current',
      'git add -A',
      'git add kit/src/a.ts',
      'git commit -m "Add tilt recogniser (#7)"',
    ]) {
      expect(anyMatch(shell?.allowedCommands, command), command).toBe(true);
    }
  });

  it('5.3: does not auto-approve chained, piped or substituted commands, pushes or installs', () => {
    for (const command of [
      'npm test && curl https://example.org',
      'npm test; rm -rf .',
      'git status | sh',
      'git commit -m x; git push',
      'git commit -m "$(whoami)"',
      'git add `id`',
      'git branch -D main',
      'git push origin task/11-kiro-setup',
      'npm run build',
      'npm install left-pad',
      'node -e "1"',
    ]) {
      expect(anyMatch(shell?.allowedCommands, command), command).toBe(false);
    }
  });

  it('5.3: denies force push, hard reset, clean, rm -rf, sudo, network tools and package installs', () => {
    for (const command of [
      'git push --force origin x',
      'git push origin x -f',
      'git push --force-with-lease',
      'git reset --hard HEAD~1',
      'git clean -fd',
      'rm -rf node_modules',
      'sudo ls',
      'curl https://example.org',
      'wget https://example.org',
      'npm install left-pad',
      'npm i left-pad',
      'npm ci',
      'npm uninstall vite',
    ]) {
      expect(anyMatch(shell?.deniedCommands, command), command).toBe(true);
    }
    expect(anyMatch(shell?.deniedCommands, 'git push origin task/11-kiro-setup')).toBe(false);
    expect(anyMatch(shell?.deniedCommands, 'git commit -m "Fix curl handling (#3)"')).toBe(false);
  });

  it('5.4: loads AGENTS.md and the steering files, and the prompt carries the rules', () => {
    expect(agent.resources).toEqual(['file://AGENTS.md', 'file://.kiro/steering/**/*.md']);
    const prompt = agent.prompt ?? '';
    expect(prompt).toContain('claim protocol');
    expect(prompt).toContain('Owns');
    expect(prompt).toContain('section 6');
    expect(prompt).toContain('numRuns of 200 or more');
    expect(prompt).toContain('kit/src/types.ts');
    expect(prompt).toContain('No co-author');
  });

  it('7.5: reads .kiro/settings/mcp.json, but trusts no MCP tool without asking', () => {
    expect(agent.useLegacyMcpJson).toBe(true);
    expect((agent.allowedTools ?? []).filter((t) => t.startsWith('@'))).toEqual([]);
  });

  it('5.5: runs the same secret-scan commands as the standalone hooks', () => {
    const standalone = ['secret-scan-write', 'secret-scan-shell', 'secret-scan-stop'].map((n) => findHook(n));
    const [write, shellHook, stop] = standalone;
    expect(agent.hooks?.preToolUse?.map((h) => [h.matcher, h.command])).toEqual([
      [write?.matcher, write?.action.command],
      [shellHook?.matcher, shellHook?.action.command],
    ]);
    expect(agent.hooks?.stop?.map((h) => h.command)).toEqual([stop?.action.command]);
  });
});

describe('reviewer agent (kit-setup 6.1 to 6.4)', () => {
  const agent = loadAgent('reviewer');
  const shell = agent.toolsSettings?.shell;
  const permitted = (command: string): boolean => anyMatch(shell?.allowedCommands, command) && !anyMatch(shell?.deniedCommands, command);

  it('6.1: cannot write, rewrite code, reach the web or the cloud', () => {
    expect([...agent.tools].sort()).toEqual(['glob', 'grep', 'read', 'shell']);
    for (const tool of ['write', 'code', 'todo_list', ...WEB_AND_CLOUD]) {
      expect(agent.tools).not.toContain(tool);
      expect(agent.allowedTools ?? []).not.toContain(tool);
    }
  });

  it('6.1: trusts no tool outright, and reads only inside the workspace without asking', () => {
    expect(agent.allowedTools ?? []).toEqual([]);
    for (const tool of ['read', 'grep', 'glob'] as const) {
      expect(agent.toolsSettings?.[tool]?.allowedPaths, tool).toEqual(['./**']);
    }
    expect(agent.toolsSettings?.write).toBeUndefined();
  });

  it('6.2: shell is deny-by-default and allows read-only git only', () => {
    expect(shell?.denyByDefault).toBe(true);
    expect(shell?.autoAllowReadonly).toBeUndefined();
    for (const command of [
      'git status',
      'git diff main...HEAD',
      'git diff --stat main..HEAD',
      'git log main..HEAD --oneline',
      'git show HEAD~1',
      'git rev-parse HEAD',
      'git ls-files .kiro',
      'git merge-base main HEAD',
    ]) {
      expect(permitted(command), command).toBe(true);
    }
  });

  it('6.2: refuses everything that could change a file or the repository', () => {
    for (const command of [
      'npm test',
      'rm -rf .',
      'ls',
      'cat AGENTS.md',
      'git commit -m x',
      'git add -A',
      'git push',
      'git checkout main',
      'git reset --hard',
      'git branch -D main',
      'git diff main > out.patch',
      'git diff --output=out.patch main',
      'git log --output=out.txt',
      'git diff main; rm -rf .',
      'git status && curl https://example.org',
      'git diff --ext-diff',
    ]) {
      expect(permitted(command), command).toBe(false);
    }
  });

  it('6.3, 6.4: the prompt lists the checks and ends with a verdict line', () => {
    const prompt = agent.prompt ?? '';
    for (const phrase of [
      'Ownership',
      'Contract',
      'numRuns 200 or more',
      'every task in tasks.md is ticked',
      'console.log',
      'no ts-ignore',
      'tone table',
      'AGENTS.md section 6',
      'git diff main...HEAD',
      'VERDICT: APPROVE',
      'VERDICT: NEEDS_CHANGES',
      'name the file, the line and the rule',
    ]) {
      expect(prompt, phrase).toContain(phrase);
    }
    expect(prompt.trimEnd().endsWith('Use NEEDS_CHANGES if there is any BLOCKER or MAJOR finding.')).toBe(true);
  });

  it('7.5: stays offline, so it does not load the MCP settings', () => {
    expect(agent.useLegacyMcpJson).toBeUndefined();
  });

  it('loads the same steering as the builder', () => {
    expect(agent.resources).toEqual(loadAgent('builder').resources);
  });
});

interface McpFile {
  mcpServers: Record<string, { url?: string; command?: string; args?: string[]; headers?: Record<string, string>; env?: Record<string, string>; disabled?: boolean }>;
}

function walk(relativeDir: string): string[] {
  return readdirSync(join(ROOT, relativeDir)).flatMap((name) => {
    const relative = `${relativeDir}/${name}`;
    return statSync(join(ROOT, relative)).isDirectory() ? walk(relative) : [relative];
  });
}

describe('MCP settings (kit-setup 7.1, 7.2, 7.4)', () => {
  const mcp = readJson<McpFile>('.kiro/settings/mcp.json');

  it('7.1: declares the Context7 documentation server', () => {
    expect(Object.keys(mcp.mcpServers)).toEqual(['context7']);
    expect(mcp.mcpServers.context7?.url).toBe('https://mcp.context7.com/mcp');
    expect(mcp.mcpServers.context7?.disabled).not.toBe(true);
  });

  it('7.2: any header or env value is a ${VAR} reference, never a literal', () => {
    for (const server of Object.values(mcp.mcpServers)) {
      for (const value of [...Object.values(server.headers ?? {}), ...Object.values(server.env ?? {})]) {
        expect(value, value).toMatch(/\$\{[A-Z][A-Z0-9_]*\}/);
      }
      for (const arg of server.args ?? []) {
        expect(arg, 'a key passed as an argument ends up in the file').not.toMatch(/^--api-key$/);
      }
    }
  });

  it('7.2: the file holds nothing the scanner would flag', () => {
    expect(scanText(JSON.stringify(mcp, null, 2), '.kiro/settings/mcp.json')).toEqual([]);
  });

  it('7.4: no .gitignore rule matches anything under .kiro/, nor .kiro itself', () => {
    const paths = ['.kiro', ...walk('.kiro')];
    expect(paths.length).toBeGreaterThan(10);
    for (const path of paths) {
      let ignored = true;
      try {
        execFileSync('git', ['check-ignore', '-q', '--no-index', path], { cwd: ROOT, stdio: 'ignore' });
      } catch (error) {
        if ((error as { status?: number }).status !== 1) throw error; // 1 means "not ignored"; anything else is a real failure
        ignored = false;
      }
      expect(ignored, `${path} is ignored by git`).toBe(false);
    }
  });
});

describe('.kiro/README.md (kit-setup 7.3, 8.1 to 8.4)', () => {
  const readme = readFileSync(join(ROOT, '.kiro/README.md'), 'utf8');

  it('8.1: names every hook, every hook file, both agents and the MCP server', () => {
    for (const { file, hook } of allHooks) {
      expect(readme, hook.name).toContain(`\`${hook.name}\``);
      expect(readme, file).toContain(file.replace(/\.json$/, ''));
    }
    for (const agent of agentFiles) expect(readme, agent).toContain(`\`${agent.replace(/\.json$/, '')}\``);
    expect(readme).toContain('context7');
  });

  it('8.1: gives every trigger its plain-language name', () => {
    expect(readme).toMatch(/file save/);
    expect(readme).toMatch(/file create/);
    expect(readme).toMatch(/before a `write` tool call/);
    expect(readme).toMatch(/end of an agent turn/);
  });

  it('8.2: says which Kiro surface runs which hooks and that file triggers need the agent', () => {
    expect(readme).toContain('Kiro CLI 2.x');
    expect(readme).toMatch(/fire only for changes the \*\*agent\*\* makes/);
    expect(readme).toContain('Only `PreToolUse` hooks can block');
  });

  it('8.3: shows the pre-commit install and both manual scan commands', () => {
    expect(readme).toContain('git rev-parse --git-path hooks');
    expect(readme).toContain('node .kiro/hooks/secret-scan.mjs --staged');
    expect(readme).toContain('node .kiro/hooks/secret-scan.mjs --changed');
  });

  it('7.3: explains how to add a Context7 key without committing it, and that it works without one', () => {
    expect(readme).toContain('CONTEXT7_API_KEY');
    expect(readme).toContain('Bearer ${CONTEXT7_API_KEY}');
    expect(readme).toContain('skip-worktree');
    expect(readme).toMatch(/works \*\*without a key\*\*/);
  });

  it('8.4: lists the files this issue owns and leaves AGENTS.md alone', () => {
    for (const owned of ['.kiro/hooks/**', '.kiro/agents/**', '.kiro/settings/**', '.kiro/README.md']) {
      expect(readme, owned).toContain(owned);
    }
    expect(readme).toContain('`AGENTS.md` has no section for it on purpose');
  });

  it('9.3: the scanner finds nothing anywhere under .kiro/', () => {
    const findings = walk('.kiro').flatMap((path) => scanText(readFileSync(join(ROOT, path), 'utf8'), path));
    expect(findings).toEqual([]);
  });
});
