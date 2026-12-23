// compass: variance-authority.reach
/**
 * The tests of one selection, grouped by the commit they last ran at and the
 * texts they ran over there, each group judged on its own change to one tree.
 *
 * The journal's commit is where most tests ran, and a stand is where the rest
 * did (`standsOf`, in sense). Every
 * group's change is read to the same tree object, written once of the working
 * state, so a file that moves while the reading runs moves no group apart from
 * another. A group is charged its own change and nothing else: what moved since
 * the journal's commit is no change for a test that ran later on a branch that
 * merged it.
 *
 * A group whose change cannot be read or placed, whose install cannot be
 * compared, or whose change moves what the suite rests on runs whole, and a
 * note names it.
 * Only every group doing so runs the suite.
 */

import {
  preconditionDistance,
  type ExecutionNarrowing,
  type SelectionReason,
  type TestDistance,
} from '@variance-authority/sense/narrowing';
import type { Snapshot } from '@variance-authority/sense/record-location';
import type { Stand } from '@variance-authority/sense/stands';
import type { InstallDiff } from './installed.js';
import { blobs } from './patch-blobs.js';
import { many } from './prose-counts.js';
import { diffToTree } from './since.js';

/** The tests that last ran at one commit over the same texts, and what changed from those to the tree. */
export interface Group {
  /** The stand they last ran at; absent for the tests read from the journal's commit. */
  readonly stand?: Stand;
  /** The change from there to the tree, with no context lines; absent when git could not write it. */
  readonly diff?: string;
  /** The files the group's change names. */
  readonly changed: readonly string[];
  /** The files the group ran over a text of that nobody kept, charged whole (`sinceTexts`). */
  readonly unknown?: readonly string[];
}

/** Why a group runs whole: its change unread, its install or a file not placed, or what the suite rests on moved by it. */
export type Hit =
  | { readonly kind: 'undiffable' }
  | { readonly kind: 'install'; readonly whole: string }
  | { readonly kind: 'before'; readonly says: string; readonly rests: readonly string[] };

/**
 * The journal's group first, charged `diff`, the change from `commit`, then
 * one per stand, read from what its tests ran over to the snapshot's tree
 * (`sinceTexts`).
 */
export async function groupsOf(
  stands: readonly Stand[],
  diff: string,
  snapshot: Extract<Snapshot, { tree: string }> | undefined,
  { here, commit, kept }: { readonly here: string; readonly commit: string; readonly kept: (digest: string) => string | undefined },
): Promise<readonly Group[]> {
  const { changedLines } = await import('@variance-authority/sense/change');
  const names = (change: string) => [...changedLines(change).keys()];
  const own = { diff, changed: names(diff) };
  if (stands.length === 0) return [own];
  const { sinceTexts } = await import('@variance-authority/sense/stands');
  const since = new Map(await Promise.all([...new Set(stands.map((stand) => stand.commit))].map(async (at) =>
    [at, snapshot === undefined ? undefined : await diffToTree(at, snapshot.tree, { cwd: here, unified: 0, env: snapshot.env })] as const,
  )));
  const written = stands.flatMap((stand) => {
    const one = since.get(stand.commit);
    return one === undefined ? [] : [{ stand, diff: one }];
  });
  // Read from the tree the diffs name, and by git, so an ending or a byte no hunk shows is read as it stands.
  const name = (file: string) => `${snapshot?.tree}:${file}`;
  const tree = await blobs(written.flatMap(({ stand }) => Object.keys(stand.texts ?? {}).map(name)), here, snapshot?.env);
  const read = sinceTexts(written, { root: here, commit, tree: (file) => tree.get(name(file)), kept });
  return [
    own,
    ...stands.filter((stand) => since.get(stand.commit) === undefined).map((stand): Group => ({ stand, changed: [] })),
    ...read.map((one): Group => ({ stand: one.stand, diff: one.diff, changed: names(one.diff), ...(one.unknown.length === 0 ? {} : { unknown: one.unknown }) })),
  ];
}

/**
 * The groups that run whole because their change, install comparison or
 * install reach could not be established. `installs` is keyed by the stand,
 * `undefined` for the journal's own. With `indexRefusal` the graph is an
 * older commit's, which cannot show that no test reaches one of `unplaced`, the
 * changed files the record holds no measurement of.
 */
export function unreadHits(
  groups: readonly Group[],
  installs: ReadonlyMap<Stand | undefined, InstallDiff | undefined>,
  indexRefusal: string | undefined,
  unplaced: readonly string[] = [],
): Map<Group, Hit> {
  const hits = new Map<Group, Hit>();
  for (const group of groups) {
    if (group.diff === undefined) {
      hits.set(group, { kind: 'undiffable' });
      continue;
    }
    const installed = installs.get(group.stand);
    if (installed !== undefined && 'whole' in installed) {
      hits.set(group, { kind: 'install', whole: installed.whole });
      continue;
    }
    if (indexRefusal === undefined) continue;
    const file = group.changed.find((one) => unplaced.includes(one));
    if (installed !== undefined && (installed.packages.length > 0 || installed.moved.length > 0)) {
      hits.set(group, { kind: 'install', whole: `${indexRefusal}, so the changed install's reach could not be established` });
    } else if (file !== undefined) {
      hits.set(group, { kind: 'install', whole: `${indexRefusal}, and the record holds no measurement of ${file}` });
    }
  }
  return hits;
}

/**
 * Why the suite runs whole, when every group in `hits` does; `undefined` while
 * one group is still read. A `before` hit answers first, with every rest any
 * group moved, then the journal's install: the journal's own change is never
 * unwritten, since without it nothing is selected at all.
 */
export function suiteHit(groups: readonly Group[], hits: ReadonlyMap<Group, Hit>): Exclude<Hit, { kind: 'undiffable' }> | undefined {
  if (hits.size < groups.length) return undefined;
  const journal = hits.get(groups[0]!)!;
  const befores = groups.flatMap((group) => {
    const hit = hits.get(group)!;
    return hit.kind === 'before' ? [hit] : [];
  });
  if (befores.length === 0) return journal.kind === 'install' ? journal : undefined;
  const says = (journal.kind === 'before' ? journal : befores[0]!).says;
  return { kind: 'before', says, rests: [...new Set(befores.flatMap((hit) => hit.rests))].sort() };
}

/** The note for the texts `group` ran over that nobody kept; none when every one is known. */
export function unknownNote({ stand, unknown }: Group): readonly string[] {
  if (stand === undefined || unknown === undefined) return [];
  const more = unknown.length > 5 ? `, and ${unknown.length - 5} more` : '';
  return [
    `${many(stand.tests.length, 'test file')} last ran at ${stand.commit.slice(0, 12)} over ${many(unknown.length, 'uncommitted text')} not kept here, ` +
      `so ${unknown.length === 1 ? 'the file is' : 'the files are'} read as changed whole: ${unknown.slice(0, 5).join(', ')}${more}`,
  ];
}

/** The note a group that runs whole gives, after the verdict; none for the journal's group when every group runs. */
export function hitNote(group: Group, hit: Hit, commit: string | undefined): string {
  const at = (group.stand?.commit ?? commit)?.slice(0, 12);
  if (group.stand === undefined) {
    const which = `every test file read from the journal's commit ${at}`;
    const why = hit.kind === 'before' ? hit.says : hit.kind === 'install' ? hit.whole : `git could not write the diff from ${at} to the tree`;
    return `${why}, so ${which} runs`;
  }
  const count = group.stand.tests.length;
  const they = count === 1 ? 'it runs' : 'they run';
  if (hit.kind === 'undiffable') return `git could not write the diff from ${at}, where ${many(count, 'test file')} last ran, to the tree, so ${they}`;
  if (hit.kind === 'install') return `${many(count, 'test file')} last ran at ${at}, and ${hit.whole}, so ${they}`;
  return `${hit.says}, so ${count === 1 ? 'the test file that last ran there runs' : `the ${count} test files that last ran there run`}`;
}

type Answer = { readonly narrowing: ExecutionNarrowing; readonly distances?: readonly TestDistance[] };

/**
 * The answer that runs every one of `tests`: a stand's, given without asking
 * the journal, or the journal's own with every test it holds entered. A moved
 * rest is each test's reason, as a precondition the suite runs first.
 */
export function everyTest(tests: readonly string[], hit: Hit, answer?: Answer): Answer {
  const all = answer === undefined ? tests : [...new Set([...answer.narrowing.entered, ...answer.narrowing.whole, ...(answer.narrowing.incomplete ?? [])])];
  const narrowing = answer?.narrowing ?? { whole: [], entered: [], unread: [], stale: [], because: [] };
  if (hit.kind !== 'before') return { ...answer, narrowing: { ...narrowing, entered: all } };
  const via: readonly SelectionReason[] = hit.rests.map((name) => ({ kind: 'precondition', name }));
  const from = hit.rests[0]!;
  return {
    ...answer,
    narrowing: { ...narrowing, entered: all, because: [...(narrowing.because ?? []), ...all.map((test) => ({ test, via }))] },
    distances: [...(answer?.distances ?? []), ...all.map((test) => preconditionDistance(test, from))],
  };
}
