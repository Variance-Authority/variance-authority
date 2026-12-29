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

import { within } from '@variance-authority/core/relate';
import type { SourceTree } from '@variance-authority/sense/source-index';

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

/** The `ignore` globs of the suite named, or of the only one declared; absent ignores nothing. */
export async function suiteIgnore(root: string, named: string | undefined): Promise<readonly string[] | undefined> {
  const { onlySuite, declaredSuites } = await import('@variance-authority/sense/suites');
  const declared = declaredSuites(root);
  const suite = named ?? onlySuite(declared);
  return suite === undefined ? undefined : declared?.find((one) => one.name === suite)?.ignore;
}
