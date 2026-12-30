/**
 * The runs recorded at one commit, and the commit the snapshot stood at before
 * the first of them.
 *
 * A snapshot names one commit: the one its latest run was recorded at. So once
 * a run lands, the commit the recording stood at before it is gone, and that is
 * the commit a change has to be read from. A pipeline restores the recording
 * `main` made, runs the suite on a pull request, and then asks what the pull
 * request changed and what the suite did about it; without this file the
 * answer would be measured from the pull request's own head, which is nothing.
 *
 * It is kept per commit, not per run, because one commit is rarely one run. A
 * pipeline runs a suite in several invocations, retries a job, or restores a
 * cache a failed attempt at the same commit already saved. The second run at a
 * commit is laid over the first, and a record of only the last run would name
 * the pull request's head as the base and one invocation's files as the run.
 * So a run at the commit the record already names keeps its base and adds its
 * files, and only a run at another commit starts the record again.
 *
 * `over` answers where the change these runs ran for starts, and that is one
 * commit. Where each test stands is a different question with one answer per
 * test. A partial run at one commit and another at the next leave a test the
 * first ran on the first commit's text, and a test neither ran on the text
 * before both. So the record also carries `standing`: for every test the runs
 * at its commit did not observe, the commit whose text that test last ran on.
 * It is carried forward from the record it replaces, never worked out again,
 * because once a run lands, the snapshot no longer says.
 *
 * Where the record it replaces cannot place a test either, the test is listed
 * at that record's `over` and marked assumed, and the mark travels with it. So
 * the assumption is made once, at the start of the runs that could not say,
 * and a later run's `over` never moves it. A record that places nothing — none
 * beside the snapshot, or one naming another commit — and a test with no place
 * and no start leave `standing` absent rather than guessed, until a run
 * observes every test and there is nothing left to say.
 *
 * Written beside the snapshot, and by every writer of the snapshot rather than
 * by one seam: which runner recorded a run is not a question its reader should
 * have to ask. A landing of shard snapshots is one of those writers. Its fold is
 * one run of the suite at the shards' commit, and the shards name the test files
 * they ran, so it is recorded by the same rules as a run.
 */

// compass: variance-authority.reach

import { existsSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { followRowsIn, standingAt } from './case-cuts.js';
import { editsBetween } from './region-edit.js';
import { dropsCasesWithoutAny, layCases, recordedTexts, textsOf, unansweredOver, type FreshCases } from './case-landing.js';
import { casesRan } from './case-last-run.js';
import { inputsOf } from './case-readings.js';
import { casesRecordedOver, recordOfCases, withCaseSections, withoutChecks } from './case-record.js';
import { commitRunsFile, readCommitRuns } from './commit-runs-read.js';
import { commitRunsText, storyRunsOver, withoutStoryRuns } from './commit-runs-text.js';
import { askCoverageFile } from './coverage-file.js';
import { decodeExecutionTests } from './execution-format.js';
import { anotherBuilds, layeredOver, recordBytes } from './format-layer.js';
import { preconditionsAt, type RunCoverage } from './format.js';
import { RecordWithoutCoverage } from './format-validation.js';
import { openTestCoverage } from './format-view.js';
import type { CoverageTest, TestCoverage } from './coverage.js';
import { recordedInstall, type KeptInstall } from './kept-install.js';
import { ranOverTexts, type KeptTexts, type LandedOn } from './landed-tree.js';
import { landingsAfter, observedBy, whatLanded, type Landing, type RanTests } from './landings.js';
import { unlessLeftOut, type HeldTests } from './left-out.js';
import type { Machine } from './machine.js';
import { recordOwnCases, recordOwnRun } from './own-layer.js';
import { recordBase, takeReadFor } from './record-base.js';
import { recordDigest } from './record-digest.js';
import { standingAfter } from './standing-after.js';
import { writeCoverageBytes } from './record-bytes.js';

/**
 * One commit's runs, as `coverage.runs.json` holds them: what a review reads to
 * know where a change starts and which test files ran for it.
 */
export interface CommitRuns {
  /** The commit the runs were recorded at. Absent outside a checkout, where every run starts the record again. */
  readonly commit?: string;
  /**
   * Where these runs started: the commit of the snapshot the first of them was
   * laid over, and a review's start. Absent when there was no snapshot, when it
   * named no commit, or when it was recorded by other probes: a run is never
   * laid over that record, it is refused. When a landing renamed its snapshot here
   * and died before its record, the record it left names the commit that
   * landing was laid over, and a run after it carries that commit rather than
   * the one the snapshot stands at.
   *
   * Written without asking git. It is where the change these runs ran for
   * starts only when `commit` descends from it, and a review asks git that
   * where it runs: a landing may be written outside the checkout, or before
   * the other commit was fetched. It says nothing about any one test: that is
   * `standing`.
   */
  readonly over?: string;
  /**
   * When the latest run at `commit` landed, the one that wrote the snapshot,
   * also one that observed no test. A seeded record keeps the base's. When a
   * test file ran is its landing's to say.
   */
  readonly latest: string;
  /**
   * How many runs landed at this commit. 0 in a worktree's record before its
   * first run: the record was seeded beside the primary checkout's snapshot and
   * speaks for the base's runs, not for any of this checkout's; it carries the
   * base's landings as they are, each one run that landed.
   */
  readonly runs: number;
  /**
   * Each run at `commit` while a test file it finished has not been finished
   * again there, earliest first (`landings.ts`): a file's time, install and
   * texts are the one landing's that lists it, and the files the runs at
   * `commit` observed are the ones their landings list (`whatLanded`). A record
   * written before landings were kept reads as one landing of the files, span
   * and install it held (`commitRunsIn`), and the text lists those files beside
   * the landings, for a build that keeps none (`commitRunsText`).
   */
  readonly landings: readonly Landing[];
  /** Digest of the snapshot the story run IDs describe. */
  readonly storySnapshot?: string;
  /** Beside a local record, the digest of the snapshot these runs are of (`readCommitRuns`). */
  readonly snapshot?: string;
  /**
   * The commit each test no landing lists last ran at, its files in code-unit
   * order. The commits are in the order their runs landed, not oldest first; after
   * a move onto a newer milestone, the milestone's runs and then the checkout's.
   *
   * An entry is `assumed` when a record could not place its tests and listed
   * them at its own `over`. Absent when there was no start to assume either:
   * a reader that falls back, to `over` or to `commit`, says it did.
   */
  readonly standing?: readonly StandingEntry[];
  /**
   * The record was laid on nothing, and every run since left test files of the
   * suite out: it holds part of the suite, and a reader may answer for the
   * rest from another record (`mainlineBeside`). A run not known to have left
   * files out clears it, and nothing sets it again over a record.
   */
  readonly part?: true;
}

/** Tests that last ran at one commit, or were assumed to have when no record could say. */
export interface StandingEntry {
  readonly commit: string;
  readonly files: readonly string[];
  readonly assumed?: true;
  /**
   * Test files these runs ran only in part, which stand elsewhere: a reader
   * names this stand beside their place until a run finishes them.
   */
  readonly partly?: readonly string[];
  /**
   * The cases these runs laid into the case index of each file in `partly`,
   * by the id the index names them by: those are this stand's, and the file's
   * others are its place's. None when they kept no cases, so every case of the
   * file is its place's and only its rows are both. Absent when the record does
   * not say which, so which are this stand's is not known.
   */
  readonly cases?: Readonly<Record<string, readonly string[]>>;
  /** The install they ran on, as the landing they ran in said it (`kept-install.ts`); absent when not known. */
  readonly installed?: KeptInstall;
  /**
   * The texts they ran over where they differ from `commit`'s: every file git
   * said was edited, by the digest of its text (`ranOverTexts`).
   * Empty when they ran over the commit's own. Absent when that is not known:
   * a record written before texts were named, a run outside a checkout, or a
   * landing of a shard that did not name its own. A file named `null` is one
   * whose text is not known. A file it does not
   * name ran over the commit's text only while the stand says it knows.
   */
  readonly texts?: KeptTexts;
  /** `texts` is an earlier version's, which named measured files alone. Goes once no such record is read. */
  readonly measuredOnly?: true;
  /**
   * When the runs they last ran in landed, as their landing said it while it
   * was the record's own, and how many there were. Carried from record to record with the tests, never worked out
   * again. Absent when that is not known: an assumed stand, and a record
   * written before stands carried it.
   */
  readonly first?: string;
  readonly latest?: string;
  readonly runs?: number;
  /** The class of machine they ran on (`machine.ts`); absent when not known. Read for figures, never for selection. */
  readonly machine?: Machine;
  /** The cycle the cases of this place ran in, where it is known. */
  readonly storyRun?: string;
}

/**
 * What the runs record reads of a snapshot, or of a run laid over one: the
 * probes it was recorded under, the commit it names, and its test files. A
 * {@link TestCoverage} is one.
 */
export type RecordedTests = Pick<TestCoverage, 'instrumentation' | 'commit'> & {
  readonly tests: readonly (Pick<CoverageTest, 'file'> & Partial<Pick<CoverageTest, 'preconditions'>>)[];
};

/**
 * The probes `current` lays coverage under. Nothing for a run that instrumented
 * no module and has no incomplete test to say must run: it lands its cases alone
 * (`landUncovered`), over a record under any probes.
 */
export function laidProbes(current: Pick<RunCoverage, 'instrumentation' | 'modules' | 'texts' | 'tests'>): string | undefined {
  return placedNothing(current) && current.tests.every((test) => test.complete) ? undefined : current.instrumentation;
}

/** Whether no probe of `current` reported a module, one that is a file's text included. */
const placedNothing = ({ modules, texts }: Pick<RunCoverage, 'modules' | 'texts'>): boolean => modules.length === 0 && texts === undefined;

/**
 * The files and the cases the record at `coverageFile` holds, none where there
 * is no record, and the preconditions of those `asked` names; the caller holds
 * its lock.
 */
async function heldTests(coverageFile: string, asked: ReadonlyMap<string, unknown>): Promise<HeldTests> {
  if (!existsSync(coverageFile)) return { files: [], cases: [] };
  const files = (await recordedSnapshot(coverageFile, asked))?.tests ?? [];
  return { files, cases: heldCases(coverageFile) };
}

/** The cases the record at `coverageFile` holds, none where there is no record; the caller holds its lock. */
export function heldCases(coverageFile: string): HeldTests['cases'] {
  const { index } = casesRecordedOver(coverageFile, ['index']);
  return index === undefined ? [] : decodeExecutionTests(index);
}

/**
 * A run and its cases as they may land on the record at `coverageFile`, each
 * file `leftOut` names a project for held to {@link unlessLeftOut}. The caller
 * holds the record's lock and has prepared it: which record a run lands on is
 * certain only then.
 */
export async function heldToLeftOut<Cases extends FreshCases | undefined>(
  coverageFile: string,
  current: RunCoverage,
  cases: Cases,
  leftOut: ReadonlyMap<string, readonly string[]> | undefined,
): Promise<{ readonly current: RunCoverage; readonly cases: Cases }> {
  if (leftOut === undefined || leftOut.size === 0) return { current, cases };
  const tests = unlessLeftOut(current.tests, leftOut, await heldTests(coverageFile, leftOut));
  return {
    // A run that laid no module lands its cases alone and retires no row.
    current: laidProbes(current) === undefined ? current : { ...current, tests },
    cases: cases && { ...cases, run: { ...cases.run, tests } },
  };
}

/**
 * Lay `current` over the commits' record at `coverageFile`, add it to the runs at
 * its commit, and name its tests as this checkout's. `cases`, the run's own case
 * index, goes in the same write. The caller holds the index lock: the read here
 * and the write after it are one, so two processes finishing together each add
 * their files and their cases.
 */
export async function landOn(
  coverageFile: string,
  current: RunCoverage,
  root: string,
  cases?: FreshCases,
  checks?: Uint8Array,
  on: LandedOn = {},
): Promise<void> {
  if (laidProbes(current) === undefined) return landUncovered(coverageFile, root, cases, checks);
  const laid = await laidOnto(coverageFile, current, root, cases, checks, on);
  await writeCoverageBytes(coverageFile, laid.bytes);
  // FIXME: two writes. Killed between them, `commitRunsAfter` reads the commits' record as a retried landing.
  await writeCommitRuns(commitRunsFile(coverageFile), laid.runs);
  // The ledger last: it names this run's tests as this checkout's, and a
  // landing that died before it leaves them read as the milestone's, which a
  // re-run here corrects. A record with no ledger was laid before there was
  // one, and gains none here: its rows are nobody's in particular.
  await recordOwnRun(coverageFile, current.commit, laid.tests);
}

/** What landing `current` over the record at `coverageFile` writes, and the tests it lays. */
export async function laidOnto(
  coverageFile: string, current: RunCoverage, root: string,
  cases: FreshCases | undefined, checks: Uint8Array | undefined, on: LandedOn,
): Promise<{ readonly bytes: Uint8Array; readonly runs: CommitRuns; readonly tests: RunCoverage['tests'] }> {
  if (placedNothing(current)) {
    // A complete row over no module would say its file reaches nothing. An incomplete one
    // says its file must run, which is true without a module: probes fired where nothing could place them.
    const selecting = current.tests.filter((test) => !test.complete);
    if (selecting.length < current.tests.length) {
      return laidOnto(coverageFile, { ...current, tests: selecting }, root, cases, checks, on);
    }
  }
  const before = await recordedSnapshot(coverageFile);
  const listed = await heldCommitRuns(coverageFile);
  // The record's checks are its last run's, and this run's replace them whole.
  const previous = withoutChecks(casesRecordedOver(coverageFile));
  // The run's modules are named with the text each was cut from, so a module
  // re-cut over the text the index already holds lands its cases as its rows do.
  const texts = cases === undefined && previous.index === undefined ? undefined : recordedTexts(coverageFile);
  // The run's cases are laid over the record's (`case-landing.ts`), over no index
  // only once it finished the snapshot's files. A run that kept none leaves the
  // record's, or none once it finished a file. The addon lays them off this
  // thread while the coverage is layered below; they are awaited where they are due.
  const takingCases = cases !== undefined && unansweredOver(previous, before?.tests, cases.run.tests, root).length === 0;
  const laying = cases === undefined
    ? Promise.resolve(dropsCasesWithoutAny(current) ? {} : previous)
    : !takingCases
      ? Promise.resolve(previous)
      : layCases(previous, cases.fresh, root, { ...cases.run, modules: current.modules, inputs: inputsOf(current) }, cases.eyes, texts, before?.commit);
  // Handled at once: it may fail while the awaits below are pending, or be left
  // unawaited by a throw; its own failure is read where it is awaited.
  laying.catch(() => undefined);
  const over = await recordBytes(coverageFile);
  const coverage = await layeredOver(coverageFile, over, current, root, { tree: on.tree, cases: cases?.fresh, drop: on.drop });
  const laid = await laying;
  // The rows of a module this run did not record may have been re-cut to the
  // text on disk; the cases held for it are laid onto the same cut (`case-cuts.ts`).
  const standing = takingCases && texts !== undefined ? standingAt(texts, cases.fresh, textsOf(current)) : texts;
  const followed = laid.index === undefined ? laid : followRowsIn(laid, openTestCoverage(coverage), standing, editsBetween(root, [before?.commit, current.commit]));
  const bytes = withCaseSections(coverage, { ...followed, base: recordBase(over, current.commit, before?.commit, takeReadFor(coverageFile)), ...(checks === undefined ? {} : { checks }) });
  const held = storyRunsOver(listed, over);
  const storyRun = takingCases && laid.index !== undefined ? current.storyRun : undefined;
  const storySnapshot = storyRun === undefined && listed?.storySnapshot === undefined ? undefined : recordDigest(bytes);
  // Even a byte-identical write must invalidate the old link if the sidecar write never follows.
  if (storySnapshot !== undefined && listed?.storySnapshot === storySnapshot) await writeCommitRuns(commitRunsFile(coverageFile), withoutStoryRuns(listed));
  const installed = await recordedInstall(on.tree);
  const ranOver = ranOverTexts(on.tree, current, installed);
  // A run whose cases are not in the record laid none.
  const ranCases = cases === undefined || laid.index === undefined ? 'none' : casesRan(laid);
  const ran: RanTests = { instrumentation: current.instrumentation, ...(current.commit === undefined ? {} : { commit: current.commit }), tests: current.tests, laid: ranCases, ...(storyRun === undefined ? {} : { storyRun }), ...(current.machine === undefined ? {} : { machines: () => current.machine }), ...(current.part === undefined ? {} : { part: current.part }) };
  const record = commitRunsAfter(before, held, ran, installed, ranOver);
  return { bytes, tests: current.tests, runs: { ...record, ...(storySnapshot === undefined ? {} : { storySnapshot }) } };
}

/**
 * Land a run that instrumented no module. Its coverage is absent, not empty: a
 * record saying its tests reach nothing would let every later selection skip
 * them. So only the cases move. The record keeps the coverage it held, section
 * for section; a record with none to keep is the cases alone, which a reader
 * answers *unmeasured* for (`RecordWithoutCoverage`); and a run that kept no
 * cases, or ones a record of no index does not take (`unansweredOver`), writes
 * nothing but its checks ({@link landChecks}), or drops the record's where it has none.
 *
 * The runs record retains where tests stood, and the ledger names the cases
 * as this checkout's (`recordOwnCases`). Its replacement case index cannot
 * establish story locality.
 */
async function landUncovered(coverageFile: string, root: string, cases: FreshCases | undefined, checks: Uint8Array | undefined): Promise<void> {
  if (cases === undefined) return landChecks(coverageFile, checks);
  const snapshot = await recordedSnapshot(coverageFile);
  const previous = withoutChecks(casesRecordedOver(coverageFile));
  if (unansweredOver(previous, snapshot?.tests, cases.run.tests, root).length > 0) {
    return landChecks(coverageFile, checks);
  }
  const stands = snapshot?.commit;
  const over = await recordBytes(coverageFile);
  const laid = await layCases(previous, cases.fresh, root, cases.run, cases.eyes, undefined, stands);
  const held = coveredRecord(coverageFile, over);
  const based = { ...laid, base: recordBase(over, cases.run.commit, stands, takeReadFor(coverageFile)), ...(checks === undefined ? {} : { checks }) };
  const listed = await readCommitRuns(coverageFile).catch(() => undefined);
  if (listed?.storySnapshot !== undefined) await writeCommitRuns(commitRunsFile(coverageFile), withoutStoryRuns(listed));
  await writeCoverageBytes(coverageFile, held === undefined ? recordOfCases(based) : withCaseSections(held, based));
  // The ledger last, as a measured run's: its cases are this checkout's, its rows stay whoever's they were.
  await recordOwnCases(coverageFile, cases.run.commit, cases.run.tests.map((test) => test.file));
}

/**
 * Lay `checks` over the record at `coverageFile` and change nothing else in it:
 * a run that landed no case still says what it was asked and what it entered,
 * so the run before it never answers for it. A run with no checks drops the
 * record's, because it declared none missing, and a record that held nothing
 * else is no record. Where no record stands, the checks are the record; the
 * caller has laid the checkout's base first.
 */
export async function landChecks(coverageFile: string, checks: Uint8Array | undefined): Promise<void> {
  const over = await recordBytes(coverageFile);
  if (over === undefined) return checks === undefined ? undefined : writeCoverageBytes(coverageFile, recordOfCases({ checks }));
  const recorded = casesRecordedOver(coverageFile);
  if (checks === undefined && recorded.checks === undefined) return;
  const sections = { ...withoutChecks(recorded), ...(checks === undefined ? {} : { checks }) };
  const held = coveredRecord(coverageFile, over);
  if (held === undefined && Object.keys(sections).length === 0) return rm(coverageFile, { force: true });
  const bytes = held === undefined ? recordOfCases(sections) : withCaseSections(held, sections);
  const runs = held === undefined
    ? undefined
    : storyRunsOver(await readCommitRuns(coverageFile).catch(() => undefined), over);
  await writeCoverageBytes(coverageFile, bytes);
  // A change to checks alone leaves each case paired with its existing reading.
  if (runs?.storySnapshot !== undefined) await writeCommitRuns(commitRunsFile(coverageFile), { ...runs, storySnapshot: recordDigest(bytes) });
}

/**
 * `bytes`, the record at `coverageFile`, when it holds coverage; `undefined`
 * when it is missing or holds none. One this build cannot open is refused, as a covered
 * run refuses it ({@link anotherBuilds}): writing the cases alone over it would
 * drop its evidence.
 */
function coveredRecord(coverageFile: string, bytes: Buffer | undefined): Buffer | undefined {
  if (bytes === undefined) return undefined;
  try {
    openTestCoverage(bytes);
    return bytes;
  } catch (error) {
    if (error instanceof RecordWithoutCoverage) return undefined;
    throw anotherBuilds(coverageFile, error);
  }
}

/**
 * The runs record once `current` is laid over the snapshot `before`, where
 * `held` is the record beside that snapshot.
 *
 * The test files are `current`'s own, as its runner recorded them. Nothing here
 * works them out again. A snapshot under other probes is no base, so the record
 * then names none; a run refuses to lay over one ({@link landOn}), and only a
 * caller that passes it reaches here with it.
 *
 * {@link landOn} reads both inputs off the disk. A landing of shard snapshots
 * has already read the snapshot to merge over it, and passes that.
 *
 * `installed` is the install `current` ran on, which {@link landOn} keeps,
 * and `texts` the texts it ran over (`ranOverTexts`); a landing of shards
 * passes what their own landings say together (`shardsInstall`, `shardsTexts`).
 */
export function commitRunsAfter(
  before: RecordedTests | undefined,
  held: CommitRuns | undefined,
  current: RanTests,
  installed?: KeptInstall,
  texts?: KeptTexts,
): CommitRuns {
  const prior = before?.instrumentation === current.instrumentation ? before : undefined;
  const stood = prior?.commit;
  const at = new Date().toISOString();
  // The snapshot already stands at this commit and the record says what it
  // stood at before: this run is one more at the commit, not a new change.
  // Runs outside a checkout name no commit, so they all stand at one place. A
  // record of no runs was seeded from the base, and the first run over it
  // starts this checkout's change.
  const again =
    prior !== undefined && held !== undefined && stood === current.commit && held.commit === current.commit && held.runs > 0;
  // The snapshot stands at this commit and the record at another: a landing
  // renamed its snapshot and died before its record. The record still names
  // the commit that landing was laid over, and it is this run's start too, and
  // it still says where each test stood over that commit.
  const retried =
    current.commit !== undefined && stood === current.commit && held?.commit !== undefined && held.commit !== current.commit;
  const over = again ? held.over : retried ? held.commit : stood;
  const landings = landingsAfter(again ? held.landings : [], observedBy(prior, current), at, installed, texts);
  const ran = whatLanded(landings).files;
  const standing = current.commit === undefined ? undefined : standingAfter(prior, held, retried ? held.commit : stood, ran);
  // Part of the suite only while nothing but runs that left files out was ever laid.
  const part = current.part === true && (before === undefined || held?.part === true);
  return {
    ...(current.commit === undefined ? {} : { commit: current.commit }),
    ...(over === undefined ? {} : { over }),
    latest: at,
    runs: again ? held.runs + 1 : 1,
    ...(standing === undefined ? {} : { standing }),
    landings,
    ...(part ? { part: true } : {}),
  };
}

/**
 * Write `record` to `to`, whole or not at all: to {@link commitRunsFile} of the
 * snapshot, or to a file staged beside it that the caller renames over it.
 */
export async function writeCommitRuns(to: string, record: CommitRuns): Promise<void> {
  await writeCoverageBytes(to, Buffer.from(commitRunsText(record)));
}

/**
 * The record a writer lays its run over: {@link readCommitRuns}, except that a
 * record this cannot read is no record to carry forward. The writer then
 * writes a fresh one, which places no test it did not run, and `warn` is told
 * so, naming the file. Refusing would leave the same fresh record to be
 * written by hand, after deleting this one, and would fail every run until then.
 */
export async function heldCommitRuns(
  coverageFile: string,
  warn: (line: string) => void = (line) => console.warn(`variance-authority: ${line}`),
  over?: string,
): Promise<CommitRuns | undefined> {
  try {
    return await readCommitRuns(coverageFile, over);
  } catch (error) {
    warn(
      `${error instanceof Error ? error.message : String(error)}; this run writes it afresh, so it says ` +
        'where each test last ran only as an assumption until the runs at one commit together observe every test.',
    );
    return undefined;
  }
}

/**
 * The snapshot at `coverageFile` as the runs record reads it, or `undefined`
 * when there is none to read. The files `asked` names carry their preconditions.
 */
export async function recordedSnapshot(coverageFile: string, asked?: ReadonlyMap<string, unknown>): Promise<RecordedTests | undefined> {
  try {
    return await askCoverageFile(coverageFile, (coverage) => ({
      instrumentation: coverage.instrumentation,
      ...(coverage.commit === undefined ? {} : { commit: coverage.commit }),
      tests: Array.from(coverage.testPath.all(), (path, test) => {
        const file = coverage.string(path);
        return asked?.has(file) === true ? { file, preconditions: preconditionsAt(coverage, (id) => coverage.string(id), test) } : { file };
      }),
    }));
  } catch {
    return undefined;
  }
}
