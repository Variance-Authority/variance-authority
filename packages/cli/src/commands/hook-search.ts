// compass: variance-authority.report.agent-surface

/**
 * The names a search looks for, read from its command: each alternative of a
 * pattern that is one identifier. The rest of a pattern asks for text, which
 * the search itself answers.
 */

import { basename } from 'node:path';
import { parseArgs } from 'node:util';
import { isIdentifier } from '@variance-authority/core/words';
import { folderAt, type Ran, type Word } from './hook-shell.js';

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

/** The names the searches among `ran` look for, in the order written. A search that filters another command's output looks in no file, and is none, and so is one of a path the command does not spell out. */
export function searchedBy(ran: readonly Ran[], home: string): readonly Searched[] {
  return ran.flatMap(({ words, piped, dirs }) => {
    const asked = argumentsOf(words);
    if (asked === undefined || (piped && asked.paths.length === 0)) return [];
    const places = dirs.flatMap((dir) => (asked.paths.length === 0 ? [{ text: '.' }] : asked.paths).map((path) => folderAt(path, dir, home)));
    if (!places.every((place) => place !== undefined)) return [];
    return asked.patterns.flatMap(namesIn).map((name) => ({ name, places }));
  });
}

/** The patterns and paths of one `rg`, `grep` or `git grep`, or nothing when the words are another command or list what does not match. A pattern the shell writes a part of is left out. */
function argumentsOf(words: readonly Word[]): { readonly patterns: readonly string[]; readonly paths: readonly Word[] } | undefined {
  const start = words.findIndex(({ text }) => !/^\w+=/.test(text));
  const program = basename(words[start]?.text ?? '');
  const git = program === 'git' && words[start + 1]?.text === 'grep';
  if (!git && !/^(?:rg|[ef]?grep)$/.test(program)) return undefined;

  const { short, long } = VALUED[program === 'rg' ? 'rg' : 'grep'];
  const rest = words.slice(start + (git ? 2 : 1));
  const { tokens } = parseArgs({
    args: rest.map(({ text }) => text),
    options: Object.fromEntries([...[...short].map((letter) => [letter, { type: 'string', short: letter }] as const), ...long.map((name) => [name, { type: 'string' }] as const)]),
    strict: false,
    allowPositionals: true,
    tokens: true,
  });
  const options = tokens.filter((token) => token.kind === 'option');
  // `rg -L` follows links; `grep -L` lists the files without a match.
  if (options.some(({ name }) => /^(?:v|invert-match|not|files|files-without-match|type-list)$/.test(name) || (name === 'L' && program !== 'rg'))) return undefined;

  const plain = tokens.flatMap((token) => (token.kind === 'positional' ? [rest[token.index]!] : []));
  const given = options.some(({ name }) => /^(?:e|regexp|f|file)$/.test(name));
  const patterns = given
    ? options.flatMap(({ name, index, inlineValue, value }) => (/^(?:e|regexp)$/.test(name) && value !== undefined ? [{ ...rest[inlineValue ? index : index + 1]!, text: value }] : []))
    : plain.slice(0, 1);
  const paths = given ? plain : plain.slice(1);
  return {
    patterns: patterns.flatMap(({ text, variable }) => (variable ? [] : [text])),
    // Git reads a glob the shell left alone, and a path that opens with `:` as a filter; the others take a path as it is written.
    paths: git ? paths.filter(({ text }) => !text.startsWith(':')).map(withGlob) : paths,
  };
}

/** `path` with the first glob git finds in it. */
function withGlob(path: Word): Word {
  const glob = path.glob ?? path.text.search(/[*?[]/);
  return glob === -1 ? path : { ...path, glob };
}
