/** How a checkout with no record of its own inherits one before its first run lands. */

// compass: variance-authority.reach

import { readFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { repositoryLayers } from './cache-layers.js';
import { caseSectionsOf, sharedRecord } from './case-record.js';
import { commitRunsFile, readCommitRuns } from './commit-runs-read.js';
import { commitRunsText } from './commit-runs-text.js';
import type { CommitRuns } from './commit-runs.js';
import { decodeExecutionTests } from './execution-format.js';
import { openSetExecutionIndex } from './execution-set-format.js';
import { RecordWithoutCoverage } from './format-validation.js';
import { openTestCoverage, type TestCoverageView } from './format-view.js';
import type { IndexLock } from './index-lock.js';
import { copyNamedTexts } from './kept-texts-named.js';
import { lastFetchedMainline, layFetchedMainline, mainlineHanded, type LastFetched } from './mainline-layer.js';
import { present } from './nearest-record.js';
import { writeOwnLayer } from './own-layer.js';
import { writeCoverageBytes, writeCoverageOnce } from './record-bytes.js';
import { cachedRecord, cachedSuite } from './record-location.js';
import { declaredSuite } from './suites.js';

/**
 * A base the first run here was not laid on: it was written under other probes
 * than the run's, so the run cannot be laid over it (`layRecord`).
 */
export interface PassedOver {
  /** The record passed over. */
  readonly file: string;
  /** The probes it was written under. */
  readonly instrumentation: string;
  /** The probes the run records under. */
  readonly run: string;
}

/**
 * Which record a checkout's first run was laid on, when {@link seedTestCoverage}
 * laid one, and the bases it passed over on the way; `nothing` when it passed
 * over every base there was.
 */
export type Seeded =
  | { readonly from: 'mainline'; readonly record: LastFetched }
  | {
      readonly from: 'primary';
      /** The primary checkout's record that was copied. */
      readonly file: string;
      /** The suite, when the root config gives it to the share and so a mainline record was looked for first. */
      readonly shared?: string;
      /** The mainline record passed over before it, when one was. */
      readonly passed?: readonly [PassedOver];
    }
  | { readonly from: 'nothing'; readonly passed: readonly [PassedOver, ...PassedOver[]] };

/**
 * Give a checkout with no record of its own the base its first run is laid on:
 * the mainline's record as last fetched, for a suite given to the share, else
 * the primary checkout's, in a worktree. A suite is seeded from itself only.
 *
 * A base under other probes than `instrumentation` is passed over and named in
 * the answer; one this build cannot read is passed over in silence. A run that
 * lays no coverage passes `undefined` and lays over any probes. Returns what it
 * laid, or `undefined`, as for a caller that named its own file.
 */
export async function seedTestCoverage(
  lock: IndexLock,
  root: string,
  instrumentation: string | undefined,
  cacheRoot?: string,
  selected?: string | null,
): Promise<Seeded | undefined> {
  const { file } = lock;
  const layers = repositoryLayers(root, cacheRoot);
  const inside = cachedRecord(file, root, cacheRoot);
  if (inside === undefined) return undefined;
  const suite = cachedSuite(inside);
  const shared = suite === undefined ? undefined : declaredSuite(root, suite)?.carry === 'share' ? suite : undefined;
  // A checkout with a record of its own has its base, and no other is asked.
  // The lock makes this and the copy one step: a run landing between them would
  // be copied over.
  if (present(file)) return undefined;
  let mainline: PassedOver | undefined;
  if (shared !== undefined) {
    const record = lastFetchedMainline(root, shared, cacheRoot, selected);
    if (record !== undefined) {
      mainline = passedOver(record.coverage, await readFile(record.coverage).catch(() => undefined), instrumentation);
      if (mainline === undefined && (await layFetchedMainline(record, lock))) return { from: 'mainline', record };
    }
  }
  const passed = mainline === undefined ? undefined : ([mainline] as const);
  const nothing = (): Seeded | undefined => (passed === undefined ? undefined : { from: 'nothing', passed });
  if (layers.top === layers.base || mainlineHanded(root, shared, cacheRoot)) return nothing();
  let snapshot: TestCoverageView | undefined;
  let primary: PassedOver | undefined;
  // The cases are seeded with the record, or a first partial run would stand for
  // the whole suite. A base that measured nothing seeds its cases alone, with no
  // runs record: no test stands at a commit nothing measured.
  const primaryRecord = resolve(layers.base, inside);
  // Copied before the record and again after it: a run landing there in between drops the texts of the
  // record it replaces, and keeps its own before it writes one. A base that does not read is `seedFrom`'s to answer.
  await copyNamedTexts(layers.base, layers.top, primaryRecord).catch(() => undefined);
  const seeded = await seedFrom(layers.base, inside, file, (bytes) => {
    try {
      snapshot = openTestCoverage(bytes);
    } catch (error) {
      if (!(error instanceof RecordWithoutCoverage)) throw error;
    }
    primary = passedOver(primaryRecord, bytes, instrumentation);
    if (primary !== undefined) return undefined;
    const { index } = caseSectionsOf(bytes);
    if (index !== undefined && openSetExecutionIndex(index) === undefined) decodeExecutionTests(index);
    return sharedRecord(bytes);
  });
  if (primary !== undefined) return { from: 'nothing', passed: [...(passed ?? []), primary] };
  if (!seeded) return nothing();
  if (snapshot !== undefined) await seedCommitRuns(file, primaryRecord, snapshot);
  await copyNamedTexts(layers.base, layers.top, file);
  // The primary checkout's record is no milestone: nothing is pinned, and no
  // fetch moves it. Its tests are not this checkout's.
  await writeOwnLayer(file, { ran: [] });
  return {
    from: 'primary',
    file: primaryRecord,
    ...(shared === undefined ? {} : { shared }),
    ...(passed === undefined ? {} : { passed }),
  };
}

/**
 * The record at `file`, as `bytes`, when a run under `instrumentation` cannot
 * be laid over it for its probes: the check `layRecord` makes first.
 * Nothing for a record that measured nothing, which a run lands over as it is,
 * for one this build cannot read or that is gone, which the caller refuses on
 * its own terms, and for a run that lays no coverage.
 */
function passedOver(file: string, bytes: Uint8Array | undefined, instrumentation: string | undefined): PassedOver | undefined {
  if (bytes === undefined || instrumentation === undefined) return undefined;
  let written: string;
  try {
    written = openTestCoverage(bytes).instrumentation;
  } catch {
    return undefined;
  }
  return written === instrumentation ? undefined : { file, instrumentation: written, run: instrumentation };
}

/**
 * Say which base a run was laid on, where the run prints: once, when a
 * checkout's first run lands, with each base passed over for its probes. Silent
 * when nothing was laid or passed over, and for the primary checkout's record
 * under a suite the share does not carry, where it is the only base there is.
 */
export function noteSeeded(seeded: Seeded | undefined): void {
  if (seeded === undefined) return;
  if (seeded.from !== 'mainline') {
    for (const passed of seeded.passed ?? []) {
      console.warn(
        `variance-authority did not lay this checkout's first record on ${passed.file}: it was written under the probes ` +
          `\`${passed.instrumentation}\` and this run records under \`${passed.run}\`, so the run cannot be laid over it. ` +
          (seeded.from === 'nothing' ? 'The run records its own from nothing.' : 'The next base was asked.'),
      );
    }
  }
  if (seeded.from === 'nothing') return;
  if (seeded.from === 'mainline') {
    const { record } = seeded;
    console.warn(
      `variance-authority laid this checkout's first record of "${record.suite}" from mainline ${record.mainline}, ` +
        `published at ${record.commit} and fetched ${record.fetched}${record.runs === undefined ? ', with no runs record' : ''}; kept at ${record.coverage}.`,
    );
    return;
  }
  if (seeded.shared === undefined) return;
  console.warn(
    `variance-authority laid this worktree's first record of "${seeded.shared}" from the primary checkout's, at ${seeded.file}: ` +
      `no mainline record of it has been fetched on this machine, or the one fetched does not read. ` +
      `\`variance share --suite ${seeded.shared}\` fetches it.`,
  );
}

/**
 * Seed the base's runs record beside its snapshot: where each test last ran.
 * Without it, a test the worktree's first partial run left out is read from the
 * worktree's first commit, which skips it after a change it never ran against.
 *
 * Copied with `runs` as 0, so the worktree's first run is not counted as
 * another of the base's. Nothing is seeded from a runs record that names another
 * commit than the snapshot, since placing its tests would be a guess. It is
 * linked, not renamed, into place: a runs record already there is kept.
 */
async function seedCommitRuns(file: string, base: string, snapshot: TestCoverageView): Promise<void> {
  const commit = snapshot.commit;
  if (commit === undefined) return;
  let held: CommitRuns | undefined;
  try {
    held = await readCommitRuns(base);
  } catch {
    // A record this build cannot parse says nothing about this snapshot.
    return;
  }
  if (held?.commit !== commit) return;
  await writeCoverageOnce(commitRunsFile(file), Buffer.from(commitRunsText({ ...held, runs: 0 })));
}

/**
 * Copy `name` from under `base` to `target` unless `target` is already there,
 * as `opens` returns the bytes. A base `opens` returns nothing for is not
 * copied. No base and an unreadable one are the same answer: nothing to
 * inherit. Says whether it copied.
 */
async function seedFrom(
  base: string,
  name: string,
  target: string,
  opens: (bytes: Uint8Array) => Uint8Array | undefined,
): Promise<boolean> {
  try {
    await stat(target);
    return false;
  } catch (error) {
    if (!missing(error)) throw error;
  }
  try {
    const bytes = await readFile(resolve(base, name));
    // Opening parses the section index and nothing else, which is the whole of
    // what "this build can read it" means and costs a fraction of a decode.
    const opened = opens(bytes);
    if (opened === undefined) return false;
    await writeCoverageBytes(target, opened);
    return true;
  } catch {
    // No base, or one this build has no claim on. Either way there is nothing
    // to inherit and the run records its own.
    return false;
  }
}

function missing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException | undefined)?.code === 'ENOENT';
}
