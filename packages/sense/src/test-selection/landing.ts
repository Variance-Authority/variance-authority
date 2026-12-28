/**
 * Which of the checkout's two records a run is written to.
 *
 * The commits' record holds what ran at commits, and only that: its rows are
 * coordinates in text git holds. A run that loaded or rests on an uncommitted
 * file is written to the local record beside it, which keeps the last run of
 * each test file and nothing older. A run at a commit takes the tests it ran
 * out of the local record. Losing the local record costs runs, never a skip.
 */

// compass: variance-authority.reach

import { rm } from 'node:fs/promises';
import { native, nativeRefusal } from '../addon.js';
import { AGENT_DIFF } from './agent-diff.js';
import type { FreshCases } from './case-landing.js';
import { casesRecordedOver, withCaseSections } from './case-record.js';
import { commitRunsFile, localRecordOf } from './commit-runs-read.js';
import { viewFiles } from './local-view-read.js';
import { heldCommitRuns, laidProbes, landChecks, laidOnto, landOn, writeCommitRuns, type CommitRuns } from './commit-runs.js';
import { foreignProbes, layRecord, recordBytes } from './format-layer.js';
import { encodeTestCoverage, type RunCoverage } from './format.js';
import { openTestCoverage } from './format-view.js';
import { readByInstall } from './kept-install.js';
import { atCommitAlone, landedTree, type LandedOn, type LandedTree } from './landed-tree.js';
import { writeCoverageBytes } from './record-bytes.js';
import { recordDigest } from './record-digest.js';

/**
 * Lay `current` over the record its texts belong to: the commits' record at
 * `coverageFile`, or the local one beside it. `cases`, the run's own case index,
 * is written with the coverage. The caller holds the index lock of
 * `coverageFile`, which guards both.
 */
export async function landRun(
  coverageFile: string,
  current: RunCoverage,
  root: string,
  cases?: FreshCases,
  checks?: Uint8Array,
  landing?: Promise<LandedTree | undefined>,
): Promise<void> {
  if (current.commit === undefined || laidProbes(current) === undefined) {
    return landOn(coverageFile, current, root, cases, checks);
  }
  const landed = await (landing ?? landedTree(root));
  // With another commit checked out since the run began, the tree says nothing of what the run read.
  const tree = landed?.commit === current.commit ? landed : undefined;
  const local = localRecordOf(coverageFile);
  if (tree !== undefined && !restsOnEdits(current, tree, root)) {
    await landOn(coverageFile, current, root, cases, checks, { tree: atCommitAlone(tree) });
    return dropLocalTests(local, new Set(current.tests.map((test) => test.file)));
  }
  // The checks are the last run's wherever its rows go.
  await landChecks(coverageFile, checks);
  if (!(await readableUnder(local, current.instrumentation))) await dropLocalRecord(local);
  const drop = movedEntries(local, current, root);
  await landLocal(local, current, root, cases, { ...(tree === undefined ? {} : { tree }), drop });
  if (tree === undefined && process.env[AGENT_DIFF] !== undefined) {
    process.stderr.write('variance-authority: saved the run locally because the agent patch could not establish the recorded commit’s working state\n');
  }
}

/**
 * Whether `current` loaded or rests on something its commit does not hold: by
 * what `tree` says differs, and by the digest of each text the run recorded. A
 * deleted file counts always, since no graph says who read it, and so does an
 * install file, which every test rests on.
 */
function restsOnEdits(current: RunCoverage, tree: LandedTree, root: string): boolean {
  const { changes } = tree;
  if (changes.gone.length > 0 || changes.changed.some(readByInstall) || !ranAtCommit(current, tree)) return true;
  if (changes.changed.length === 0) return false;
  if (tree.agent) return true;
  const edited = new Set(changes.changed);
  const tests = current.tests.map((test) => test.file);
  if (current.modules.some((module) => edited.has(module.file)) || tests.some((file) => edited.has(file))
    || current.tests.some((test) => test.preconditions.some(({ name }) => edited.has(name)))) return true;
  // What no run measures, such as a data file, is asked of the source graph; one that cannot say counts.
  return ofAddon('runRestsOn')(root, tests, [...edited], false) ?? true;
}

/**
 * Whether the commit holds every module and precondition `current` recorded, at
 * the digest the run read it at. A clean tree does not say so: a file may have
 * been edited while the run went and put back, or changed by what handed it over.
 */
function ranAtCommit(current: RunCoverage, { repository, commit }: LandedTree): boolean {
  const read = [
    ...current.modules.map(({ file, sourceDigest }) => [file, sourceDigest] as const),
    ...current.tests.flatMap(({ preconditions }) => preconditions.map(({ name, digest }) => [name, digest] as const)),
  ];
  return ofAddon('ranAtCommit')(repository, commit, read.map(([file]) => file), read.map(([, digest]) => digest));
}

/** The passes of the record at `local` that `current` may not carry: their regions moved since, or `current` read another text of one than the disk holds. */
function movedEntries(local: string, current: RunCoverage, root: string): readonly string[] {
  const files = current.modules.map((module) => module.file);
  return ofAddon('movedEntries')(root, local, files, current.modules.map((module) => module.sourceDigest)) ?? [];
}

function ofAddon<Name extends 'runRestsOn' | 'movedEntries' | 'ranAtCommit'>(name: Name): NonNullable<NonNullable<ReturnType<typeof native>>[Name]> {
  const asked = native()?.[name];
  if (asked === undefined) throw new Error(`a run is landed by the native addon, which ${nativeRefusal() || 'is older than this package'}`);
  return asked;
}

/** Whether the record at `file` can be laid over by a run under `instrumentation`; one that is not there can. */
async function readableUnder(file: string, instrumentation: string): Promise<boolean> {
  const bytes = await recordBytes(file);
  if (bytes === undefined) return true;
  try {
    openTestCoverage(bytes);
  } catch {
    return false;
  }
  return foreignProbes(bytes, instrumentation) === undefined;
}

/** Remove the local record at `local`, what stands beside it, and the view a reader made of it. */
export async function dropLocalRecord(local: string): Promise<void> {
  const { record, runs, key } = viewFiles(local);
  await Promise.all([local, commitRunsFile(local), record, runs, key].map((file) => rm(file, { force: true })));
}

/** Take `tests` out of the local record at `local`, and the record with them when it holds no other. */
async function dropLocalTests(local: string, tests: ReadonlySet<string>): Promise<void> {
  const bytes = await recordBytes(local);
  if (bytes === undefined) return;
  let view;
  try {
    view = openTestCoverage(bytes);
  } catch {
    return dropLocalRecord(local);
  }
  const held = view.testPath.all();
  const drop = [...held].map((path) => view.string(path)).filter((file) => tests.has(file));
  if (drop.length === held.length) return dropLocalRecord(local);
  if (drop.length === 0) return;
  const nothing = { version: 3, instrumentation: view.instrumentation, ...(view.commit === undefined ? {} : { commit: view.commit }), tests: [], modules: [] } as const;
  const runs = await heldCommitRuns(local, undefined, recordDigest(bytes));
  const left = withCaseSections(layRecord(bytes, encodeTestCoverage(nothing), { drop }), casesRecordedOver(local));
  await rm(commitRunsFile(local), { force: true });
  await writeCoverageBytes(local, left);
  if (runs !== undefined) await writeCommitRuns(commitRunsFile(local), { ...without(runs, tests), snapshot: recordDigest(left) });
}

function without(runs: CommitRuns, tests: ReadonlySet<string>): CommitRuns {
  const kept = <Entry extends { readonly files: readonly string[] }>(entry: Entry): Entry => ({ ...entry, files: entry.files.filter((file) => !tests.has(file)) });
  const standing = runs.standing?.map(kept).filter((entry) => entry.files.length > 0);
  return { ...runs, landings: runs.landings.map(kept), ...(standing === undefined ? {} : { standing }) };
}

/**
 * Lay `current`, a run that rests on an edit, over the local record at `local`,
 * which no ledger names. Its runs file is removed before the record is replaced
 * and names the record it describes, so an interrupted write is refused.
 */
export async function landLocal(
  local: string,
  current: RunCoverage,
  root: string,
  cases?: FreshCases,
  on: LandedOn = {},
): Promise<void> {
  const laid = await laidOnto(local, current, root, cases, undefined, on);
  await rm(commitRunsFile(local), { force: true });
  await writeCoverageBytes(local, laid.bytes);
  await writeCommitRuns(commitRunsFile(local), { ...laid.runs, snapshot: recordDigest(laid.bytes) });
}
