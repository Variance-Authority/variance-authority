// compass: variance-authority.reach
/**
 * What a suite rests on before any of its tests imports anything, and whether
 * this diff moved it.
 *
 * The runner config, the setup it loads, the environment package that setup
 * imports: each runs before the first test does, so no test's recording holds a
 * line of it, and the record would answer a change to one with nobody. Which
 * files those are is a fact only the repository knows, so it is declared — the
 * suite's own `before` beside its kind, and the repository's `before` under
 * every suite — and each entry is walked forward through the whole file graph,
 * so what it loads, directly or not, rests under it too. A change anywhere in
 * that closure runs the whole suite.
 *
 * Nothing declared is nothing before reach. A changed config file then answers
 * like any other file the record holds no line of, and a note says so: the
 * declaration is the operator's to make, and no name rule makes it for them.
 */

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { within } from '@variance-authority/core/relate';
import type { SourceTree } from '@variance-authority/sense/source-index';
import { listed, many } from './prose-counts.js';

/** Whether the diff moved what the suite rests on, and what to say either way. */
export interface Rests {
  /** The files the diff moved before reach, as they were named; empty when it moved none. */
  readonly rests: readonly string[];
  /** The declared entries whose closure holds one of `rests`, in declared order; empty when it moved none. */
  readonly entries: readonly string[];
  /** Said after the verdict whichever way it went. */
  readonly notes: readonly string[];
}

/**
 * Walk `suite`'s declared entries down the source index's tree, and name what of `changed`
 * lies in that closure. A bump arrives here as the files that import it. `suite` is the suite whose record is
 * read; `undefined` reads what every suite rests on, which is the repository's
 * own list when it declares no suites.
 */
export async function restsOf(
  root: string,
  suite: string | undefined,
  changed: readonly string[],
): Promise<Rests> {
  const { beforeOf, declaredSuites } = await import('@variance-authority/sense/suites');
  const entries = suite === undefined
    ? [...beforeOf(root, undefined), ...(declaredSuites(root) ?? []).flatMap((one) => one.before ?? [])]
    : beforeOf(root, suite);
  const whose = suite === undefined ? 'this repository' : `the suite ${suite}`;
  if (entries.length === 0) {
    return {
      rests: [],
      entries: [],
      notes: [
        `${whose} declares nothing before reach, so a change to its runner config or the setup it loads ` +
          'is read like any other file; name them in `before` in variance.config.json to run the whole suite when they change',
      ],
    };
  }

  const tree = await treeAt(root);
  const rests = restsUnder(tree, entries, changed);
  // An entry the tree holds no file of is ordinary when it is a `.nvmrc` or a
  // workflow directory, which load nothing. One that is not on disk at all is
  // a declaration that covers nothing, and is named.
  const missing = entries.filter((entry) => !existsSync(join(root, entry)) && tree.harnessReaches([entry], []) === null);
  return {
    rests,
    // Walked once per entry, and only when the diff moved something before reach.
    entries: rests.length === 0 ? [] : entries.filter((entry) => restsUnder(tree, [entry], rests).length > 0),
    notes:
      missing.length === 0
        ? []
        : [
            `\`before\` names ${many(missing.length, 'path')} not in this checkout (${listed(missing)}), so ` +
              `${missing.length === 1 ? 'it covers' : 'each covers'} only a change that adds it back`,
          ],
  };
}

/** The tree the source index at `index` (the checkout's own by default) draws: the one walk of what a suite rests on, which the coverage count walks too. */
export async function treeAt(root: string, index?: string): Promise<SourceTree> {
  const { sourceTreeOf } = await import('@variance-authority/sense/source-index');
  const tree = await sourceTreeOf(root, index);
  if (tree === null) throw new Error(`no source index is published at ${index ?? root}, so what its suites rest on cannot be walked`);
  return tree;
}

/**
 * The files of `changed` that `entries` reach down `tree`, once each and in
 * code-unit order. A declared entry claims every path under it, so a directory
 * of workflows is one line of config; a file the walk found claims only itself.
 */
export function restsUnder(tree: SourceTree, entries: readonly string[], changed: readonly string[]): readonly string[] {
  if (entries.length === 0) return [];
  const reached = tree.harnessReaches([...entries], [...changed]);
  return [...new Set(changed.filter((file, at) => reached?.[at] === true || within(file, entries)))].sort();
}

/** The sentence a whole run gives for what it rests on, the declared `before` entries that hold it, and `what` moved it. */
export function restsSaid(suite: string | undefined, rests: readonly string[], entries: readonly string[], what = 'this diff'): string {
  const whose = suite === undefined ? 'every suite here' : `the suite ${suite}`;
  const one = rests.length === 1;
  const through = entries.length === 0
    ? ''
    : `, through ${suite === undefined ? 'the' : 'its'} \`before\` ${entries.length === 1 ? 'entry' : 'entries'} ${listed(entries.map((entry) => `\`${entry}\``))}`;
  return `${whose} rests on ${listed(rests)} before any test imports ${one ? 'it' : 'them'}${through}, and ${what} moves ${one ? 'it' : 'them'}`;
}

/** What a selection carries from {@link restsOf}: its notes, and the reason for a whole run when the diff moved what the suite rests on. */
export interface Resting {
  readonly resting?: readonly string[];
  /** The sentence the whole run gives, and the changed files it is for. */
  readonly whole?: { readonly says: string; readonly rests: readonly string[] };
}

/**
 * {@link restsOf}, said: the notes as a selection carries them, and the
 * sentence a whole run gives, naming `what` moved it. `ignore` is the suite's:
 * a file it matches moves none of its tests, so it does not run them all either.
 */
export async function restingOf(
  root: string,
  suite: string | undefined,
  changed: readonly string[],
  ignore: readonly string[] | undefined,
  what?: string,
): Promise<Resting> {
  const { ignoredBy } = await import('@variance-authority/sense/narrowing');
  const ignored = new Set(ignoredBy(ignore, changed));
  const rest = await restsOf(root, suite, ignored.size === 0 ? changed : changed.filter((file) => !ignored.has(file)));
  return {
    ...(rest.notes.length === 0 ? {} : { resting: rest.notes }),
    ...(rest.rests.length === 0 ? {} : { whole: { says: restsSaid(suite, rest.rests, rest.entries, what), rests: rest.rests } }),
  };
}

/**
 * The suite a journey file speaks for: the one named, or the only one declared.
 *
 * Undefined otherwise. A journey file is not kept per suite, so several suites
 * with none named is not refused here as it is where a record is read: the file
 * may be any suite's, and what every one of them rests on is read.
 */
export async function journeySuite(root: string, named: string | undefined): Promise<string | undefined> {
  if (named !== undefined) return named;
  const { onlySuite, declaredSuites } = await import('@variance-authority/sense/suites');
  return onlySuite(declaredSuites(root));
}

/**
 * Whether the suite {@link journeySuite} names is a job: a command and not a
 * test file, so nothing imports it and a doubt about it runs it.
 */
export async function isJobSuite(root: string, named: string | undefined): Promise<boolean> {
  const suite = await journeySuite(root, named);
  if (suite === undefined) return false;
  const { declaredSuites } = await import('@variance-authority/sense/suites');
  return declaredSuites(root)?.find((one) => one.name === suite)?.kind === 'job';
}

/** The `ignore` globs of the suite {@link journeySuite} names; absent ignores nothing. */
export async function suiteIgnore(root: string, named: string | undefined): Promise<readonly string[] | undefined> {
  const suite = await journeySuite(root, named);
  if (suite === undefined) return undefined;
  const { declaredSuites } = await import('@variance-authority/sense/suites');
  return declaredSuites(root)?.find((one) => one.name === suite)?.ignore;
}
