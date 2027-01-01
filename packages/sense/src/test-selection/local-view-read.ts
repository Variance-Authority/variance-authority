/** The record a reader of what ran opens, found without waiting; `local-view.ts` makes the view it finds. */

// compass: variance-authority.reach

import { existsSync, readFileSync, statSync } from 'node:fs';
import { commitRunsFile, localRecordOf } from './commit-runs-read.js';
import { nearestRecord, type RecordOrigin } from './nearest-record.js';
import { testCoverageFile } from './record-location.js';

/** The files of the view beside the local record at `local`. */
export function viewFiles(local: string): { readonly record: string; readonly runs: string; readonly key: string } {
  const record = `${local.slice(0, -'.bin'.length)}.view.bin`;
  return { record, runs: commitRunsFile(record), key: `${record}.key` };
}

/** What a view was made of: the commits' record and the local one, as they stood. */
export function viewStamps(coverageFile: string, local: string): readonly [string, string] {
  return [stamp(coverageFile), stamp(local)];
}

/**
 * The nearest record of a suite with this checkout's runs over uncommitted
 * edits: the local record where no commits' record is, the view where one was
 * made of the two as they stand, and otherwise the commits' record. A
 * selection reads the two records apart, and never this.
 */
export function recordRead(root: string, options: { readonly suite?: string | undefined } = {}): { readonly file: string; readonly origin: RecordOrigin } {
  const nearest = nearestRecord(root, options);
  const local = localRecordOf(testCoverageFile(root, options));
  if (!existsSync(local)) return nearest;
  if (!existsSync(nearest.file)) return { file: local, origin: 'own' };
  const view = viewFiles(local);
  if (!existsSync(view.key) || !existsSync(view.record)) return nearest;
  const made = `${JSON.stringify(viewStamps(nearest.file, local)).slice(0, -1)},`;
  return readFileSync(view.key, 'utf8').startsWith(made) ? { ...nearest, file: view.record } : nearest;
}

/**
 * The record journeys are prepared from, by this package and by the native
 * indexer alike: the commits' record, or the local one alone where there is
 * none. A case is numbered by its place in one record, so what hands a case's
 * number to a journey reads this one, and never the view.
 */
export function recordWalked(root: string, options: { readonly suite?: string | undefined } = {}): { readonly file: string } {
  return { file: walkedFrom(root, nearestRecord(root, options).file, options) };
}

/** {@link recordWalked} for a caller that has already selected the commits' record, `nearest`. */
export function walkedFrom(root: string, nearest: string, options: { readonly suite?: string | undefined } = {}): string {
  const local = localRecordOf(testCoverageFile(root, options));
  return !existsSync(nearest) && existsSync(local) ? local : nearest;
}

function stamp(file: string): string {
  const { size, mtimeMs, ino } = statSync(file);
  return `${size}:${mtimeMs}:${ino}`;
}
