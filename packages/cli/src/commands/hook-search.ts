// compass: variance-authority.report.agent-surface

/**
 * The names a search looks for, read from its command: each alternative of a
 * pattern that is one identifier. The rest of a pattern asks for text, which
 * the search itself answers.
 */

import { basename, join, resolve } from 'node:path';
import { commandsOf } from '@variance-authority/core/words';

/** One name searched for, and the paths it was looked for in, the likelier reading of each first. */
export interface Searched {
  readonly name: string;
  readonly places: readonly string[];
}

/** The short and long options that take the next word as their value, by the program that reads them. */
const VALUED = {
  rg: { short: 'ABCEMTdefgjmrt', long: ['after-context', 'before-context', 'context', 'encoding', 'max-columns', 'type-not', 'max-depth', 'regexp', 'file', 'glob', 'iglob', 'threads', 'max-count', 'replace', 'type', 'sort', 'sortr', 'color', 'colors', 'engine', 'max-filesize', 'pre', 'pre-glob', 'ignore-file', 'path-separator', 'context-separator', 'field-match-separator', 'type-add'] },
  grep: { short: 'ABCDdefm', long: ['after-context', 'before-context', 'context', 'regexp', 'file', 'max-count', 'include', 'exclude', 'exclude-dir', 'exclude-from', 'label'] },
} as const;

/** The names `pattern` looks for: an alternative that is an identifier, however its edges are marked. */
export function namesIn(pattern: string): readonly string[] {
  return pattern.split(/\\?\|/).flatMap((one) => {
    const name = one.replace(/^(?:\\b|\\<|\(|\^)+/, '').replace(/(?:\\b|\\>|\\?\(|\)|\$)+$/, '');
    return /^[A-Za-z_$][\w$]*$/.test(name) ? [name] : [];
  });
}

/** The names the searches of a shell command look for, in the order written. A search that filters another command's output looks in no file, and is none. */
export function searchedBy(command: string, cwd: string, home: string): readonly Searched[] {
  const found: Searched[] = [];
  // Where the line stands: nowhere known once it moves by a variable.
  let at: string | undefined = cwd;
  for (const { words, piped } of commandsRead(command)) {
    if (words[0] === 'cd') at = at === undefined && !words[1]?.startsWith('/') ? undefined : placeOf(words[1] ?? '~', at ?? cwd, home);
    const asked = argumentsOf(words);
    if (asked === undefined || at === undefined || (piped && asked.paths.length === 0)) continue;
    // The host reports the directory before a `cd` or after it, so a relative path is read both ways.
    const paths = asked.paths.length === 0 ? ['.'] : asked.paths;
    const places = [...new Set([at, cwd].flatMap((from) => paths.flatMap((path) => placeOf(path, from, home) ?? [])))];
    if (places.length > 0) found.push(...asked.patterns.flatMap(namesIn).map((name) => ({ name, places })));
  }
  return found;
}

/** The commands of a line, or none when a quote is left open: a comment's apostrophe opens one. */
function commandsRead(command: string): ReturnType<typeof commandsOf> {
  try {
    return commandsOf(command);
  } catch {
    return [];
  }
}

/** Where `path` is, up to its first glob, or nothing when a variable says where. */
function placeOf(path: string, from: string, home: string): string | undefined {
  if (path.includes('$')) return undefined;
  const named = path.replace(/[^/]*[*?[{].*$/, '');
  return named === '~' || named.startsWith('~/') ? join(home, named.slice(1)) : resolve(from, named);
}

/** The patterns and paths of one `rg`, `grep` or `git grep`, or nothing when the words are another command or list what does not match. */
function argumentsOf(words: readonly string[]): { readonly patterns: readonly string[]; readonly paths: readonly string[] } | undefined {
  const start = words.findIndex((word) => !/^\w+=/.test(word));
  const program = basename(words[start] ?? '');
  const git = program === 'git' && words[start + 1] === 'grep';
  if (!git && !/^(?:rg|[ef]?grep)$/.test(program)) return undefined;

  const { short, long }: { readonly short: string; readonly long: readonly string[] } = VALUED[program === 'rg' ? 'rg' : 'grep'];
  const patterns: string[] = [];
  const plain: string[] = [];
  let given = false;
  const rest = words.slice(start + (git ? 2 : 1));
  for (let at = 0; at < rest.length; at += 1) {
    const word = rest[at] as string;
    if (word === '--') {
      plain.push(...rest.slice(at + 1));
      break;
    }
    if (!/^-./.test(word)) {
      plain.push(word);
      continue;
    }
    const [, name = '', joined] = /^--([^=]+)(?:=(.*))?$/s.exec(word) ?? [];
    const letter = name === '' ? word.slice(1).split('').findIndex((one) => short.includes(one)) + 1 : 0;
    const flags = name === '' ? word.slice(1, letter === 0 ? undefined : letter) : '';
    if (flags.includes('v') || /^(?:invert-match|files|files-without-match|type-list)$/.test(name)) return undefined;
    if (letter === 0 && !long.includes(name)) continue;
    const said = name === '' ? word.slice(letter + 1) : joined;
    const value = said === undefined || (name === '' && said === '') ? rest[(at += 1)] : said;
    const option = name === '' ? word[letter] : name;
    if (option === 'e' || option === 'regexp') patterns.push(value ?? '');
    given ||= option === 'e' || option === 'regexp' || option === 'f' || option === 'file';
  }
  return given ? { patterns, paths: plain } : { patterns: plain.slice(0, 1), paths: plain.slice(1) };
}
