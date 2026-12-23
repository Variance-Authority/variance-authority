/** A diff read and cut by the files it names, as its own text. */

// compass: variance-authority.reach

import { quoted } from './diff-lines.js';

/** A path as a `diff --git` header spells it, unquoted where git quoted it. */
function headerPath(rest: string): string {
  return rest.startsWith('"') ? quoted(rest)[0].slice(2) : rest.slice(2, 2 + (rest.length - 5) / 2);
}

/**
 * The diff with every section for one of `files` left out, so none of them is
 * also read by its hunks. Cut from the diff's own text rather than asked of git
 * with a pathspec per file, which a long branch would push past the argument
 * limit. A `diff --git` line at the start of a line is always a header: a hunk
 * line starts with a space, `+`, `-` or `\`.
 */
export function withoutFiles(diff: string, files: readonly string[]): string {
  return cutFiles(diff, new Set(files)).rest;
}

/** The diff cut in two: the sections for `files`, by file, and the `rest`, as {@link withoutFiles} leaves it. */
export function cutFiles(diff: string, files: ReadonlySet<string>): { readonly rest: string; readonly cut: ReadonlyMap<string, string> } {
  const cut = new Map<string, string>();
  if (files.size === 0) return { rest: diff, cut };
  const rest: string[] = [];
  const sections = new Map<string, string[]>();
  let into = rest;
  for (const line of diff.split('\n')) {
    if (line.startsWith('diff --git ')) {
      const file = headerPath(line.slice('diff --git '.length));
      into = files.has(file) ? (sections.get(file) ?? []) : rest;
      if (into !== rest) sections.set(file, into);
    }
    into.push(line);
  }
  for (const [file, lines] of sections) cut.set(file, lines.join('\n'));
  return { rest: rest.join('\n'), cut };
}

/** A file named with no hunk, which the selector charges every region of. */
export const wholeEntry = (file: string): string => `diff --git ${gitPath('a', file)} ${gitPath('b', file)}`;

/**
 * A path as git writes it on one side of a header: quoted when it holds a
 * control character, a quote or a backslash, because a reader ends a plain
 * path at its first tab or line break and would charge another file.
 */
export function gitPath(side: 'a' | 'b', file: string): string {
  const special = /["\\\p{Cc}]/gu;
  const escaped = file.replace(special, (one) => [...Buffer.from(one)].map((byte) => `\\${byte.toString(8).padStart(3, '0')}`).join(''));
  return escaped === file ? `${side}/${file}` : `"${side}/${escaped}"`;
}
