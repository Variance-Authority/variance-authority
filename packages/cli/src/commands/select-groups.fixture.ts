// compass: variance-authority.reach
/**
 * The tests of one selection, grouped by the commit they last ran at, each
 * group judged on its own change to one tree.
 *
 * The journal's commit is where most tests ran, and a stand is where the rest
 * did (`standsOf`, in sense). Every
 * group's change is read to the same tree object, written once of the working
 * state, so a file that moves while the reading runs moves no group apart from
 * another. A group is charged its own change and nothing else: what moved since
 * the journal's commit is no change for a test that ran later on a branch that
 * merged it.
 *
 * Each part of a change is answered by itself. A group whose change git cannot
 * write is answered by imports (`importedOf`). An install that cannot be compared
 * selects no test and takes none from what the rest of the change selects. One
 * whose change moves what the suite rests on runs whole. A note names each. A
 * job has no imports, so any of these doubts runs it.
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
import { many } from './prose-counts.js';
import { diffToTree } from './since.js';

/** The tests that last ran at one commit, and what changed from there to the tree. */
export interface Group {
  /** The stand they last ran at; absent for the tests read from the journal's commit. */
  readonly stand?: Stand;
  /** The change from there to the tree, with no context lines; absent when git could not write it. */
  readonly diff?: string;
  /** The files the group's change names; without a diff, those changed since the mainline's merge base (`withFallbackChange`). */
  readonly changed: readonly string[];
  /** Without a diff, the commit `changed` was read from instead, where one was found. */
  readonly base?: string;
}

/** What the record cannot answer of a group's change: all of it unread, its install not compared, or what the suite rests on moved by it, which alone runs it whole. */
export type Hit =
  | ({ readonly kind: 'undiffable' } & Partial<Unreached>)
  | ({ readonly kind: 'install' } & Unreached)
  | { readonly kind: 'before'; readonly says: string; readonly rests: readonly string[] };

/** The journal's group first, charged `diff`, the change from its commit, then one per stand, charged the change from its own commit to the snapshot's tree. */
export async function groupsOf(
  stands: readonly Stand[],
  diff: string,
  snapshot: Extract<Snapshot, { tree: string }> | undefined,
  here: string,
): Promise<readonly Group[]> {
  const { changedLines } = await import('@variance-authority/sense/change');
  const names = (change: string) => [...changedLines(change).keys()];
  const read = await Promise.all(stands.map(async (stand): Promise<Group> => {
    const since = snapshot === undefined || stand.unread !== undefined ? undefined : await diffToTree(stand.commit, snapshot.tree, { cwd: here, env: snapshot.env });
    return since === undefined ? { stand, changed: [] } : { stand, diff: since, changed: names(since) };
  }));
  return [{ diff, changed: names(diff) }, ...read.filter((group) => group.diff === undefined), ...read.filter((group) => group.diff !== undefined)];
}

/** Why the reach of a group's install is not known, when it is not. */
export function uncomparedOf(hit: Hit | undefined): string | undefined {
  return hit === undefined || hit.kind === 'before' ? undefined : hit.whole;
}

/**
 * The groups with a part of their change the record cannot answer, because the
 * change, install comparison or install reach could not be established. `installs` is keyed by the stand,
 * `undefined` for the journal's own. With `indexRefusal` the graph is an
 * older commit's, which cannot say what a changed install reaches.
 */
export function unreadHits(
  groups: readonly Group[],
  installs: ReadonlyMap<Stand | undefined, InstallDiff | undefined>,
  indexRefusal: string | undefined,
): Map<Group, Hit> {
  const hits = new Map<Group, Hit>();
  for (const group of groups) {
    const unreached = unreachedInstall(installs.get(group.stand), indexRefusal);
    if (group.diff === undefined) hits.set(group, { kind: 'undiffable', ...unreached });
    else if (unreached !== undefined) hits.set(group, { kind: 'install', ...unreached });
  }
  return hits;
}

/** Why an install's reach is not known: it was not compared, so nothing is reached, or it was and the graph is an `older` commit's, whose importers still are. */
export interface Unreached {
  readonly whole: string;
  readonly older?: true;
}

/** Why the files `installed` moved are not all known: it was not compared, or it moved and `indexRefusal` leaves the graph at an older commit. */
export function unreachedInstall(installed: InstallDiff | undefined, indexRefusal: string | undefined): Unreached | undefined {
  if (installed === undefined) return undefined;
  if ('whole' in installed) return { whole: installed.whole };
  if (indexRefusal === undefined || installed.packages.length + installed.moved.length === 0) return undefined;
  return { whole: `${indexRefusal}, so the changed install's reach could not be established`, older: true };
}

/** What an install whose reach is not known selected, after why. */
export function unreachedSays({ whole, older }: Unreached): string {
  return `${whole}, so ${older ? 'only the tests the older index reaches were' : 'no test was'} selected for it`;
}

/**
 * What every group meets alike: a `before` move, with every rest any group
 * moved, which runs the suite whole, or an install that cannot be compared, the
 * journal's said, which runs a job. `undefined` when the
 * groups differ, or one is still read: each is then answered by itself.
 */
export function suiteHit(groups: readonly Group[], hits: ReadonlyMap<Group, Hit>): Exclude<Hit, { kind: 'undiffable' }> | undefined {
  if (hits.size < groups.length) return undefined;
  const journal = hits.get(groups[0]!)!;
  const befores = groups.flatMap((group) => {
    const hit = hits.get(group)!;
    return hit.kind === 'before' ? [hit] : [];
  });
  if (journal.kind === 'install' && groups.every((group) => hits.get(group)!.kind === 'install')) return journal;
  if (befores.length < groups.length) return undefined;
  const says = (journal.kind === 'before' ? journal : befores[0]!).says;
  return { kind: 'before', says, rests: [...new Set(befores.flatMap((hit) => hit.rests))].sort() };
}

/** The note a group in `hits` gives, after the verdict: why the record cannot answer for it, and what does. `runs` says a doubt runs it, as a job's does. */
export function hitNote(group: Group, hit: Hit, commit: string | undefined, runs = false): string {
  const at = (group.stand?.commit ?? commit)?.slice(0, 12);
  // An install that cannot be compared is one part of the change: it is named, and the rest is answered without it.
  if (hit.kind === 'install' && !runs) {
    const why = unreachedSays(hit);
    return group.stand === undefined ? why : `${many(group.stand.tests.length, 'test file')} last ran at ${at}, and ${why}`;
  }
  const apart = hit.kind === 'undiffable' && hit.whole !== undefined && !runs ? `; ${unreachedSays({ ...hit, whole: hit.whole })}` : '';
  if (group.stand === undefined) {
    const which = `every test file read from the journal's commit ${at}`;
    const why = hit.kind === 'before' ? hit.says : hit.kind === 'install' ? hit.whole : `git could not write the diff from ${at} to the tree`;
    return hit.kind === 'before' || runs ? `${why}, so ${which} runs` : `${why}, so imports chose which test files read from the journal's commit ${at} run${apart}`;
  }
  const count = group.stand.tests.length;
  const they = runs ? (count === 1 ? 'it runs' : 'they run') : `imports chose ${count === 1 ? 'whether it runs' : 'which of them run'}`;
  if (hit.kind === 'undiffable') return `git could not write the diff from ${at}, where ${many(count, 'test file')} last ran, to the tree, so ${they}${runs ? '' : `, by what ${group.base === undefined ? `changed since ${commit?.slice(0, 12)}` : 'this checkout changed'}`}${apart}`;
  if (hit.kind === 'install') return `${many(count, 'test file')} last ran at ${at}, and ${hit.whole}, so ${they}`;
  return `${hit.says}, so ${count === 1 ? 'the test file that last ran there runs' : `the ${count} test files that last ran there run`}`;
}

/** What one group's reading answers. */
export type GroupAnswer = { readonly narrowing: ExecutionNarrowing; readonly distances?: readonly TestDistance[] };

/**
 * The answer that runs every one of `tests`: a stand's, given without asking
 * the journal, or the journal's own with every test it holds entered. A moved
 * rest is each test's reason, as a precondition the suite runs first.
 */
export function everyTest(tests: readonly string[], hit: Hit, answer?: GroupAnswer): GroupAnswer {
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
