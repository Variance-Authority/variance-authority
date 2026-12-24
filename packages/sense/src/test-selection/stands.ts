/**
 * Where the change a selector reads starts, for each test, which is not always
 * the commit the snapshot names.
 *
 * A snapshot names the commit of the latest run laid into it, not the commit
 * every observation in it was made at. A partial run — a runner that dropped
 * what `selectSuite` skips, one leg of it or the whole selection — is a run: the seam lands it and stamps the snapshot at `HEAD`, and every test
 * it did not run still stands on the text it last ran on. Read from the
 * snapshot's commit alone, the next selection finds nothing changed and skips
 * every one of those tests. `landRun` writes down where each test the runs at
 * this commit did not observe last ran, in `coverage.runs.json`, so it is read
 * here rather than worked out again or ignored. Both selectors read it through
 * this module, because the answer has one owner.
 *
 * A ref is a lower bound: a test that last ran after the merge base with it is
 * read from the merge base instead, so a ref never reads less than the runs
 * would. That holds after every test has run at the snapshot's commit too. A
 * ref asks what the branch changed, and the rows hold only what the snapshot
 * commit's text ran, so the branch's files are charged whole: a ref named on
 * purpose reads the whole branch rather than the runs.
 *
 * A test placed at a stand is charged with one change, from its stand to the
 * tree: a file the tree holds as the stand had it is no change for it, however
 * far the snapshot's commit moved it, and what the stand already ran is not
 * charged again. The rows are numbered in the snapshot commit's text, as the
 * merge carries each region a test recorded onto that text by its address, so
 * the change is read in those lines ({@link standChange}): each line it changed
 * is carried back through the snapshot commit's own diff to the tree, a hunk
 * both diffs wrote is charged whole, and a line that stands only at the stand
 * charges the region of the snapshot's text it falls in. The snapshot commit's
 * text is a map of lines here and never a side of the change.
 *
 * A file the stand and the snapshot's commit hold alike has the same change
 * to the tree from both, so its hunks are the snapshot commit's and are read
 * as the tree's change is. A file they differ on has lines and no hunks: no
 * text is arrived at from the one the rows were cut from, so the parser does
 * not read what the edit did, and a kept text (`kept-texts.ts`) is stale for
 * the stand's tests and charged whole. Both select more and never skip.
 */

import { codeUnitOrder } from '@variance-authority/core/segment';
import { changeOfDiff, type Change } from './change.js';
import type { CommitRuns } from './commit-runs.js';
import { installKey, sameInstall, type KeptInstall } from './kept-install.js';
import type { KeptTexts } from './kept-texts.js';
import { whatLanded } from './landings.js';
import { testPlaces, type TestPlace } from './test-places.js';
import { askCoverageFile } from './coverage-file.js';
import { nearestFirst, type TestDistance } from './distance.js';
import type { ExecutionNarrowing, SelectionReason } from './narrowing.js';
import { changeInRecord, hunksByFile } from './placed.js';
import { changedLines } from './diff-lines.js';
import { native } from '../addon.js';

/** One git invocation, answering its stdout and throwing when git fails. */
export type Git = (...args: string[]) => string;

/** The tests that last ran at one commit over the same texts, and what changed from it to the snapshot's. */
export interface Stand {
  readonly commit: string;
  /**
   * The texts `tests` ran over where they were not `commit`'s, by digest
   * (`TestPlace.texts`); absent when the runs record does not know them.
   */
  readonly texts?: KeptTexts;
  /** `texts` may leave an edited file out (`StandingEntry.measuredOnly`). */
  readonly measuredOnly?: true;
  /** In code-unit order. */
  readonly tests: readonly string[];
  /** Every file `tests` ran over another text of than the snapshot's commit holds, in code-unit order; by `commit`'s texts until `sinceTexts` reads `texts`. */
  readonly changed: readonly string[];
  /**
   * The files charged whole for `tests` rather than read by their change to the tree:
   * `changed` and `texts`, for the merge base with a ref, which reads the whole branch;
   * empty for a stand the runs recorded.
   */
  readonly whole: readonly string[];
  /** The install `tests` ran on, as the runs record keeps it (`kept-install.ts`); absent when it does not say one for all of them. */
  readonly installed?: KeptInstall;
}

/**
 * Where a change is read from, per test. `refused`, with no stands and nothing
 * else, for a ref git cannot read; otherwise `base` and `from` are present
 * whenever the snapshot or the ref named a commit.
 */
export interface StandReading {
  /** The commit the hunk diff and the recorded text are read from. */
  readonly base?: string;
  /** The stand landed earliest, the oldest along one line of history; with `widened`, the stand git could not read. */
  readonly from?: string;
  /** In the order they were landed. A test in no stand is read from `base`. */
  readonly stands: readonly Stand[];
  /** Why `from` is where it is, in words that follow the commit. */
  readonly says?: string;
  /** Present when the runs record could not say where some test last ran: what was read instead. `says` ends with it too. */
  readonly assumed?: string;
  /** A ref git cannot read. */
  readonly refused?: string;
  /** A stand git cannot read, such as one a rebase rewrote away; the caller runs every test. */
  readonly widened?: string;
  /** Tests the runs place before the snapshot's commit that are not on disk, in no stand; only {@link standsAt} asks. */
  readonly gone?: readonly string[];
  /**
   * The install every test read from `base` ran on, as the runs record keeps
   * it (`kept-install.ts`); only {@link standsAt} asks. Absent when the record
   * does not say, or when some of those tests are there on an assumption and
   * may have run on another: the install is then read at `base`.
   */
  readonly installed?: KeptInstall;
  /**
   * The tests read from `base` that ran over texts it does not hold, one stand
   * per set of texts; only {@link standsAt} asks. Each is a stand of its own
   * where the tree no longer holds a text it names, since the change from
   * `base` cannot show an edit that was undone.
   */
  readonly edited?: readonly Stand[];
  /** The tests the runs record places at `base` whose texts it does not know, in code-unit order; only {@link standsAt} asks. A test there on an assumption is `assumed`'s to say. */
  readonly unsaid?: readonly string[];
}

/**
 * The paths of one git answer asked with `-z`, as git wrote them. Without `-z`,
 * git C-quotes a path holding a quote, a backslash, a tab or a newline whatever
 * `core.quotePath` says, and a trimmed line loses a path's own leading space.
 */
const paths = (text: string): string[] => text.split('\0').filter((path) => path !== '');

/** Why `commit` cannot be diffed when this clone does not hold it, with the fetch that brings it, as `commit_text.rs` words it. */
function heldNot(git: Git, commit: string): string | undefined {
  try {
    return native()?.commitAbsent?.(git('rev-parse', '--show-toplevel').trim(), commit) ?? undefined;
  } catch {
    return undefined;
  }
}

/** Whether `ancestor` is in the history of `commit`, asked of git. */
function isAncestor(git: Git, ancestor: string, commit: string): boolean {
  try {
    git('merge-base', '--is-ancestor', ancestor, commit);
    return true;
  } catch {
    return false;
  }
}

/** Where a test last ran: a commit, and the texts it ran over that were not the commit's, when the record knows them. */
type Stood = Pick<Stand, 'commit' | 'texts' | 'measuredOnly'> & Pick<TestPlace, 'assumed'>;

/** Where each of `tests` last ran, and why where the record could not say: {@link testPlaces}, as a stand reads it. */
function standsOf(of: { readonly commit: string; readonly runs: CommitRuns | undefined; readonly tests: readonly string[] }): {
  readonly stands: Map<string, Stood>;
  readonly assumed: string | undefined;
} {
  const { places, assumed } = testPlaces(of);
  return { stands: new Map(places), assumed };
}

/** One name for each commit and the texts run over there, so tests that ran over the same are one stand; texts the record does not name are not the commit's own. */
function standName({ commit, texts, measuredOnly }: Stood): string {
  return texts === undefined ? commit : `${commit} ${measuredOnly === true ? 'measured ' : ''}${installKey(texts)}`;
}

/** Whether the record names every file the tests of `stand` ran over an edit of; without a stand, nothing says so. */
export function knowsTexts(stand: Pick<Stand, 'texts' | 'measuredOnly'> | undefined): boolean {
  return stand?.texts !== undefined && stand.measuredOnly !== true;
}

/** The tests of `stands` grouped by {@link standName}, in the order they are held. */
function groupedByStand(stands: Iterable<readonly [string, Stood]>): { readonly stand: Stood; readonly tests: string[] }[] {
  const grouped = new Map<string, { readonly stand: Stood; readonly tests: string[] }>();
  const names = new Map<Stood, string>();
  for (const [test, stand] of stands) {
    const name = names.get(stand) ?? standName(stand);
    names.set(stand, name);
    const group = grouped.get(name) ?? { stand, tests: [] };
    grouped.set(name, group);
    group.tests.push(test);
  }
  return [...grouped.values()];
}

/** The install every test of a stand ran on, when the entries `runs` observed them in at `stand` say one alike. */
function installOfStand(runs: CommitRuns, stand: string, tests: readonly string[]): KeptInstall | undefined {
  const installs = new Map<string, KeptInstall>();
  for (const entry of runs.standing ?? []) {
    if (entry.commit !== stand || entry.assumed === true || entry.installed === undefined) continue;
    for (const file of entry.files) installs.set(file, entry.installed);
  }
  const first = installs.get(tests[0]!);
  if (first === undefined) return undefined;
  const alike = (test: string): boolean => {
    const one = installs.get(test);
    return one !== undefined && sameInstall(one, first);
  };
  return tests.every(alike) ? first : undefined;
}

/** The merge base with `ref`, or why there is none to read from. */
function mergeBase(git: Git, ref: string): { readonly merged: string } | { readonly refused: string } {
  try {
    git('rev-parse', '--verify', '--quiet', `${ref}^{commit}`);
  } catch {
    return { refused: `\`${ref}\` is not a commit this checkout knows` };
  }
  try {
    return { merged: git('merge-base', ref, 'HEAD').trim() };
  } catch {
    return { refused: `\`${ref}\` shares no history with HEAD` };
  }
}

/**
 * The reading a selector makes of where each test last ran.
 *
 * `runs` is `coverage.runs.json` beside the snapshot being read, which
 * describes that snapshot whichever layer holds it. `tests` are the snapshot's
 * test files the suite still collects: a deleted or renamed test keeps its row
 * in the snapshot and never runs again, and a stand only it holds would read
 * from that commit for ever. `ref`, when given, is the lower bound above.
 */
export function readingFrom({
  commit,
  ref,
  runs,
  tests = [],
  git,
}: {
  readonly commit: string | undefined;
  readonly ref: string | undefined;
  readonly runs: CommitRuns | undefined;
  readonly tests?: readonly string[];
  readonly git: Git;
}): StandReading {
  let merged: string | undefined;
  if (ref !== undefined) {
    const found = mergeBase(git, ref);
    if ('refused' in found) return { stands: [], refused: found.refused };
    merged = found.merged;
  }
  if (commit === undefined) {
    return merged === undefined ? { stands: [] } : { base: merged, from: merged, stands: [], says: `the merge base with ${ref}` };
  }

  const { stands, assumed } = standsOf({ commit, runs, tests });
  const also = assumed === undefined ? {} : { assumed };
  let note = '';
  if (merged !== undefined && merged !== commit) {
    if (isAncestor(git, merged, commit)) {
      const lower = new Map<string, boolean>();
      for (const [test, stand] of stands) {
        const at = stand.commit;
        if (!lower.has(at)) lower.set(at, at !== merged && isAncestor(git, merged, at));
        if (lower.get(at) === true) stands.set(test, { ...stand, commit: merged });
      }
    } else note = `; the merge base with ${ref} is not before it`;
  }

  // Landing order, earliest first: `standing` is in the order its commits were
  // landed, and `over` is the snapshot the runs at this commit were laid over,
  // the last landed before them. Along one line of history that is oldest
  // first; a run landed over a newer commit (a suite run after checking out an
  // older one, or the main line's shards landed over a branch's runs) puts a
  // newer stand ahead of an older one, and ordering by ancestry would cost a
  // git call per stand. The merge base comes last: every stand descending from
  // it was lowered onto it above, so no stand still held is after it.
  const order = [
    ...new Set([
      ...(runs?.commit === commit ? [...(runs.standing ?? []).map((entry) => entry.commit), ...(runs.over === undefined ? [] : [runs.over])] : []),
      ...(merged === undefined ? [] : [merged]),
    ]),
  ];
  const landed = groupedByStand([...stands].filter(([, stand]) => stand.commit !== commit)).sort((a, b) => order.indexOf(a.stand.commit) - order.indexOf(b.stand.commit));
  const said = assumed === undefined ? '' : `; ${assumed}`;
  if (landed.length === 0) return { base: commit, from: commit, stands: [], says: `where the snapshot was recorded${note}${said}`, ...also };

  const at = commit.slice(0, 12);
  const first = landed[0]!.stand.commit;
  const reason =
    first === merged ? `the merge base with ${ref}` : `where ${landed.reduce((sum, { stand, tests: those }) => sum + (stand.commit === first ? those.length : 0), 0)} test(s) the runs at ${at} did not run last ran`;
  const read: Stand[] = [];
  const since = new Map<string, readonly string[]>();
  for (const { stand: { commit: stand, texts, measuredOnly }, tests: standing } of landed) {
    standing.sort();
    try {
      // FIXME: a submodule's change lists only its gitlink path here, so neither a
      // test under it nor one that entered a file inside it is charged with that change.
      const changed = since.get(stand) ?? [...new Set(paths(git('diff', '--name-only', '-z', '--no-renames', stand, commit)))].sort();
      since.set(stand, changed);
      const installed = runs?.commit === commit ? installOfStand(runs, stand, standing) : undefined;
      const whole = stand === merged ? [...new Set([...changed, ...Object.keys(texts ?? {})])].sort() : [];
      read.push({ commit: stand, ...(texts === undefined ? {} : { texts }), ...(measuredOnly === undefined ? {} : { measuredOnly }), tests: standing, changed, whole, ...(installed === undefined ? {} : { installed }) });
    } catch {
      const why = heldNot(git, stand);
      return {
        base: commit,
        from: stand,
        stands: [],
        says: `${reason}${said}`,
        ...also,
        widened: `git could not diff ${stand.slice(0, 12)}, where ${standing.length} test(s) last ran, against ${at}${why === undefined ? '' : `: ${why}`}`,
      };
    }
  }
  const readings = [false, true].flatMap((whole) => {
    const these = read.filter((stand) => (stand.commit === merged) === whole);
    if (these.length === 0) return [];
    const files = new Set(these.flatMap((stand) => stand.changed)).size;
    const count = these.reduce((sum, stand) => sum + stand.tests.length, 0);
    return whole
      ? [`${files} file(s) changed between the merge base with ${ref} and ${at} are read whole for the ${count} test(s) read from it`]
      : [`${count} test(s) that last ran before ${at}, where the snapshot was recorded, are charged what changed from where each ran to the tree, in the snapshot's lines`];
  });
  return { base: commit, from: first, stands: read, says: `${reason}${note}; ${readings.join('; ')}${said}`, ...also };
}

/**
 * The reading of the snapshot at `coverageFile` against `runs`, the record
 * beside it, for every test the snapshot holds that is still on disk.
 *
 * For a selector that has no suite of its own to ask which tests still count,
 * such as `variance select`. A deleted or renamed test keeps its row in the
 * snapshot, and every later run carries it forward in `standing`, because no
 * run can observe it again. Left in, it would hold a stand at the commit it
 * last ran at for ever: an extra reading, a note, and, once that commit is gone
 * from the checkout, a reading that cannot be made. So a test the runs place
 * before the snapshot's commit is kept only when `exists` finds it, and the
 * ones it does not find are named in `gone`. The disk is asked rather than
 * git's list of files, which holds no generated test under an ignored
 * directory and no test inside a submodule or a nested repository. Asking the
 * disk keeps such a test in its stand rather than dropping it; it does not
 * make git's diff list what changed inside a submodule, which it names by its
 * gitlink path alone. Only those tests are asked about; nothing walks the tree.
 *
 * `runs` is read by the caller, which says what the record was for when it
 * cannot be parsed. `undefined` when the snapshot names no commit, so there is
 * nothing to read from.
 */
export function standsAt(
  coverageFile: string,
  runs: CommitRuns | undefined,
  git: Git,
  exists: (test: string) => boolean,
): StandReading | undefined {
  const recorded = askCoverageFile(coverageFile, (coverage) => ({
    commit: coverage.commit,
    tests: Array.from(coverage.testPath.all(), (path) => coverage.string(path)),
  }));
  const commit = recorded.commit;
  if (commit === undefined) return undefined;
  const { stands } = standsOf({ commit, runs, tests: recorded.tests });
  const gone = new Set([...stands].filter(([test, stand]) => stand.commit !== commit && !exists(test)).map(([test]) => test));
  const tests = recorded.tests.filter((test) => !gone.has(test));
  const reading = readingFrom({ commit, ref: undefined, runs, tests, git });
  const landed = runs === undefined ? undefined : whatLanded(runs.landings);
  const ran = new Set(landed?.files);
  const installed =
    runs?.commit === commit && landed?.installed !== undefined && tests.every((test) => stands.get(test)?.commit !== commit || ran.has(test))
      ? { installed: landed.installed }
      : {};
  const here = tests.flatMap((test) => {
    const stand = stands.get(test)!;
    return stand.commit === commit ? [[test, stand] as const] : [];
  });
  const over = here.filter(([, { texts }]) => texts !== undefined && Object.keys(texts).length > 0);
  const edited = groupedByStand(over).map(({ stand, tests: those }): Stand => ({ ...installed, commit, texts: stand.texts!, tests: those.sort(), changed: [], whole: [] }));
  const unsaid = here.flatMap(([test, stand]) => (knowsTexts(stand) || stand.assumed === true ? [] : [test])).sort(codeUnitOrder);
  return {
    ...reading,
    ...(gone.size === 0 ? {} : { gone: [...gone].sort(codeUnitOrder) }),
    ...installed,
    ...(edited.length === 0 ? {} : { edited }),
    ...(unsaid.length === 0 ? {} : { unsaid }),
  };
}

/**
 * The change from the snapshot's commit back to `stand`, as `git diff` writes
 * it with every setting that would reword it turned off: the snapshot's text is
 * the old side, so the hunks are numbered in the lines the rows hold.
 */
export const standDiff = (git: Git, commit: string, stand: string): string =>
  git(
    '-c', 'core.quotePath=false', '-c', 'diff.noprefix=false', '-c', 'diff.mnemonicPrefix=false',
    'diff', '--no-color', '--no-ext-diff', '--no-renames', commit, stand,
  );

/**
 * The change from a stand to the tree, in the lines the rows are numbered in:
 * `stand` is the diff from the stand to the tree and `record` the diff from the
 * snapshot's commit to the same tree, both written with no context lines.
 * Every file `stand` names is charged, and only those: a file the tree holds as
 * the stand had it has no hunk there, wherever the snapshot's commit stands.
 * A file not in `differs`, the files the stand and the snapshot's commit hold
 * differently, keeps the hunks `record` wrote for it, which are in those lines.
 */
export function standChange(record: string, stand: string, differs: readonly string[]): Change {
  const lines = changeInRecord(record, { lines: changedLines(stand), hunks: hunksByFile(stand) });
  const apart = new Set(differs);
  const hunks = [...changeOfDiff(record).hunks].filter(([file]) => lines.has(file) && !apart.has(file));
  return { lines, hunks: new Map(hunks) };
}

/**
 * One question `askPerStand` puts to a selector. `tree` reads the change from
 * the snapshot's commit to the tree, on the install at `at`, with `whole`
 * charged whole and left out of the hunks; `stand` reads the change from `at`
 * to the tree, in the snapshot commit's lines ({@link standChange}), on the
 * install at `at`.
 */
export type StandQuestion =
  | { readonly read: 'tree'; readonly at: Stand | undefined; readonly whole: readonly string[] }
  | { readonly read: 'stand'; readonly at: Stand };

/** What a selector answers one {@link StandQuestion} with. */
export interface StandAnswer<Distance extends TestDistance> {
  readonly narrowing: ExecutionNarrowing;
  readonly distances?: readonly Distance[];
}

/**
 * Ask once for the tests read from the snapshot's commit, and per older stand
 * for the tests standing there, and keep each answer only for the tests it was
 * asked for. One question over every stand at once would read a test that ran
 * after an edit as though it had not.
 *
 * A stand is asked once: what the tree changed since the stand, on the install
 * its tests ran on. A stand that charges its files whole, the merge base with a
 * ref, is asked what the tree changed since the snapshot's commit, with those
 * files charged whole. Each selector
 * builds and asks the diff itself, because each brings the hunks into its own
 * coordinates. `whole`, `readings` and the rest of the narrowing are the
 * snapshot commit's answer; `unread`, `stale` and `ignored` are every answer's.
 */
export async function askPerStand<Distance extends TestDistance>(
  stands: readonly Stand[],
  ask: (question: StandQuestion) => Promise<StandAnswer<Distance>>,
): Promise<{ readonly narrowing: ExecutionNarrowing; readonly distances: readonly Distance[] }> {
  const owner = new Map(stands.flatMap((stand, at) => stand.tests.map((test) => [test, at] as const)));
  const mine = (at: number) => (test: string) => (owner.get(test) ?? -1) === at;
  const entered = new Set<string>();
  const because = new Map<string, Map<string, SelectionReason>>();
  const distances = new Map<string, Distance>();
  const unread = new Set<string>();
  const stale = new Set<string>();
  let ignored: Set<string> | undefined;
  const keep = (answer: StandAnswer<Distance>, at: number): void => {
    for (const test of answer.narrowing.entered) if (mine(at)(test)) entered.add(test);
    for (const cause of answer.narrowing.because ?? []) {
      if (!mine(at)(cause.test)) continue;
      const via = because.get(cause.test) ?? new Map<string, SelectionReason>();
      for (const reason of cause.via) via.set(JSON.stringify(reason), reason);
      because.set(cause.test, via);
    }
    for (const distance of answer.distances ?? []) {
      if (!mine(at)(distance.test)) continue;
      const held = distances.get(distance.test);
      if (held === undefined || nearestFirst(distance, held) < 0) distances.set(distance.test, distance);
    }
    for (const path of answer.narrowing.unread) unread.add(path);
    for (const name of answer.narrowing.stale) stale.add(name);
    if (answer.narrowing.ignored !== undefined) for (const path of answer.narrowing.ignored) (ignored ??= new Set()).add(path);
  };
  const here = await ask({ read: 'tree', at: undefined, whole: [] });
  keep(here, -1);
  for (const [at, stand] of stands.entries()) {
    keep(await ask(stand.whole.length === 0 ? { read: 'stand', at: stand } : { read: 'tree', at: stand, whole: stand.whole }), at);
  }
  const order = [...entered];
  return {
    narrowing: {
      ...here.narrowing,
      entered: order,
      because: order.flatMap((test) => {
        const via = because.get(test);
        return via === undefined ? [] : [{ test, via: [...via.values()] }];
      }),
      unread: [...unread].sort(),
      stale: [...stale].sort(),
      ...(ignored === undefined ? {} : { ignored: [...ignored].sort() }),
    },
    distances: [...distances.values()],
  };
}
