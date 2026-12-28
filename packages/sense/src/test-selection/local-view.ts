// compass: variance-authority.reach
/**
 * The commits' record with the runs over uncommitted edits laid over it, for a
 * reader of what tests ran (`variance covering`, `variance review`).
 *
 * The two records are kept apart because a selection needs them apart. A
 * reader asks one question of both: a test whose last run read the text on disk
 * is answered from that run, and any other from the commits' record. So a line
 * that ran only in a text since written over is in neither, and is unknown.
 *
 * The view is written beside the local record and used until either record, or
 * the tests whose text is still on disk, change. Nothing selects from it.
 */

import { existsSync } from 'node:fs';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { textDigests } from '../text-digests.js';
import { caseSectionsAt, casesRecordedOver, withCaseSections } from './case-record.js';
import { landCases, recordedTexts } from './case-landing.js';
import type { CommitRuns, StandingEntry } from './commit-runs.js';
import { heldCommitRuns, writeCommitRuns } from './commit-runs.js';
import { repositoryRoot } from './repository-root.js';
import { nearestTestCoverage } from './nearest-record.js';
import { commitRunsFile, localRecordOf } from './commit-runs-read.js';
import { decodeExecutionTests } from './execution-format.js';
import { decodeTestCoverage, encodeTestCoverage } from './format.js';
import { openTestCoverage } from './format-view.js';
import { layRecord } from './format-layer.js';
import type { TestCoverage } from './coverage.js';
import { partlyIn, partOf } from './landings.js';
import { writeCoverageBytes } from './record-bytes.js';
import { testCoverageFile } from './record-location.js';
import { viewFiles, viewStamps } from './local-view-read.js';
import { declaredSuites } from './suites.js';

/**
 * The record a reader of `coverageFile` reads: a view of it with the runs in
 * the local record beside `own` over it, or `coverageFile` itself where there
 * is none to add. With no commits' record the local one stands alone.
 */
export async function readableRecord(coverageFile: string, root: string, own: string = coverageFile): Promise<string> {
  const local = localRecordOf(own);
  if (!existsSync(local)) return coverageFile;
  if (!existsSync(coverageFile)) return local;
  const ran = await localRuns(local);
  const view = viewFiles(local);
  if (ran === undefined) return bare(coverageFile, view.key);
  const gone = overGoneTexts(ran, root);
  const files = ran.tests.map(({ file }) => file).filter((file) => !gone.has(file));
  if (files.length === 0) return bare(coverageFile, view.key);
  const key = JSON.stringify([...viewStamps(coverageFile, local), files]);
  if (existsSync(view.record) && (await readFile(view.key, 'utf8').catch(() => undefined)) === key) return view.record;
  await rm(view.key, { force: true });
  await laidOver(coverageFile, local, root, without(ran, gone), view.record);
  await writeFile(view.key, key);
  return view.record;
}

/** `coverageFile` alone, with the key of an earlier view gone, so no reader takes that view. */
async function bare(coverageFile: string, key: string): Promise<string> {
  await rm(key, { force: true });
  return coverageFile;
}

/** Bring every suite's view up to date, for the readers that find it through `recordRead`. */
export async function refreshViews(from: string): Promise<void> {
  const root = repositoryRoot(from);
  for (const suite of declaredSuites(root)?.map(({ name }) => name) ?? [undefined]) {
    await readableRecord(nearestTestCoverage(root, { suite }), root, testCoverageFile(root, { suite }));
  }
}

/**
 * Whether a run over uncommitted edits, of the local record beside `own`,
 * entered `file` in a text that is not on disk. A line it ran there is in
 * neither record, so a line new to both may still have run.
 */
export async function ranOverGoneText(own: string, root: string, file: string): Promise<boolean> {
  const ran = await localRuns(localRecordOf(own));
  const module = ran?.modules.find((one) => one.file === file);
  return module !== undefined && overGoneTexts({ ...ran!, tests: [], modules: [module] }, root).size > 0;
}

/** The runs in the local record at `local`, or nothing for one that is absent or another build's. */
async function localRuns(local: string): Promise<TestCoverage | undefined> {
  if (!existsSync(local)) return undefined;
  try {
    return decodeTestCoverage(await readFile(local));
  } catch {
    return undefined;
  }
}

/** `ran` without the tests in `gone`, and without a file no other test entered. */
function without(ran: TestCoverage, gone: ReadonlySet<string>): TestCoverage {
  if (gone.size === 0) return ran;
  const left = (files: readonly string[]) => files.filter((file) => !gone.has(file));
  return {
    ...ran,
    tests: ran.tests.filter(({ file }) => !gone.has(file)),
    modules: ran.modules
      .filter(({ blocks }) => blocks.some(({ testFiles }) => left(testFiles).length > 0))
      .map((module) => ({ ...module, blocks: module.blocks.map(({ loadedBy, ...block }) => {
        const loaded = left(loadedBy ?? []);
        return { ...block, testFiles: left(block.testFiles), ...(loaded.length === 0 ? {} : { loadedBy: loaded }) };
      }) })),
  };
}

/** The tests of `ran` that entered a module, or are a file, whose text is not the one on disk. */
function overGoneTexts(ran: TestCoverage, root: string): ReadonlySet<string> {
  const read = new Map([
    ...ran.tests.flatMap(({ file, preconditions }) => preconditions.filter(({ name }) => name === file).map(({ digest }) => [file, digest] as const)),
    ...ran.modules.map(({ file, sourceDigest }) => [file, sourceDigest] as const),
  ]);
  const present = [...read.keys()].filter((file) => existsSync(resolve(root, file)));
  const digests = textDigests(present.map((file) => resolve(root, file)));
  const same = new Set(present.filter((file) => digests.get(resolve(root, file)) === read.get(file)));
  return new Set([
    ...ran.tests.flatMap(({ file }) => (read.has(file) && !same.has(file) ? [file] : [])),
    ...ran.modules.flatMap((module) => (same.has(module.file) ? [] : module.blocks.flatMap((block) => block.testFiles))),
  ]);
}

async function laidOver(coverageFile: string, local: string, root: string, coverage: TestCoverage, to: string): Promise<void> {
  const commits = await readFile(coverageFile);
  const live = encodeTestCoverage(coverage);
  const [stands, runs] = [await heldCommitRuns(coverageFile), await heldCommitRuns(local)];
  const index = caseSectionsAt(local).index;
  const over = layRecord(commits, live, index === undefined ? {} : { cases: index });
  const { sections } = await landCases(coverageFile, casesRecordedOver(coverageFile), root, { path: local, coverage }, recordedTexts(coverageFile), stands?.commit);
  await writeCoverageBytes(to, withCaseSections(over, sections));
  await writeCommitRuns(commitRunsFile(to), bothRuns(stands, runs, ranHere(coverage, commitsHold(commits), index), openTestCoverage(over).commit));
}

/** The test files the record in `commits` holds. */
function commitsHold(commits: Uint8Array): ReadonlySet<string> {
  const view = openTestCoverage(commits);
  return new Set(Array.from(view.testPath.all(), (id) => view.string(id)));
}

/** The local runs' test files: each run whole, or the cases it ran of a file whose others the commits' record answers for. */
function ranHere(coverage: TestCoverage, held: ReadonlySet<string>, index: Uint8Array | undefined): ReadonlyMap<string, 'whole' | readonly string[]> {
  const cases = index === undefined ? [] : decodeExecutionTests(index);
  return new Map(coverage.tests.map(({ file, complete }) => [
    file,
    complete || !held.has(file) ? 'whole' : cases.filter((test) => test.file === file).map(({ id }) => id),
  ]));
}

/**
 * The runs of `stands`, and those of `local` for what `ran` says they ran, as
 * the runs of a record that stands at `commit`. A file the local runs ran in
 * part stays where it stood, with their cases listed beside it, so a case is
 * said to have run over the text it did run over.
 */
function bothRuns(stands: CommitRuns | undefined, local: CommitRuns | undefined, ran: ReadonlyMap<string, 'whole' | readonly string[]>, commit: string | undefined): CommitRuns {
  const at = (runs: CommitRuns | undefined): readonly StandingEntry[] => [
    ...(runs?.standing ?? []),
    ...(runs?.commit === undefined ? [] : runs.landings.map((landing) => ({ ...landing, commit: runs.commit! }))),
  ];
  const kept = ({ partly: _partly, cases: _cases, ...entry }: StandingEntry, files: readonly string[], part: Pick<StandingEntry, 'partly' | 'cases'>): StandingEntry[] =>
    files.length === 0 && part.partly === undefined ? [] : [{ ...entry, files, ...part }];
  const whole = (file: string): boolean => ran.get(file) === 'whole';
  const here = at(local);
  // The cases an entry names are its own; a file it lists has the rest.
  const named = new Set(here.flatMap(({ cases }) => Object.values(cases ?? {}).flat()));
  return {
    ...(commit === undefined ? {} : { commit }),
    latest: local?.latest ?? stands?.latest ?? new Date(0).toISOString(),
    runs: (stands?.runs ?? 0) + (local?.runs ?? 0),
    landings: [],
    standing: [
      ...at(stands).flatMap((entry) => kept(entry, entry.files.filter((file) => !whole(file)), partlyIn(entry, (file) => !whole(file)))),
      ...here.flatMap((entry) => {
        const parts = new Map((entry.partly ?? []).filter((file) => ran.has(file)).map((file) => [file, entry.cases?.[file]] as const));
        for (const file of entry.files) {
          const cases = ran.get(file);
          if (cases !== undefined && cases !== 'whole') parts.set(file, cases.filter((id) => !named.has(id)));
        }
        return kept(entry, entry.files.filter(whole), parts.size === 0 ? {} : partOf(parts));
      }),
    ],
  };
}
