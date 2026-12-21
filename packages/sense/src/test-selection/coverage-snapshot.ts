// compass: variance-authority.reach
/** One coverage snapshot, read whole from its file and written whole to it. */

import { readFile } from 'node:fs/promises';
import { withCaseSections, type CaseSections } from './case-record.js';
import type { TestCoverage } from './coverage.js';
import { decodeTestCoverage, encodeTestCoverage } from './format.js';
import { writeCoverageBytes } from './record-bytes.js';
import { NO_BASE } from './record-base.js';

/**
 * Read one persisted coverage snapshot as the logical model above.
 *
 * The other two readers here answer a question and decode only what the answer
 * needed. This one decodes the whole snapshot, because the caller is asking
 * about the regions themselves — which blocks a module has, which of them a run
 * entered, and which test files entered them — rather than about a selection or
 * a ratio derived from them. That is the only way to ask it: the snapshot is a
 * binary artifact, and a consumer who cannot decode it cannot see the evidence
 * its own runs produced, only the two summaries this module chose to compute.
 *
 * It is the counterpart to {@link writeTestCoverage}.
 */
export async function readTestCoverage(file: string): Promise<TestCoverage> {
  return decodeTestCoverage(await readFile(file));
}

/**
 * Write one snapshot where readers will find it, whole or not at all: a reader
 * sees the previous snapshot or this one, since a truncated record would narrow
 * a selection instead of failing it.
 *
 * It does not lay the run over what was recorded: a caller that wants that lays
 * it with {@link layeredCoverage} and writes the bytes. `cases` are the case
 * sections the record carries; with none, its `cases.base` says it was laid
 * over nothing (`record-base.ts`).
 */
export async function writeTestCoverage(file: string, coverage: TestCoverage, cases: CaseSections = {}): Promise<void> {
  await writeCoverageBytes(file, withCaseSections(encodeTestCoverage(coverage), { base: Buffer.from(NO_BASE), ...cases }));
}
