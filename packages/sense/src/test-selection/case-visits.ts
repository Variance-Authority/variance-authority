// compass: variance-authority.reach.crossings
/**
 * The page paths a case visited, and the visits each region it crossed ran on.
 *
 * A visit is the page staying on one path; a path the case came back to is two
 * visits. A region ran on a **set** of visits. The sets are listed once, and
 * each region names one as its value, run by run as `case-lines.ts` lays a
 * case's lines: 0 for a region no visit holds, such as a server's, else one
 * past the set's index.
 *
 * The bytes of one case: a varint count of visits and each one's path, its
 * length and then its UTF-8; a varint count of sets and each one's visits, how
 * many and then the distance of each from the one before; the case's lines
 * bytes with those values in them.
 *
 * No bytes at all is a case whose paths were not kept, which an index written
 * before this column holds for every case. It is never a case that visited none.
 */

import type { AskedEndpoint } from './case-endpoints.js';
import { caseBytes, decodeCaseLines, encodeCaseLines, invalid, rowsColumn, type CaseLines, type RowsTable } from './case-lines.js';
import type { Stored } from './format-layout.js';
import type { ModuleId } from '../instrument/index.js';
import { valuesOverIndex, type IndexedModule } from './reached-lines.js';
import { LAYOUT } from './record-layout.js';
import { put, varints } from './varints.js';

/** One stay on one path, and what the case called while the page was on it. */
export interface ReachedVisit {
  /** The path as the browser had it: no origin, query or hash, and every segment as it was. */
  readonly path: string;
  readonly modules: readonly { readonly id: ModuleId; readonly hits: readonly number[] }[];
}

/** One case's visits, as a reader and a writer hold them. */
export interface CaseVisits {
  /** The path of each visit, in the order the page was on them. */
  readonly paths: readonly string[];
  /** Each set of visits a region of the case ran on, ascending. */
  readonly sets: readonly (readonly number[])[];
  /** Each crossed region's value: 0, or one past its set's index. */
  readonly on: CaseLines;
}

/** What the pages of one case did, each list absent where its source kept none. */
export interface PagesKept {
  readonly visits?: readonly ReachedVisit[];
  readonly endpoints?: readonly AskedEndpoint[];
}

/** {@link PagesKept} off a source that may spell an absent list `undefined`. */
type PagesHeld = { readonly [List in keyof PagesKept]: PagesKept[List] | undefined };

/**
 * The pages of one case from two sources, the earlier first: of each list, the
 * later one's alone where it kept any. Two attempts laid end to end read as one
 * page that went back.
 */
export function pagesAcross(first: PagesHeld, second: PagesHeld): PagesKept {
  const visits = second.visits ?? first.visits;
  const endpoints = second.endpoints ?? first.endpoints;
  return { ...(visits === undefined ? {} : { visits }), ...(endpoints === undefined ? {} : { endpoints }) };
}

/** Each case's visits over the index's modules, `undefined` for a case that kept none. */
export function visitsOverIndex(
  cases: readonly (readonly ReachedVisit[] | undefined)[],
  modules: readonly IndexedModule[],
): readonly (CaseVisits | undefined)[] {
  const reached = cases.map((visits) => {
    const on = new Map<ModuleId, Map<number, number[]>>();
    for (const [visit, { modules: entered }] of (visits ?? []).entries()) {
      for (const { id, hits } of entered) {
        const byOrdinal = on.get(id) ?? new Map<number, number[]>();
        on.set(id, byOrdinal);
        for (const ordinal of hits) byOrdinal.set(ordinal, [...(byOrdinal.get(ordinal) ?? []), visit]);
      }
    }
    return on;
  });
  // By its visits written out, each set's value in the order the regions name it.
  const sets = cases.map(() => new Map<string, { readonly value: number; readonly set: readonly number[] }>());
  const on = valuesOverIndex(cases, modules, (test, id, ordinal) => {
    const set = reached[test]!.get(id)?.get(ordinal);
    if (set === undefined) return 0;
    const held = sets[test]!;
    const spelled = set.join();
    if (!held.has(spelled)) held.set(spelled, { value: held.size + 1, set });
    return held.get(spelled)!.value;
  });
  return cases.map((visits, test) => visits === undefined ? undefined : {
    paths: visits.map(({ path }) => path),
    sets: [...sets[test]!.values()].map(({ set }) => set),
    on: on[test]!,
  });
}

/** One case's bytes, none for a case whose paths were not kept. */
export function encodeCaseVisits(visits: CaseVisits | undefined): Uint8Array {
  if (visits === undefined) return new Uint8Array(0);
  const out: number[] = [];
  put(out, visits.paths.length);
  for (const path of visits.paths) {
    const bytes = Buffer.from(path, 'utf8');
    put(out, bytes.length);
    for (const byte of bytes) out.push(byte);
  }
  put(out, visits.sets.length);
  for (const set of visits.sets) {
    put(out, set.length);
    for (const [at, visit] of set.entries()) put(out, at === 0 ? visit : visit - set[at - 1]!);
  }
  return Buffer.concat([Uint8Array.from(out), encodeCaseLines(visits.on)]);
}

/** One case's visits off its bytes, or undefined for a case whose paths were not kept. */
export function decodeCaseVisits(bytes: Uint8Array): CaseVisits | undefined {
  if (bytes.length === 0) return undefined;
  const read = varints(bytes, invalid);
  const paths: string[] = [];
  for (let count = read.take(); paths.length < count;) paths.push(Buffer.from(read.bytes(read.take())).toString('utf8'));
  const sets: number[][] = [];
  for (let count = read.take(); sets.length < count;) {
    const set: number[] = [];
    for (let size = read.take(); set.length < size;) set.push((set.at(-1) ?? 0) + read.take());
    if (set.length === 0 || set.at(-1)! >= paths.length) throw invalid();
    sets.push(set);
  }
  const on = decodeCaseLines(read.bytes(read.left));
  if (on === undefined || (on.table.at(-1) ?? 0) > sets.length) throw invalid();
  return { paths, sets, on };
}

/** Each case's visits as the column pair a case index stores, or no column where no case kept any. */
export function visitsColumn(visits: readonly (CaseVisits | undefined)[]): Readonly<Record<string, Stored>> {
  if (visits.every((held) => held === undefined)) return {};
  return rowsColumn(visits.map(encodeCaseVisits), LAYOUT.cases.visits, LAYOUT.cases.visitsOffsets);
}

/** One case's visits off the column pair, undefined where the index or the case kept none. */
export function visitsOf(table: RowsTable | undefined, test: number): CaseVisits | undefined {
  return table === undefined ? undefined : decodeCaseVisits(caseBytes(table, test));
}
