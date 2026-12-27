// compass: variance-authority.report.agent-surface

/**
 * The names a search looks for, read from its command: each alternative of a
 * pattern that is one identifier. The rest of a pattern asks for text, which
 * the search itself answers.
 */

import { basename } from 'node:path';
import { isIdentifier } from '@variance-authority/core/words';
import { folderAt, ranBy } from './hook-shell.js';

/** One name searched for, and every place it may have been looked for in. */
export interface Searched {
  readonly name: string;
  readonly places: readonly string[];
}

/** The short and long options that take the next word as their value, by the program that reads them. */
const VALUED = {
  rg: { short: 'ABCEMTdefgjmrt', long: ['after-context', 'before-context', 'context', 'encoding', 'max-columns', 'type-not', 'max-depth', 'regexp', 'file', 'glob', 'iglob', 'threads', 'max-count', 'replace', 'type', 'sort', 'sortr', 'color', 'colors', 'engine', 'max-filesize', 'pre', 'pre-glob', 'ignore-file', 'path-separator', 'context-separator', 'field-context-separator', 'field-match-separator', 'type-add', 'type-clear', 'hostname-bin', 'hyperlink-format', 'dfa-size-limit', 'regex-size-limit', 'generate'] },
  grep: { short: 'ABCDdefm', long: ['after-context', 'before-context', 'context', 'regexp', 'file', 'max-count', 'include', 'exclude', 'exclude-dir', 'exclude-from', 'label', 'max-depth', 'binary-files', 'directories', 'devices', 'group-separator', 'threads'] },
} as const;

/** The names `pattern` looks for: an alternative that is an identifier, however its edges are marked. One group around all of them is an edge, and any other is text. */
export function namesIn(pattern: string): readonly string[] {
  const grouped = /^(?:\\b|\\<|\^)*\\?\((?:\?:)?([^()[\]]*?)\\?\)(?:\\b|\\>|\$)*$/.exec(pattern);
  return (grouped?.[1] ?? pattern).split(/\\?\|/).flatMap((one) => {
    const name = one.replace(/^(?:\\b|\\<|\^)+/, '').replace(/(?:\\b|\\>|\\?\(|\$)+$/, '');
    return isIdentifier(name) ? [name] : [];
  });
}

/** The names the searches of a shell command look for, in the order written. A search that filters another command's output looks in no file, and is none, and so is one of a path the command does not spell out. */
export function searchedBy(command: string, cwd: string, home: string): readonly Searched[] {
  return ranBy(command, cwd, home).flatMap(({ words, piped, dirs }) => {
    const asked = argumentsOf(words);
    if (asked === undefined || (piped && asked.paths.length === 0)) return [];
    const places = dirs.flatMap((dir) => (asked.paths.length === 0 ? ['.'] : asked.paths).map((path) => folderAt(path, dir, home)));
    if (!places.every((place) => place !== undefined)) return [];
    return asked.patterns.flatMap(namesIn).map((name) => ({ name, places }));
  });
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
    // `rg -L` follows links; `grep -L` lists the files without a match.
    if (flags.includes('v') || (program !== 'rg' && flags.includes('L')) || /^(?:invert-match|files|files-without-match|type-list)$/.test(name)) return undefined;
    if (letter === 0 && !long.includes(name)) continue;
    const said = name === '' ? word.slice(letter + 1) : joined;
    const value = said === undefined || (name === '' && said === '') ? rest[(at += 1)] : said;
    const option = name === '' ? word[letter] : name;
    if (option === 'e' || option === 'regexp') patterns.push(value ?? '');
    given ||= option === 'e' || option === 'regexp' || option === 'f' || option === 'file';
  }
  return given ? { patterns, paths: plain } : { patterns: plain.slice(0, 1), paths: plain.slice(1) };
}
