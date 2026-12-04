// Loads the files under .kiro/ for the configuration tests. Reading only; no test may write here.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const ROOT = resolve(import.meta.dirname, '../..');

export interface HookAction {
  type: string;
  command?: string;
  prompt?: string;
}

export interface HookDef {
  name: string;
  description?: string;
  trigger: string;
  matcher?: string;
  action: HookAction;
  timeout?: number;
  enabled?: boolean;
}

export interface HookFile {
  version: string;
  hooks: HookDef[];
}

export function readJson<T>(relative: string): T {
  return JSON.parse(readFileSync(join(ROOT, relative), 'utf8')) as T;
}

export function listFiles(relativeDir: string, extension: string): string[] {
  const dir = join(ROOT, relativeDir);
  return existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(extension)).sort() : [];
}

export function loadHookFiles(): Array<{ file: string; content: HookFile }> {
  return listFiles('.kiro/hooks', '.json').map((file) => ({ file, content: readJson<HookFile>(`.kiro/hooks/${file}`) }));
}

export function findHook(name: string): HookDef {
  for (const { content } of loadHookFiles()) {
    const hook = content.hooks.find((h) => h.name === name);
    if (hook) return hook;
  }
  throw new Error(`no hook named ${name} in .kiro/hooks/`);
}
