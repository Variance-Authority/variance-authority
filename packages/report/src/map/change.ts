// compass: variance-authority.report
/** What a checkout changed since it left the mainline, as a page carries it, and which packages stand on it. */

import type { DrawnMap } from './code-map.js';

/** A checkout's change, its commits and its uncommitted edits together, or why none was read. */
export type ViewChange =
  | { readonly unread: string }
  | {
      /** The commit it is compared with: the merge base of `HEAD` and the mainline. */
      readonly base: string;
      /** The ref the mainline was read at, as a person names it, such as `origin/main`. */
      readonly mainline: string;
      /** The files that differ from `base`, and how many of them no package of the map holds. */
      readonly files: number;
      readonly outside: number;
      /** The directories of the packages that hold the rest, as the map spells them. */
      readonly edited: readonly string[];
    };

const SHORT = 9;

/** The change in one sentence, above the picture. */
export function changeSaid(change: ViewChange): string {
  if ('unread' in change) return `not read: ${change.unread}`;
  const { base, mainline, files, outside, edited } = change;
  const from = `${base.slice(0, SHORT)}, where this checkout left ${mainline}`;
  if (files === 0) return `no file differs from ${from}`;
  const said = `${files} ${files === 1 ? 'file differs' : 'files differ'} from ${from}`;
  if (edited.length === 0) return `${said}, in no package of this map`;
  return `${said}, in ${edited.length} ${edited.length === 1 ? 'package' : 'packages'}${outside === 0 ? '' : `; ${outside} of them ${outside === 1 ? 'is' : 'are'} in no package of this map`}`;
}

/** Why no change can be drawn; nothing where one can. */
export function changeAbsent(change: ViewChange): string | undefined {
  if ('unread' in change) return change.unread;
  return change.edited.length > 0 ? undefined : `no file of a package differs from ${change.base.slice(0, SHORT)}`;
}

/** The names of the packages edited, and of those that import one of them, directly or through others. */
export function changedIn(map: DrawnMap, change: ViewChange): { readonly edited: ReadonlySet<string>; readonly standing: ReadonlySet<string> } {
  const directories = new Set('unread' in change ? [] : change.edited);
  const edited = new Set(map.packages.filter(({ directory }) => directories.has(directory)).map((held) => held.package));
  return { edited, standing: standingOn(map)(edited) };
}

/** Answers, for packages by name, every other package that imports one of them, directly or through others. */
export function standingOn(map: DrawnMap): (names: ReadonlySet<string>) => ReadonlySet<string> {
  const takers = new Map<string, string[]>();
  for (const { package: name, takes } of map.packages) for (const taken of takes) {
    const held = takers.get(taken);
    if (held === undefined) takers.set(taken, [name]);
    else held.push(name);
  }
  return (names) => {
    const reached = new Set(names);
    // A set is walked in the order it grows, so this ends when nothing new imports what it holds.
    for (const name of reached) for (const taker of takers.get(name) ?? []) reached.add(taker);
    return new Set([...reached].filter((name) => !names.has(name)));
  };
}
