// compass: variance-authority.report.agent-surface

/**
 * The names a search looks for: each alternative of its pattern that is one
 * identifier. The rest of a pattern asks for text, which the search itself
 * answers.
 */

import { resolve } from 'node:path';
import { isIdentifier } from '@variance-authority/core/words';

/** One name searched for, and every place it may have been looked for in. */
export interface Searched {
  readonly name: string;
  readonly places: readonly string[];
}

/** A word the shell passes on as it is written. */
const BARE = /[^\s;&|<>$`'"\\*?(){}~-][^\s;&|<>$`'"\\*?(){}]*/.source;
/** A pattern in double quotes keeps its backslashes, save before what a shell reads there. */
const PATTERN = `"((?:[^"$\`\\\\]|\\\\[^"$\`\\\\\\n])+)"|'([^']+)'|(${BARE})`;
/** One path, as {@link pathOf} takes it from its match. */
export const PATH = `"([^"$\`\\\\]+)"|'([^']+)'|(${BARE})`;
/** One search and nothing else, with no option but letters that take no value. */
const SEARCH = new RegExp(`^(rg(?:[ \\t]+-[niwFHoscSPlNuUI]+)*|(?:git[ \\t]+grep|[ef]?grep)(?:[ \\t]+-[nrRiwEFHhosPlcI]+)*)[ \\t]+(?:${PATTERN})((?:[ \\t]+(?:${PATH}))*)\\s*$`);

/** How a program spells a bar between alternatives, and one group around all of them. */
interface Syntax {
  readonly bar: RegExp;
  readonly group: RegExp;
}

/** As `rg` and `grep -E` read a pattern: a backslash makes a bar or a parenthesis text. */
export const EXTENDED: Syntax = { bar: /(?<!\\)\|/, group: /^(?:\\b|\\<|\^)*\((?:\?:)?([^()[\]]*)\)(?:\\b|\\>|\$)*$/ };
/** As plain `grep` reads one: without a backslash either is text. */
const BASIC: Syntax = { bar: /\\\|/, group: /^(?:\\b|\\<|\^)*\\\(([^()[\]]*)\\\)(?:\\b|\\>|\$)*$/ };

/** The path a match of {@link PATH}, with no group before it, holds. */
export function pathOf([, double, single, bare]: RegExpExecArray): string {
  return (double ?? single ?? bare) as string;
}

/** The names a command searches for, run in one of `dirs`: none unless it is one plain `rg`, `grep` or `git grep`. */
export function searchedBy(command: string, dirs: readonly string[]): readonly Searched[] {
  const [, program = '', double, single, bare, rest = ''] = SEARCH.exec(command) ?? [];
  const paths = [...rest.matchAll(new RegExp(PATH, 'g'))].map(pathOf);
  const places = dirs.flatMap((dir) => (paths.length === 0 ? ['.'] : paths).map((path) => resolve(dir, path)));
  return namesIn(double ?? single ?? bare ?? '', syntaxOf(program)).map((name) => ({ name, places }));
}

/** How `program`, a search command up to its pattern, reads it: undefined when as text. */
function syntaxOf(program: string): Syntax | undefined {
  if (/^f|\s-\w*F/.test(program)) return undefined;
  return /^(?:rg|e)|\s-\w*[EP]/.test(program) ? EXTENDED : BASIC;
}

/** The names `pattern` looks for, read by `syntax`: an alternative that is an identifier, however its edges are marked. One group around all of them is an edge, and any other is text. */
export function namesIn(pattern: string, syntax: Syntax | undefined): readonly string[] {
  if (syntax === undefined) return isIdentifier(pattern) ? [pattern] : [];
  return (syntax.group.exec(pattern)?.[1] ?? pattern).split(syntax.bar).flatMap((one) => {
    const name = one.replace(/^(?:\\b|\\<|\^)+/, '').replace(/(?:\\b|\\>|\\?\(|\$)+$/, '');
    return isIdentifier(name) ? [name] : [];
  });
}
