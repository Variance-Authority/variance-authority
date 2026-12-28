/**
 * Layer-2 journeys: each recorded case walked once over the static call graph,
 * so a question about a file can say who reaches its recorded functions, where
 * they go, and which package flows pass through it.
 *
 * The walk is the addon's and is paid before anyone asks: `variance index`
 * prepares the journeys beside the source index, one file per suite, stamped
 * with the recording, the index and the walk they were made from. Preparing
 * again with none of them changed keeps the file. A question reads only that
 * file, and one whose recording, index or walk moved since says why it cannot
 * answer, never a stale route.
 */

// compass: variance-authority.reach.relations

import { existsSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { checkoutListing, checkoutPath, existedAt, type CheckoutListing } from './checkout-path.js';
import { native, nativeRefusal } from './addon.js';
import type { NativeForksBetween, NativeJourneyEnd, NativeJourneyMap, NativeJourneyMapFile, NativePathsThrough, NativeJourneysAmong, NativeJourneysAnswer, NativeJourneysAsk, NativeJourneysCommit, NativeJourneysPrepared, NativeLinesAsked, NativeLinesThen, NativeTestComposition, NativeTestRan } from './native-journeys.js';
import type { NativeCasesReached, NativeTestFileEntered, NativeTestGroups } from './native-test-groups.js';
import type { SourceUpdate } from './published.js';
import { sourceIndexPath } from './source-index.js';
import { declaredTsconfig } from './typescript.js';
import { nearestTestCoverage } from './test-selection/nearest-record.js';
import { keepsCases } from './test-selection/case-record.js';
import { recordRead, recordWalked } from './test-selection/local-view-read.js';
import { localRecordOf } from './test-selection/commit-runs-read.js';
import { askCoverageFile } from './test-selection/coverage-file.js';
import { RecordWithoutCoverage } from './test-selection/format-validation.js';
import { defaultInclude, insideRoot } from './test-selection/instrumented-modules.js';
import { declaredSuites } from './test-selection/suites.js';

export function entry<Name extends 'prepareJourneys' | 'journeysKept' | 'journeysFor' | 'journeysAmong' | 'journeysBridges' | 'pathsThrough' | 'forksBetween' | 'journeyMap' | 'testComposition' | 'testGroups' | 'testFileEntered' | 'casesReached' | 'testsRan' | 'linesThen' | 'caseBody'>(name: Name) {
  const scanner = native();
  const call = scanner?.[name];
  if (scanner === undefined || call === undefined) {
    throw new Error(
      `journeys are walked by the native scanner, and ${nativeRefusal() ?? `the scanner that loaded has no \`${name}\`; build it again`}`,
    );
  }
  return call.bind(scanner) as NonNullable<typeof call>;
}

/** Where one suite's journeys are kept beside the index at `index`. */
export function journeysPath(index: string, suite?: string): string {
  return suite === undefined ? `${index}.journeys` : `${index}.${encodeURIComponent(suite)}.journeys`;
}

/** One suite's recording: the nearest snapshot, when it carries its cases. A run kept in a `cacheRoot` of its own may be in the local record too, or there alone. */
function recordings(root: string, cacheRoot?: string, found: typeof recordWalked = recordRead): readonly { readonly suite?: string; readonly recording?: string; readonly looked: string }[] {
  const suites = declaredSuites(root)?.map((suite) => suite.name) ?? [undefined];
  return suites.flatMap((suite) => {
    const looked = cacheRoot === undefined ? found(root, { suite }).file : nearestTestCoverage(root, { suite, cacheRoot });
    const kept = [looked, ...(cacheRoot === undefined ? [] : [localRecordOf(looked)])].filter(keepsCases);
    return (kept.length === 0 ? [{}] : kept.map((recording) => ({ recording }))).map((held) => ({ ...(suite === undefined ? {} : { suite }), ...held, looked }));
  });
}

/**
 * The commit a recording ran at, or why there is none. A recording that names no
 * commit is an absence; one that does not read throws, since it is a fault.
 */
function commitOf(coverage: string): NativeJourneysCommit {
  const commit = askCoverageFile(coverage, (read) => read.commit);
  return commit === undefined ? { unread: 'the recording names no commit' } : { commit };
}

/** Why a recording that is there does not read. */
function unreadable(root: string, coverage: string, error: unknown): string {
  return `the recording at ${spelled(root, coverage)} does not read (${(error instanceof Error ? error.message : String(error)).split('\n')[0]})`;
}

/**
 * What the checkout's owners say about `file`, for the answer given when the
 * recording keeps no row for it. The runner's default filter says whether a row
 * could be kept for it — a type declaration passes the filter's extension test
 * and has no function to run — `listing` is what git lists at the path in the
 * checkout, and git says whether it existed at the commit the recording names,
 * so a typo is not reported as a file, nor a file added since as one no test
 * loaded.
 */
function knownOf(root: string, file: string, recording: string, listing: CheckoutListing): NativeJourneyMapFile {
  const module = defaultInclude(resolve(root, file));
  const now = 'unread' in listing ? {} : { listed: listing.file, directory: listing.directory, ignored: listing.ignored };
  // FIXME: the case index folds runs made at several commits, and the snapshot
  // names only the latest run's, so a row laid by an older run is judged against
  // a commit it was not made at. The commit each test file last ran at is in
  // commit-runs' `standing`; carry that instead.
  let at: NativeJourneysCommit;
  try {
    at = commitOf(recording);
  } catch (error) {
    return { module, ...now, unread: unreadable(root, recording, error) };
  }
  if (at.commit == null) return { module, ...now, ...(at.unread == null ? {} : { unread: at.unread }) };
  const then = existedAt(root, at.commit, file);
  return typeof then === 'boolean'
    ? { module, ...now, commit: at.commit, existed: then }
    : { module, ...now, commit: at.commit, unread: then.unread };
}

/**
 * `path` as the checkout names it, or as it is when it lies outside the
 * checkout: a recording kept in a shared cache is at no checkout path, and a
 * chain of `..` would name it from wherever the reader happens to stand.
 */
function spelled(root: string, path: string): string {
  return insideRoot(root, path) ? relative(root, path) : path;
}

/**
 * One suite's prepared journeys, or why none were prepared. `unprepared` is an
 * absence — nothing recorded, no commit named, no index — and `failed` a walk
 * that could not be made, git's refusal among them, which its caller reports as
 * a fault rather than as nothing to walk.
 */
export type PreparedJourneys =
  | { readonly suite?: string; readonly out: string; readonly prepared: NativeJourneysPrepared }
  | { readonly suite?: string; readonly out: string; readonly unprepared: string }
  | { readonly suite?: string; readonly out: string; readonly failed: string };

/**
 * Walk each suite's latest recording over the source index at `index` and keep
 * the journeys beside it, unless the kept ones were made from this recording,
 * this index and this walk. `scanned` is the update that
 * published the index: its listing of the checkout is carried, and git is not
 * asked again; a scan that ran without one lists nothing, and says so.
 */
export async function prepareJourneys(
  root: string,
  index: string = sourceIndexPath(root),
  scanned?: Pick<SourceUpdate, 'listing'>,
): Promise<readonly PreparedJourneys[]> {
  const listing = scanned?.listing;
  const walk = listing?.prepareJourneys?.bind(listing) ?? entry('prepareJourneys');
  // A call lands where the scan that built the index put it.
  const tsconfig = declaredTsconfig(root);
  const prepared: PreparedJourneys[] = [];
  for (const { suite, recording, looked } of recordings(root, undefined, recordWalked)) {
    const named = suite === undefined ? {} : { suite };
    const out = journeysPath(index, suite);
    if (recording === undefined) {
      // A file that is there and keeps no cases either reads, and holds none, or is a fault.
      let failed: string | undefined;
      if (existsSync(looked)) {
        try {
          commitOf(looked);
        } catch (error) {
          failed = unreadable(root, looked, error);
        }
      }
      prepared.push(failed === undefined ? { ...named, out, unprepared: `nothing is recorded at ${spelled(root, looked)}` } : { ...named, out, failed });
      continue;
    }
    const kept = entry('journeysKept')(index, recording, out);
    if (kept !== null) {
      prepared.push({ ...named, out, prepared: kept });
      continue;
    }
    // A recording's lines are coordinates in the tree it ran over, and git owns
    // that tree: without its commit, or with git unable to read it, there is no
    // walk, since the working tree is a different answer.
    let at: NativeJourneysCommit;
    try {
      at = commitOf(recording);
    } catch (error) {
      prepared.push({ ...named, out, failed: unreadable(root, recording, error) });
      continue;
    }
    if (at.unread != null) {
      prepared.push({ ...named, out, unprepared: at.unread });
      continue;
    }
    let made: NativeJourneysPrepared | null;
    try {
      made = walk(root, index, recording, at, out, tsconfig);
    } catch (error) {
      prepared.push({ ...named, out, failed: error instanceof Error ? error.message : String(error) });
      continue;
    }
    prepared.push(made === null ? { ...named, out, unprepared: 'there is no source index' } : { ...named, out, prepared: made });
  }
  return prepared;
}

/** The recording a reader of `suite` opens: with no name, the only one there is. */
function recordingOf(root: string, suite: string | undefined): ReturnType<typeof recordings>[number] | undefined {
  const all = recordings(root, undefined, recordWalked);
  return suite === undefined && all.length === 1 ? all[0] : all.find((recorded) => recorded.suite === suite);
}

/** One suite's answer about the asked files, or why it has none. */
export interface JourneysAround {
  readonly suite?: string;
  readonly answer: NativeJourneysAnswer;
}

/**
 * What each recorded suite's prepared journeys say about `asks`, which are paths
 * from `root` with an optional line. A suite with no recording has no journeys
 * to speak of and is left out, so nothing recorded answers with no suite.
 */
export function journeysAround(root: string, asks: readonly NativeJourneysAsk[]): readonly JourneysAround[] {
  const index = sourceIndexPath(root);
  return recordings(root, undefined, recordWalked).flatMap(({ suite, recording }) => {
    if (recording === undefined) return [];
    return [{ ...(suite === undefined ? {} : { suite }), answer: entry('journeysFor')(root, index, recording, journeysPath(index, suite), asks.map((ask) => ({ ...ask }))) }];
  });
}

/**
 * Every call the cases numbered `cases` placed, counted among them: a question
 * that kept some of a file's tests maps what those tests reach, not what every
 * test does. A case is numbered by its position in `suite`'s recording, the
 * numbering the recording's own reader hands out. `undefined` when the suite
 * has nothing recorded.
 */
export function journeysAmong(root: string, cases: readonly number[], suite?: string): NativeJourneysAmong | undefined {
  const index = sourceIndexPath(root);
  const found = recordingOf(root, suite);
  if (found?.recording === undefined) return undefined;
  return entry('journeysAmong')(index, found.recording, journeysPath(index, found.suite), [...cases]);
}

/**
 * Every path `suite`'s cases take through the innermost function recorded at
 * `file:line`, most cases first: a path is the regions written in the function
 * that its cases entered. The path more than half of them take is passage;
 * every other one is a purpose its smallest case tells. Read off the recording
 * alone, so nothing needs preparing. `undefined` when the suite has nothing
 * recorded.
 */
export function pathsThrough(root: string, at: NativeJourneyEnd, suite?: string): NativePathsThrough | undefined {
  const found = recordingOf(root, suite);
  if (found?.recording === undefined) return undefined;
  return entry('pathsThrough')(found.recording, at.file, at.line);
}

/**
 * How the function at `a` is connected to the one at `b` in `suite`'s cases:
 * the smallest journey that reached both, and on each side the journeys that
 * nearly did, with the regions that separate them from the ones that did.
 * `undefined` when the suite has nothing recorded.
 */
export function forksBetween(root: string, a: NativeJourneyEnd, b: NativeJourneyEnd, suite?: string): NativeForksBetween | undefined {
  const found = recordingOf(root, suite);
  if (found?.recording === undefined) return undefined;
  return entry('forksBetween')(found.recording, { ...a }, { ...b });
}

/**
 * The map of the code around `file` in `suite`'s cases, kept to the tests whose
 * file or name holds any of `terms`, ignoring case, or to every test that
 * entered the file when none is given. Each function of the file is its paths
 * among the kept tests; beyond it, what most of the suite enters is counted as
 * structure, what most kept tests enter is the spine, nearest first, and the
 * rest are branches, each told by its smallest test. `file` may be spelled
 * through `..` or from the file system's root; the map names it from the
 * checkout's root. `listing` is what git lists at the path, as
 * {@link checkoutListing} answers it, for a caller that has already asked.
 * `undefined` when the suite has nothing recorded.
 */
export function journeyMap(
  root: string,
  file: string,
  terms?: readonly string[],
  suite?: string,
  listing?: CheckoutListing,
): NativeJourneyMap | undefined {
  const found = recordingOf(root, suite);
  if (found?.recording === undefined) return undefined;
  return mapOf(root, file, terms, found.recording, listing).map;
}

/** One suite's map of the code around a file, or why the suite has none, with what the checkout said about the file. */
export interface SuiteJourneyMap {
  readonly suite?: string;
  readonly map: NativeJourneyMap;
  /** What git and the default filter said about the file; absent for a path outside the checkout. */
  readonly known?: NativeJourneyMapFile;
}

/**
 * {@link journeyMap} asked of every declared suite that has a recording, so a
 * task is not confined to the suite that happens to be unnamed. A suite with no
 * recording is left out; one whose recording does not hold the file answers
 * with the reason in `notRecorded`. Git is asked about the path once, unless
 * the caller carries its `listing`, and every suite reads that answer.
 */
export function journeyMaps(
  root: string,
  file: string,
  terms?: readonly string[],
  listing?: CheckoutListing,
): readonly SuiteJourneyMap[] {
  return recordings(root).flatMap(({ suite, recording }) => {
    if (recording === undefined) return [];
    const asked = checkoutPath(root, file);
    if ('path' in asked) listing ??= checkoutListing(root, asked.path);
    return [{ ...(suite === undefined ? {} : { suite }), ...mapOf(root, file, terms, recording, listing) }];
  });
}

/** One recording's map around `file`, with what the checkout said about it. */
function mapOf(
  root: string,
  file: string,
  terms: readonly string[] | undefined,
  recording: string,
  listing?: CheckoutListing,
): { readonly map: NativeJourneyMap; readonly known?: NativeJourneyMapFile } {
  const asked = checkoutPath(root, file);
  if ('outside' in asked) return { map: refused(file, asked.outside) };
  const known = knownOf(root, asked.path, recording, listing ?? checkoutListing(root, asked.path));
  return { map: entry('journeyMap')(recording, asked.path, terms === undefined ? null : [...terms], known), known };
}

/** One suite's composition of a test, or why the suite cannot give one. */
export interface SuiteTestComposition {
  readonly suite?: string;
  readonly composition: NativeTestComposition;
}

/**
 * What the test declared in `file` is made of, asked of every declared suite
 * that has a recording: the smaller tests whose journeys sit inside its own,
 * the larger ones that hold it, and what no piece entered — its own layer, and
 * the paths of a piece's code only it takes. Structure, what more than half the
 * suite entered, is counted and taken away first. `name` chooses among several
 * tests of the file: the one named exactly that, or the one whose name holds
 * it, ignoring case. `file` may be spelled through `..` or from the file
 * system's root.
 */
export function testCompositions(root: string, file: string, name?: string): readonly SuiteTestComposition[] {
  return Array.from(ofTest<NativeTestComposition>(root, file, uncomposed, (recording, path) => entry('testComposition')(recording, path, name ?? null)),
    ({ answer, ...named }) => ({ ...named, composition: answer }),
  );
}

/** One suite's tests of a file or a folder, grouped, or why the suite cannot group them. */
export interface SuiteTestGroups {
  readonly suite?: string;
  readonly groups: NativeTestGroups;
}

/**
 * The tests declared in `path`, a test file or a folder, grouped by the code
 * they ran, asked of every declared suite that has a recording. Tests that
 * entered exactly the same regions are one group, told by where it parts from
 * what most of the file's tests entered; a folder is answered by file. Inputs
 * and assertions are not compared. The lists are cut, and their totals are not.
 */
export function testGroups(root: string, path: string): readonly SuiteTestGroups[] {
  return Array.from(ofTest<NativeTestGroups>(root, path, (notRecorded) => ungrouped(path, notRecorded), (recording, asked) => entry('testGroups')(recording, asked)),
    ({ answer, ...named }) => ({ ...named, groups: answer }),
  );
}

/**
 * What the cases of the test file `file` entered in the recording at
 * `recording`: modules, the packages under `root` they sit in, and how many
 * cases stayed in one module or crossed into a second package. Facts, never a
 * kind of test; `notRecorded` says why the recording cannot tell.
 */
export function testFileEntered(recording: string, root: string, file: string): NativeTestFileEntered {
  return entry('testFileEntered')(recording, root, file);
}

/** How many modules each case of the recording entered, by its row, and in how many of the packages at `directories`. */
export function casesReached(recording: string, directories: readonly string[]): NativeCasesReached {
  return entry('casesReached')(recording, directories);
}

/** What one suite's recording says one test ran, or why the suite cannot say. */
export interface SuiteTestRan {
  readonly suite?: string;
  readonly ran: NativeTestRan;
  /** The recording the suite's answer is read from, for a reader that asks it more of the same run. */
  readonly recording: string;
  /** The commit the recording ran at, whose lines its regions are spans of, when it names one. */
  readonly commit?: string;
}

/**
 * Which regions the test declared in `file` entered, and which it passed by,
 * in every module it entered, asked of every declared suite that has a
 * recording. `name` chooses among several tests of the file as it does for
 * {@link testCompositions}. A module the test entered nothing of is left out.
 * `cacheRoot` reads what a run kept in that cache, not the checkout's own.
 */
export function testsRan(root: string, file: string, name?: string, cacheRoot?: string): readonly SuiteTestRan[] {
  return Array.from(eachTestRan(root, file, [name], cacheRoot), ({ ran, unread, ...suite }) => {
    if (unread !== undefined) throw unread.error;
    return { ...suite, ran: ran[0]! };
  });
}

/** One suite's answers for several tests of one file: one to a name, in the order asked. */
export interface SuiteTestsRan extends Omit<SuiteTestRan, 'ran'> {
  readonly ran: readonly NativeTestRan[];
  /** Why this suite's record cannot answer about coverage. */
  readonly unread?: { readonly reason: string; readonly error: RecordWithoutCoverage };
}

/**
 * {@link testsRan} for each of `names`, every suite's recording found and read
 * once for them all: one answer to a name, in the order asked, in each suite.
 */
export function* eachTestRan(
  root: string,
  file: string,
  names: readonly (string | undefined)[],
  cacheRoot?: string,
): IterableIterator<SuiteTestsRan> {
  const unmeasured = (notRecorded: string, recording: string) => ({ ran: names.map(() => ({ notRecorded, suite: 0, modules: [] })), recording });
  for (const { answer, ...named } of ofTest<Omit<SuiteTestsRan, 'suite'>>(
    root,
    file,
    unmeasured,
    (recording, path) => {
      let at: NativeJourneysCommit;
      try {
        at = commitOf(recording);
      } catch (error) {
        if (!(error instanceof RecordWithoutCoverage)) throw error;
        const reason = unreadable(root, recording, error);
        return { ...unmeasured(reason, recording), unread: { reason, error } };
      }
      const { commit } = at;
      return { ran: entry('testsRan')(recording, path, names.map((name) => name ?? null)), recording, ...(commit == null ? {} : { commit }) };
    },
    cacheRoot,
  )) {
    yield { ...named, ...answer };
  }
}

/**
 * Where each line of each file `asked`, as the checkout under `root` has it, stood at `commit`: one answer to a file, in order.
 * A `git diff` answers a few hundred files, so ask for every file in one call.
 */
export function linesThen(root: string, commit: string, asked: readonly NativeLinesAsked[]): readonly NativeLinesThen[] {
  // bound: the files the caller names
  return entry('linesThen')(root, commit, asked);
}

/** The lines of a case's `it`, or why the file that declares it is not read. */
export type CaseBody = { readonly line: number; readonly end: number } | { readonly unread: string };

/**
 * The lines of the `it` that declares the case `name` in the test file `file`
 * under `root`, as the checkout has it: off the disk, or for a file a sparse
 * checkout leaves out of the working tree, its committed blob. Why the file is
 * not read where git holds no blob for it, as a `blob:none` clone leaves one,
 * its blob is not the file checkout writes, or the disk refuses it; `null`
 * when neither holds the file, or it declares no body for the case, as a
 * shared or data-driven suite does not.
 */
export function caseBody(root: string, file: string, name: string): CaseBody | null {
  const body = entry('caseBody')(root, file, name);
  if (body?.unread != null) return { unread: body.unread };
  if (body?.line == null || body.end == null) return null;
  return { line: body.line, end: body.end };
}

/**
 * One answer per declared suite that has a recording, about the test file
 * `file`: read from the recording, or `refuse`d when `file` is outside the
 * checkout and no recording can hold it.
 */
function* ofTest<T>(
  root: string,
  file: string,
  refuse: (notRecorded: string, recording: string) => T,
  read: (recording: string, path: string) => T,
  cacheRoot?: string,
): IterableIterator<{ readonly suite?: string; readonly answer: T }> {
  const asked = checkoutPath(root, file);
  for (const { suite, recording } of recordings(root, cacheRoot)) {
    if (recording === undefined) continue;
    const named = suite === undefined ? {} : { suite };
    yield { ...named, answer: 'outside' in asked ? refuse(asked.outside, recording) : read(recording, asked.path) };
  }
}

/** A composition with nothing in it, for a test the recording cannot hold. */
function uncomposed(notRecorded: string): NativeTestComposition {
  return { notRecorded, suite: 0, structure: 0, alike: [], pieces: [], wholes: [], explained: 0, own: [], reached: [] };
}

/** Groups with nothing in them, for a path the recording cannot hold. */
function ungrouped(path: string, notRecorded: string): NativeTestGroups {
  return { notRecorded, path, cases: 0, tests: 0, idle: 0, folder: false, grouped: 0, groups: [], declared: 0, files: [] };
}

/** A map with nothing on it, for a path the recording cannot hold. */
function refused(file: string, notRecorded: string): NativeJourneyMap {
  return { notRecorded, file, suite: 0, entered: 0, kept: 0, tests: [], functions: [], spine: [], branches: [], structure: 0 };
}
