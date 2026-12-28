/**
 * Move a checkout's record onto a newer milestone, keeping the cases it ran.
 *
 * When a fetch brings a newer snapshot of the mainline, the record is rebuilt
 * from that snapshot's bytes with what `keptByMove` keeps of this checkout's
 * runs laid over it. Every other case is the milestone's. Evidence and date
 * come from that one answer, except where a run recorded results only: its
 * date is the milestone's.
 *
 * Only forward along HEAD's history: a snapshot of a commit this branch does
 * not contain is someone else's base, and a pin git cannot place is kept.
 * The milestone's own files are read and never written.
 */

// compass: variance-authority.reach

import { execFileSync } from 'node:child_process';
import { readFile, rm } from 'node:fs/promises';
import { shallow } from '../commit-changes.js';
import { carriedSources } from './carried-sources.js';
import { followRowsIn, standingAt } from './case-cuts.js';
import { textsIn, textsOf, type ModuleTexts } from './case-landing.js';
import { caseSectionsOf, withCaseSections } from './case-record.js';
import { repinnedCases } from './case-layer.js';
import { commitRunsFile, readCommitRuns } from './commit-runs-read.js';
import { writeCommitRuns, type CommitRuns } from './commit-runs.js';
import { openSetExecutionIndex } from './execution-set-format.js';
import { layEyes, readableEyes } from './eyes-record.js';
import { decodeTestCoverage } from './format.js';
import { layCoverage } from './format-layer.js';
import { openTestCoverage, wholeCoverage } from './format-view.js';
import { commitsOf, keptByMove, moveRefused, offLine, type Ancestry, type MoveRefusal, type RepinDrop } from './kept-by-move.js';
import { editsBetween } from './region-edit.js';
import { withIndexLock } from './index-lock.js';
import type { TestCoverage } from './coverage.js';
import { opensFetched, type LastFetched } from './mainline-layer.js';
import { pinOf, readOwnLayer, writeOwnLayer, type OwnLayer } from './own-layer.js';
import { writeCoverageBytes } from './record-bytes.js';

/** What {@link repinOwnLayer} did, and why it left the pin when it did. */
export type Repin =
  | {
      readonly repinned: true;
      readonly from: string;
      readonly to: string;
      /** Test files the record keeps evidence of from this checkout: every case, or only those its runs in part ran. */
      readonly kept: readonly string[];
      /** Test files the record keeps only the cases of: their rows are the new record's. */
      readonly cased: readonly string[];
      readonly dropped: readonly string[];
      /** Counts by reason for rows the milestone replaced. */
      readonly droppedBecause: Readonly<Partial<Record<RepinDrop, number>>>;
    }
  | { readonly repinned: false; readonly why: RepinRefusal };

/** Why {@link repinOwnLayer} left the record on the milestone it stands on. */
export type RepinRefusal =
  | MoveRefusal
  /** Another process holds the record. */
  | 'busy'
  /** The record or the snapshot does not read in this build. */
  | 'unreadable';

/**
 * Re-base the record at `coverageFile` in the checkout at `root` onto `record`
 * when the rules above allow, under the record's lock. The ledger is written
 * last: a process killed before it leaves the old ledger beside the new
 * record, which only over-claims tests as this checkout's.
 */
export async function repinOwnLayer(coverageFile: string, record: LastFetched, root: string): Promise<Repin> {
  const to = pinOf(record);
  // One process per pair of commits, across the checks before the lock and under it.
  const asked = new Map<string, boolean | undefined>();
  const isAncestor: IsAncestor = (older, newer) => {
    const key = `${older}..${newer}`;
    if (!asked.has(key)) asked.set(key, ancestor(root, older, newer));
    return asked.get(key);
  };
  const refusal = (layer: OwnLayer | undefined): MoveRefusal | undefined => {
    const why = moveRefused(layer, to);
    if (why !== undefined) return why;
    const inHead = isAncestor(to.commit, 'HEAD');
    return offLine(inHead, inHead === true ? isAncestor(layer!.pinned!.commit, to.commit) : undefined);
  };
  const why = refusal(await readOwnLayer(coverageFile));
  if (why !== undefined) return { repinned: false, why };
  // Re-read under the lock since a landing can change the ledger.
  const locked = await withIndexLock(coverageFile, async (): Promise<Repin> => {
    const layer = await readOwnLayer(coverageFile);
    const refused = refusal(layer);
    return refused === undefined ? repin(coverageFile, record, root, layer!, isAncestor) : { repinned: false, why: refused };
  });
  return locked.held ? locked.value : { repinned: false, why: 'busy' };
}

/** Whether `older` is an ancestor of `newer`; `undefined` when Git cannot say. */
type IsAncestor = (older: string, newer: string) => boolean | undefined;

async function repin(coverageFile: string, record: LastFetched, root: string, layer: OwnLayer, isAncestor: IsAncestor): Promise<Repin> {
  let ownBytes: Buffer;
  let own: TestCoverage;
  let milestone: Buffer;
  let instrumentation: string;
  let texts: ModuleTexts;
  let milestoneTests: readonly string[];
  let published: CommitRuns | undefined;
  try {
    ownBytes = await readFile(coverageFile);
    own = decodeTestCoverage(ownBytes);
    milestone = await readFile(record.coverage);
    published = opensFetched(milestone, record.runs === undefined ? undefined : await readFile(record.runs));
    // A milestone the layer cannot open whole would be laid as nothing, and
    // the record would lose every row this checkout did not run.
    const whole = wholeCoverage(milestone);
    if (whole === undefined) return { repinned: false, why: 'unreadable' };
    // Rows recorded under other probes cannot be laid over the milestone's:
    // it answers for every test.
    instrumentation = whole.view.instrumentation;
    texts = textsIn(whole.view);
    milestoneTests = Array.from(whole.view.testPath.all(), (path) => whole.view.string(path));
  } catch {
    return { repinned: false, why: 'unreadable' };
  }
  const runsBefore = await readCommitRuns(coverageFile);
  const held = { layer, commit: own.commit, runs: runsBefore };
  const { whole, partly, ran, cased, dropped, commit, runs } = keptByMove({
    ...held, tests: [...new Set(own.tests.map((test) => test.file))],
    sameProbes: instrumentation === own.instrumentation,
    to: { commit: record.commit, tests: milestoneTests, runs: published },
    git: new Map([...commitsOf(held)].map((at) => [at, ancestry(isAncestor, at, record.commit, layer.pinned!.commit)])),
    shallow: shallow(root),
  });
  const kept = new Set(ran.flatMap((state) => state.files));
  const casedKept = new Set(cased.flatMap((state) => state.files));
  // Under the milestone's probes, so a subset of nothing lays the milestone as it is.
  const subset = { ...ownSubset(own, kept), instrumentation, commit };
  const ownCases = caseSectionsOf(ownBytes);
  const bytes = layCoverage(milestone, subset, await carriedSources(root, milestone, subset), undefined, undefined, { cases: ownCases.index });

  const milestoneCases = caseSectionsOf(milestone);
  const view = openTestCoverage(bytes);
  // The milestone's rows of a module this checkout did not record may have been
  // re-cut to the text on disk; the cases held for it are laid onto the same cut.
  // The milestone's cases were cut at its texts and this checkout's at its own;
  // the cases land through the edit between them.
  const edits = editsBetween(root, undefined, [record.commit, own.commit]);
  const ownTexts = textsOf(own);
  const { merged, kept: keptIds, laid } = repinnedCases(milestoneCases.index, ownCases.index, whole, (file) => {
    const [from, to] = [texts.get(file), ownTexts.get(file)];
    return from === undefined || to === undefined ? undefined : edits(file, from, to);
  }, partly);
  const heldAt = laid === undefined ? texts : standingAt(texts, laid, ownTexts);
  const cases = merged === undefined ? undefined : followRowsIn({ index: merged }, view, heldAt, edits).index;
  const eyes = repinnedEyes(milestoneCases.eyes, ownCases.eyes, cases, keptIds);

  // The snapshot first: its new rows beside the old runs record read the
  // milestone's tests from the old pin, which only widens, where the new runs
  // record beside the old rows would read changes since the old pin as
  // nobody's. The cases go in the same write; the last run and what it laid
  // over describe a run over the old pin and go with it.
  await writeCoverageBytes(coverageFile, withCaseSections(bytes, {
    ...(cases === undefined ? {} : { index: cases }),
    ...(eyes === undefined ? {} : { eyes }),
  }));
  if (runs === undefined) await rm(commitRunsFile(coverageFile), { force: true });
  else await writeCommitRuns(commitRunsFile(coverageFile), runs);
  await writeOwnLayer(coverageFile, { pinned: pinOf(record), ran, ...(cased.length === 0 ? {} : { cased }) });
  const droppedBecause: Partial<Record<RepinDrop, number>> = {};
  for (const why of dropped.values()) droppedBecause[why] = (droppedBecause[why] ?? 0) + 1;
  return {
    repinned: true, from: layer.pinned!.commit, to: record.commit, kept: [...kept], cased: [...casedKept].filter((file) => !kept.has(file)),
    dropped: [...dropped.keys()], droppedBecause,
  };
}

/**
 * The rows of `own` that `tests` answer for, as a run of those tests would
 * have laid them: their test rows, and every module with only their
 * crossings. A module none of them entered is left out, so the milestone's
 * row of it stands.
 */
function ownSubset(own: TestCoverage, tests: ReadonlySet<string>): TestCoverage {
  const modules = own.modules.flatMap((module) => {
    const blocks = module.blocks.map((block) => ({
      ...block,
      testFiles: block.testFiles.filter((test) => tests.has(test)),
      ...(block.loadedBy === undefined ? {} : { loadedBy: block.loadedBy.filter((test) => tests.has(test)) }),
    }));
    const entered = blocks.some((block) => block.testFiles.length > 0 || (block.loadedBy?.length ?? 0) > 0);
    return entered ? [{ ...module, blocks }] : [];
  });
  return { ...own, tests: own.tests.filter((test) => tests.has(test.file)), modules };
}

/**
 * The Eyes section once the record stands on the milestone: the journals of
 * the cases `kept` names are the record's `own`, as a run of them would have
 * laid them, and every other case's are the milestone's. A case the repinned
 * index no longer holds has none, and a section that does not read is none.
 */
function repinnedEyes(milestone: Uint8Array | undefined, own: Uint8Array | undefined, merged: Uint8Array | undefined, kept: readonly string[]): Uint8Array | undefined {
  const index = merged === undefined ? undefined : openSetExecutionIndex(merged);
  if (index === undefined) return undefined;
  const ours = new Set(kept);
  const held = readableEyes(own);
  const fresh = held === undefined ? undefined : {
    watched: held.watched.filter((id) => ours.has(id)),
    journals: held.journals.filter((row) => ours.has(row.case)),
  };
  return layEyes(milestone, fresh, () => index.tests.map((test) => test.id), kept);
}

/** What Git says of the commit `at`, asked no further than the first answer that settles it. */
function ancestry(isAncestor: IsAncestor, at: string, milestone: string, pin: string): Ancestry {
  const holdsMilestone = isAncestor(milestone, at);
  const inMilestone = holdsMilestone === false ? isAncestor(at, milestone) : undefined;
  return { holdsMilestone, inMilestone, holdsPin: inMilestone === false ? isAncestor(pin, at) : undefined };
}

/** Whether `older` is an ancestor of `newer` in `root`, or `undefined` when Git cannot say. */
function ancestor(root: string, older: string, newer: string): boolean | undefined {
  try {
    execFileSync('git', ['merge-base', '--is-ancestor', older, newer], { cwd: root, stdio: 'ignore' });
    return true;
  } catch (error) {
    return (error as { status?: number }).status === 1 ? false : undefined;
  }
}
