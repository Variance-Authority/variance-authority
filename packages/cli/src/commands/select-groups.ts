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
 * Each part of a change is answered by itself. A group whose change git cannot
 * write is answered by imports (`importedOf`). An install that cannot be compared
 * selects no test and takes none from what the rest of the change selects. One
 * whose change moves what the suite rests on runs whole. A note names each. A
 * job has no imports, so any of these doubts runs it.
 */

import { codeUnitOrder } from '@variance-authority/core/segment';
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
import { listed, many } from './prose-counts.js';
import { diffToTree } from './since.js';

/** The tests that last ran at one commit over the same texts, and what changed from those to the tree. */
export interface Group {
  /** The stand they last ran at; absent for the tests read from the journal's commit. */
  readonly stand?: Stand;
  /** The change from there to the tree, with no context lines; absent when git could not write it. */
  readonly diff?: string;
  /** The files the group's change names; without a diff, those changed since the mainline's merge base (`withFallbackChange`). */
  readonly changed: readonly string[];
  /** Without a diff, the commit `changed` was read from instead, where one was found. */
  readonly base?: string;
  /** The files the group ran over a text of that nobody kept, charged whole (`sinceTexts`). */
  readonly unknown?: readonly string[];
  /** Of a stand at the journal's own commit: the files it ran over an edit of that the tree no longer holds. */
  readonly undone?: readonly string[];
  /**
   * The files its tests ran over another text of than the journal's commit
   * holds, for a group read in that commit's lines (`recordAgainst`). The digest is given
   * where the tree is back at the commit's text, and `null` where it is not.
   */
  readonly ranOver?: ReadonlyMap<string, string | null>;
}

/** What the record cannot answer of a group's change: all of it unread, its install not compared, or what the suite rests on moved by it, which alone runs it whole. */
export type Hit =
  | ({ readonly kind: 'undiffable' } & Partial<Unreached>)
  | ({ readonly kind: 'install' } & Unreached)
  | { readonly kind: 'before'; readonly says: string; readonly rests: readonly string[] };

/**
 * The journal's group first, charged `diff`, the change from `commit`, then
 * one per stand, read from what its tests ran over to the snapshot's tree
 * (`sinceTexts`). `edited` are the stands at `commit` itself: one is a group
 * only where it ran over an edit of a file `diff` does not name, which was
 * undone. The rest are read with the journal's group.
 *
 * A file whose edit is gone, the tree holding what the commit does, is a change
 * only where `held` keeps it: a run names every edited or new file it ran
 * beside, reports and scratch included, and one nothing recorded holds moved no test.
 */
export async function groupsOf(
  stands: readonly Stand[],
  diff: string,
  snapshot: Extract<Snapshot, { tree: string }> | undefined,
  { here, commit, kept, held, edited = [] }: {
    readonly here: string;
    readonly commit: string;
    readonly edited?: readonly Stand[] | undefined;
    readonly kept: (digest: string) => string | undefined;
    readonly held: (back: readonly string[]) => Promise<ReadonlySet<string>>;
  },
): Promise<readonly Group[]> {
  const { changedLines } = await import('@variance-authority/sense/change');
  const names = (change: string) => [...changedLines(change).keys()];
  const own = { diff, changed: names(diff) };
  if (stands.length + edited.length === 0) return [own];
  const { sinceTexts } = await import('@variance-authority/sense/stands');
  const unread = new Set(stands.filter((stand) => stand.unread !== undefined).map((stand) => stand.commit));
  const since = new Map(await Promise.all([...new Set([...stands, ...edited].map((stand) => stand.commit))].map(async (at) => {
    const one = at === commit ? diff : snapshot === undefined || unread.has(at) ? undefined : await diffToTree(at, snapshot.tree, { cwd: here, env: snapshot.env });
    return [at, one === undefined ? undefined : { diff: one, named: new Set(names(one)) }] as const;
  })));
  // Read from the tree the diffs name, and by git, so an ending or a byte no hunk shows is read as it stands.
  const name = (file: string) => `${snapshot?.tree}:${file}`;
  const over = [...new Set([...stands, ...edited].flatMap((stand) => Object.keys(stand.texts ?? {})))];
  const tree = await blobs(over.map(name), here, snapshot?.env);
  // The tree holds one of these as the stand's commit does, or neither holds it.
  const isBack = (stand: Stand, file: string) => since.get(stand.commit)?.named.has(file) === false;
  const back = [...new Set([...stands, ...edited].flatMap((stand) => Object.keys(stand.texts ?? {}).filter((file) => isBack(stand, file))))];
  const keeps = back.length === 0 ? new Set<string>() : await held(back);
  const settled = (stand: Stand): Stand => {
    const texts = Object.entries(stand.texts ?? {});
    const left = texts.filter(([file]) => keeps.has(file) || !isBack(stand, file));
    return left.length === texts.length ? stand : { ...stand, texts: Object.fromEntries(left) };
  };
  const placed = [...stands, ...edited].map(settled);
  const written = placed.flatMap((stand) => {
    const one = since.get(stand.commit);
    return one === undefined ? [] : [{ stand, diff: one.diff }];
  });
  const read = sinceTexts(written, { root: here, commit, tree: (file) => tree.get(name(file)), kept });
  const undoneOf = ({ stand, moved }: (typeof read)[number]) => (stand.commit === commit ? moved.filter((file) => isBack(stand, file)) : []);
  // What ran at the journal's commit and had no edit undone. A file edited further since is named: read from the commit, it can look like no change.
  const stayed = read.filter((one) => one.stand.commit === commit && undoneOf(one).length === 0);
  const further = stayed.flatMap(({ moved }) => moved);
  return [
    further.length === 0 ? own : { ...own, ranOver: new Map(further.map((file) => [file, null])) },
    ...placed.filter((stand) => since.get(stand.commit) === undefined).map((stand): Group => ({ stand, changed: [] })),
    ...read.filter((one) => !stayed.includes(one)).map((one): Group => {
      const files = undoneOf(one);
      const texts = Object.entries(one.stand.texts ?? {});
      return {
        stand: one.stand,
        diff: one.diff,
        changed: names(one.diff),
        ...(one.unknown.length === 0 ? {} : { unknown: one.unknown }),
        ...(files.length === 0 ? {} : { undone: files, ranOver: new Map(texts.map(([file, digest]) => [file, files.includes(file) ? digest : null])) }),
      };
    }),
  ];
}

/**
 * Of `back`, the files whose edit is gone, the ones the record holds or the
 * suite rests on. With `indexRefusal` the graph is an older commit's, which
 * cannot show that nothing reaches one, so every file is held and nothing is asked.
 */
export async function heldOf(
  back: readonly string[],
  indexRefusal: string | undefined,
  ask: {
    /** The files the record and the graph hold nothing of. */
    readonly unread: () => Promise<readonly string[] | undefined>;
    /** The files the suite rests on before any test imports. */
    readonly rests: () => Promise<readonly string[] | undefined>;
  },
): Promise<ReadonlySet<string>> {
  if (indexRefusal !== undefined) return new Set(back);
  const unread = new Set(await ask.unread());
  return new Set([...back.filter((file) => !unread.has(file)), ...(await ask.rests()) ?? []]);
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

/** The note for the texts `group` ran over that are not known: nobody kept one, or folded shards did not name one. */
export function unknownNote({ stand, unknown: all, undone = [] }: Group): readonly string[] {
  const unknown = all?.filter((file) => !undone.includes(file)) ?? [];
  if (stand === undefined || unknown.length === 0) return [];
  return [
    `${many(stand.tests.length, 'test file')} last ran at ${stand.commit.slice(0, 12)} over ${many(unknown.length, 'uncommitted text')} not known here, ` +
      `so ${unknown.length === 1 ? 'the file is' : 'the files are'} read as changed whole: ${listed(unknown)}`,
  ];
}

/** The one note for the edits tests ran over at the journal's own commit that the tree no longer holds. */
export function undoneNote(groups: readonly Group[]): readonly string[] {
  const back = groups.filter((group) => group.undone !== undefined);
  if (back.length === 0) return [];
  const files = [...new Set(back.flatMap((group) => group.undone!))].sort(codeUnitOrder);
  const tests = back.reduce((sum, group) => sum + group.stand!.tests.length, 0);
  const one = files.length === 1;
  const unkept = files.filter((file) => back.some((group) => group.undone!.includes(file) && group.unknown?.includes(file)));
  return [
    `${many(tests, 'test file')} last ran while the tree held ${one ? 'a text' : 'texts'} it no longer holds, ` +
      `so ${tests === 1 ? 'it is' : 'they are'} charged what changed from ${one ? 'that text' : 'those texts'}: ${listed(files)}` +
      (unkept.length === 0 ? '' : `; no text is kept of ${listed(unkept)}, so ${unkept.length === 1 ? 'it is' : 'they are'} read as changed whole`),
  ];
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
