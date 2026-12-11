// compass: variance-authority.reach
/**
 * `variance grow` over a folder, a package or the project: one row per
 * function of the area, longest first, with its counts for reach, inputs and
 * strength and no score, cut at a limit, and what the answer has not read —
 * the functions no story reached, and the files no kept `proves` verdict
 * judged, each with the test file that would judge it. A decision: every
 * value is read before it is called.
 */

import { codeUnitOrder } from '@variance-authority/core/segment';
import type { KeptStrength } from '../janus/kept.js';

/** Read with the answer: what kept `proves` verdicts say of each file's regions. */
export { keptStrength, type KeptStrength } from '../janus/kept.js';
import { regionKey } from './coverage-rows.js';
import type { GrowAreaOf, GrowKind, GrowPackage } from './grow-area.js';
import type { FunctionValues } from './grow-values-read.js';

/** One function of the area, with what the record, the stories and the kept verdicts count of it. */
export interface ScopeFunction {
  readonly file: string;
  readonly name: string;
  readonly startLine: number;
  readonly endLine: number;
  readonly lines: number;
  /** The cases that called into it: its own package's, and the rest's. `unknown` when the records read cannot say. */
  readonly reach: { readonly kind: GrowKind; readonly own: number; readonly foreign: number };
  /** What its cases' stories say it was handed: absent when its values were not read. */
  readonly inputs?: { readonly stories: number; readonly unhanded?: number; readonly generator?: true; readonly guardsUnread?: true };
  /** What the kept `proves` verdicts say of it: absent when none judged it. */
  readonly strength?: KeptStrength;
}

/** The area's answer: the first `rows` functions, longest first, how many there are, and what was not read, `limit` named of each. */
export interface ScopeAnswer {
  readonly functions: readonly ScopeFunction[];
  /** How many functions the area holds: those past `functions` were left out. */
  readonly total: number;
  /** Functions no story reached: those a case ran, the `limit` test files that ran most of them, how many test files in all, and those no case ran. */
  readonly unstoried: { readonly functions: number; readonly record: readonly string[]; readonly files: number; readonly unrun: number };
  /** Files no kept verdict judged, by their longest function: the first `limit`, each with a test file whose cases ran it, how many in all, and how many no case ran. */
  readonly unproved: { readonly files: number; readonly judge: readonly { readonly file: string; readonly test: string }[]; readonly unrun: number };
}

/**
 * The functions of `now`, longest first, then by file and line, cut at `rows`; `values` are what `valuesRead` said of
 * them, and `strength` what `keptStrength` read, by file and region key.
 */
export function scopeAnswer(
  now: Pick<GrowAreaOf, 'regions' | 'rows'>,
  values: readonly FunctionValues[],
  strength: ReadonlyMap<string, ReadonlyMap<string, KeptStrength>>,
  packages: ReadonlyMap<string, GrowPackage>,
  cut: { readonly rows: number; readonly limit: number },
): ScopeAnswer {
  const { rows: shown, limit } = cut;
  const valued = new Map(values.map((one) => [`${one.file}\0${one.startLine}\0${one.name}`, one]));
  const testsOf = new Map<string, Set<string>>();
  const rows: ScopeFunction[] = [];
  for (const [id, region] of now.regions) {
    if (region.region !== 'function') continue;
    const joined = now.rows.get(id);
    const tests = testsOf.get(region.file) ?? testsOf.set(region.file, new Set()).get(region.file)!;
    for (const caller of joined?.callers ?? []) tests.add(caller.file);
    const path = joined?.region.address?.split('\0')[1];
    const judged = path === undefined ? undefined : strength.get(region.file)?.get(regionKey({ kind: 'function', name: region.name, path, source: true }));
    const value = valued.get(`${region.file}\0${region.startLine}\0${region.name}`);
    rows.push({
      file: region.file,
      name: region.name,
      startLine: region.startLine,
      endLine: region.endLine,
      lines: region.endLine - region.startLine + 1,
      reach: { kind: region.kind, own: region.own ?? 0, foreign: region.foreign.cases },
      ...(value === undefined ? {} : { inputs: inputsOf(value) }),
      ...(judged === undefined ? {} : { strength: judged }),
    });
  }
  rows.sort((a, b) => b.lines - a.lines || codeUnitOrder(a.file, b.file) || a.startLine - b.startLine);
  const unread = values.filter((one) => one.stories === 0 && one.generator !== true);
  const recorded = unread.filter((one) => (one.record ?? []).length > 0);
  // The test files that would record most of them first: each run tells the stories of every function it ran.
  const ran = new Map<string, number>();
  for (const file of recorded.flatMap((one) => one.record ?? [])) ran.set(file, (ran.get(file) ?? 0) + 1);
  const recordWith = [...ran.keys()].sort((a, b) => ran.get(b)! - ran.get(a)! || codeUnitOrder(a, b));
  // A file is asked about in the order of its longest function, as the rows are.
  const longest = new Map<string, number>();
  for (const row of rows) if (!longest.has(row.file)) longest.set(row.file, row.lines);
  const unjudged = [...testsOf.keys()].filter((file) => strength.get(file) === undefined)
    .sort((a, b) => (longest.get(b) ?? 0) - (longest.get(a) ?? 0) || codeUnitOrder(a, b));
  const runs = unjudged.filter((file) => testsOf.get(file)!.size > 0);
  // The test file to judge a file with: one of its own package first, as `proves` breaks what that file's cases entered.
  const home = (file: string): string | undefined => packages.get(file)?.home;
  const testFor = (file: string): string => {
    const tests = [...testsOf.get(file)!].sort(codeUnitOrder);
    return tests.find((test) => home(test) === home(file)) ?? tests[0]!;
  };
  return {
    functions: rows.slice(0, shown),
    total: rows.length,
    unstoried: { functions: recorded.length, record: recordWith.slice(0, limit), files: recordWith.length, unrun: unread.length - recorded.length },
    unproved: { files: runs.length, judge: runs.slice(0, limit).map((file) => ({ file, test: testFor(file) })), unrun: unjudged.length - runs.length },
  };
}

function inputsOf(value: FunctionValues): NonNullable<ScopeFunction['inputs']> {
  if (value.generator === true) return { stories: value.stories, generator: true };
  if (value.stories === 0) return { stories: 0 };
  if (value.guardsUnread !== undefined) return { stories: value.stories, guardsUnread: true };
  return { stories: value.stories, unhanded: value.params.reduce((sum, param) => sum + param.unhanded.length, 0) };
}
