// compass: variance-authority.reach.crossings
/**
 * The endpoints of the application's own origin a case's pages asked by `fetch`
 * or XHR, and who answered each, as the case index stores them.
 *
 * The bytes of one case: a varint count of endpoints, then for each one who
 * answered, as its place in {@link ANSWERS} or 0 where that is not known, and
 * its method, a space and its path, the length and then the UTF-8.
 *
 * No bytes at all is a case whose endpoints were not kept, which an index
 * written before this column holds for every case; one zero byte is a case that
 * asked none.
 */

import { caseBytes, invalid, rowsColumn, type RowsTable } from './case-lines.js';
import type { Stored } from './format-layout.js';
import { LAYOUT } from './record-layout.js';
import type { ExecutionTest } from './reverse.js';
import { put, varints } from './varints.js';

/** One endpoint a case asked, under one who answered it. */
export interface AskedEndpoint {
  readonly method: string;
  /** The path as the page asked it, with no origin, query or hash, and every segment as it was. */
  readonly path: string;
  /**
   * Who answered: `mocked` is the test or its driver, `cached` the browser's
   * cache, `server` the application's server. Absent where nobody did, or where
   * the driver cannot tell.
   */
  readonly answer?: 'mocked' | 'cached' | 'server';
}

/** Who answered, by the place it is stored under; 0 is not known. */
const ANSWERS = [undefined, 'mocked', 'cached', 'server'] as const;

/**
 * The endpoints of one case from two sources, the earlier first: the later
 * one's alone where it kept any, as `visitsAcross` keeps paths.
 */
export function endpointsAcross(
  first: readonly AskedEndpoint[] | undefined,
  second: readonly AskedEndpoint[] | undefined,
): { readonly endpoints?: readonly AskedEndpoint[] } {
  const endpoints = second ?? first;
  return endpoints === undefined ? {} : { endpoints };
}

/** One case's bytes, none for a case whose endpoints were not kept. */
export function encodeCaseEndpoints(endpoints: readonly AskedEndpoint[] | undefined): Uint8Array {
  if (endpoints === undefined) return new Uint8Array(0);
  const out: number[] = [];
  put(out, endpoints.length);
  for (const { method, path, answer } of endpoints) {
    const name = Buffer.from(`${method} ${path}`, 'utf8');
    put(out, ANSWERS.indexOf(answer));
    put(out, name.length);
    for (const byte of name) out.push(byte);
  }
  return Uint8Array.from(out);
}

/** One case's endpoints off its bytes, or undefined for a case whose endpoints were not kept. */
export function decodeCaseEndpoints(bytes: Uint8Array): AskedEndpoint[] | undefined {
  if (bytes.length === 0) return undefined;
  const read = varints(bytes, invalid);
  const endpoints: AskedEndpoint[] = [];
  for (let count = read.take(); endpoints.length < count;) {
    const by = read.take();
    const name = Buffer.from(read.bytes(read.take())).toString('utf8');
    // A method holds no space, so the first one ends it.
    const space = name.indexOf(' ');
    if (by >= ANSWERS.length || space < 1) throw invalid();
    const answer = ANSWERS[by];
    endpoints.push({ method: name.slice(0, space), path: name.slice(space + 1), ...(answer === undefined ? {} : { answer }) });
  }
  if (!read.done) throw invalid();
  return endpoints;
}

/** Each case's endpoints as the column pair a case index stores, or no column where no case kept any. */
export function endpointsColumn(of: readonly (readonly AskedEndpoint[] | undefined)[]): Readonly<Record<string, Stored>> {
  if (of.every((held) => held === undefined)) return {};
  return rowsColumn(of.map(encodeCaseEndpoints), LAYOUT.cases.endpoints, LAYOUT.cases.endpointsOffsets);
}

/** One case's endpoints off the column pair, as {@link ExecutionTest} carries them. */
export function endpointsFrom(table: RowsTable | undefined, test: number): Pick<ExecutionTest, 'endpoints'> {
  if (table === undefined) return {};
  const endpoints = decodeCaseEndpoints(caseBytes(table, test));
  return endpoints === undefined ? {} : { endpoints };
}
