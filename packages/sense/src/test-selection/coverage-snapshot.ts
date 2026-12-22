// compass: variance-authority.reach
/** One coverage snapshot, read whole from its file and written whole to it. */

import { readFile } from 'node:fs/promises';
import { withCaseSections, type CaseSections } from './case-record.js';
import type { TestCoverage } from './coverage.js';
import { decodeTestCoverage, encodeTestCoverage } from './format.js';
import { writeCoverageBytes } from './record-bytes.js';
import { NO_BASE } from './record-base.js';

/**
 * Read one persisted coverage snapshot, every region of it.
 *
 * It decodes the whole file because its caller asks about the regions
 * themselves: which blocks a module has, which a run entered, and which test
 * files entered them. A selection or a ratio is read without decoding the rest.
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
