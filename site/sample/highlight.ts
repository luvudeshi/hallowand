// Splits a piece of TypeScript into coloured tokens for the code box.
// A small scanner, not a parser. Pure, no DOM. It never drops or changes a
// character: joining the token texts gives the source back.
// See .kiro/specs/site/design.md, "The sample".

export type TokenKind = 'keyword' | 'string' | 'number' | 'comment' | 'call' | 'plain';

export interface Token {
  kind: TokenKind;
  text: string;
}

const KEYWORDS: ReadonlySet<string> = new Set([
  'import', 'from', 'export', 'const', 'let', 'await', 'async', 'function', 'return',
  'if', 'else', 'new', 'type', 'interface', 'true', 'false', 'null', 'undefined',
]);

const isIdStart = (c: string): boolean => /[A-Za-z_$]/.test(c);
const isIdPart = (c: string): boolean => /[A-Za-z0-9_$]/.test(c);
const isDigit = (c: string): boolean => c >= '0' && c <= '9';

/** End index (exclusive) of a quoted string that starts at `start`. Stops at the line end for ' and ". */
function stringEnd(source: string, start: number): number {
  const quote = source[start];
  let i = start + 1;
  while (i < source.length) {
    const c = source[i];
    if (c === '\\') {
      i += 2;
      continue;
    }
    if (c === quote) return i + 1;
    if (c === '\n' && quote !== '`') return i;
    i += 1;
  }
  return source.length;
}

export function tokenise(source: string): Token[] {
  const tokens: Token[] = [];
  let plain = '';

  const flush = (): void => {
    if (plain !== '') tokens.push({ kind: 'plain', text: plain });
    plain = '';
  };
  const push = (kind: TokenKind, end: number, start: number): number => {
    flush();
    tokens.push({ kind, text: source.slice(start, end) });
    return end;
  };

  let i = 0;
  while (i < source.length) {
    const c = source[i] ?? '';
    const next = source[i + 1] ?? '';

    if (c === '/' && next === '/') {
      const nl = source.indexOf('\n', i);
      i = push('comment', nl === -1 ? source.length : nl, i);
    } else if (c === '/' && next === '*') {
      const close = source.indexOf('*/', i + 2);
      i = push('comment', close === -1 ? source.length : close + 2, i);
    } else if (c === "'" || c === '"' || c === '`') {
      i = push('string', Math.min(stringEnd(source, i), source.length), i);
    } else if (isDigit(c)) {
      let end = i + 1;
      while (end < source.length && /[0-9._]/.test(source[end] ?? '')) end += 1;
      i = push('number', end, i);
    } else if (isIdStart(c)) {
      let end = i + 1;
      while (end < source.length && isIdPart(source[end] ?? '')) end += 1;
      const word = source.slice(i, end);
      if (KEYWORDS.has(word)) {
        i = push('keyword', end, i);
      } else if (source[end] === '(') {
        i = push('call', end, i);
      } else {
        plain += word;
        i = end;
      }
    } else {
      plain += c;
      i += 1;
    }
  }
  flush();
  return tokens;
}
