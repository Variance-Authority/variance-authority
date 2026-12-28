/**
 * One test file of two cases, run by a checkout and by CI over the same source,
 * for the tests of which run each case is read from once the checkout moves to
 * a newer mainline record. A helper that needs it takes the directory the test made.
 */

import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from 'vitest';
import { digestString } from '@variance-authority/core/format';
import { caseSectionsAt, recordedEyesAt, withCaseSections } from '@variance-authority/sense/cases';
import { readCommitRuns } from '@variance-authority/sense/commit-runs';
import { readTestCoverage, sourceCut, writeTestCoverage, type CoverageBlock } from '@variance-authority/sense/coverage';
import { decodeExecutionIndex, encodeAsSetExecutionIndex } from '@variance-authority/sense/execution';
import { landRun } from '@variance-authority/sense/landing';
import { lastRunsOf, testPlaces } from '@variance-authority/sense/suites';
import { DISCOUNTS } from './mainline-fixture.js';
import { git, LOCAL, publishedNext, refetch } from './milestone-pin.fixture.js';
import { suiteBase } from './suite-base.js';

/** What the eyes of a run seen by `by` kept of one case. */
export const journal = (by: string) => ({ complete: true, attention: [], by });

export const FILE = DISCOUNTS.file;
const CASES = [DISCOUNTS, { id: `${FILE} > refunds`, file: FILE, name: 'refunds' }].map((test) => ({ ...test, stopped: false }));
export const WHOLE: Regions = { discounts: ['applyDiscount', 'round'], refunds: ['refund'] };

/** A run of the file on a commit of this checkout over the mainline's `over`th record. */
export interface Run {
  readonly did: 'whole' | 'part' | 'rest' | 'shorter' | 'unnamed';
  readonly over: number;
  readonly ran: Regions;
  readonly finished: boolean;
  readonly named: boolean;
}

/** The regions of `src/total.ts` each case entered. */
export type Regions = Readonly<Record<string, readonly string[]>>;

export const SOURCE = `export const applyDiscount = (price: number) => {
  return round(price * 0.9);
};
function round(price: number) {
  return Math.round(price);
}
export function refund(price: number) {
  return -price;
}
`;

/** The regions this build cuts `SOURCE` into, each with the cases of `ran` that entered it. */
const cutBy = (ran: Regions) => sourceCut(SOURCE, 'src/total.ts', 'presence')!.rows.map((block): CoverageBlock => ({
  ...block, testFiles: block.kind === 'module' || Object.values(ran).some((regions) => regions.includes(block.name)) ? [FILE] : [],
}));

/** What a run of `ran` recorded of `src/total.ts`. */
const moduleBy = (ran: Regions) => ({ file: 'src/total.ts', sourceDigest: digestString(SOURCE), instrumented: true, blocks: cutBy(ran) });

/** The case index and the eyes of a run of the cases `ran` names, seen by `by`. */
export function sections(ran: Regions, by: string) {
  const tests = CASES.filter(({ name }) => ran[name] !== undefined);
  return {
    index: encodeAsSetExecutionIndex({
      tests,
      modules: [{ file: 'src/total.ts', blocks: cutBy(ran).map(({ kind, name, path, startLine, endLine, source }) => ({
        kind, name, path, startLine, endLine, source,
        crossings: tests.flatMap((test, index) => kind === 'module' || ran[test.name]!.includes(name) ? [{ test: index, distance: 0 }] : []),
      })) }],
    }),
    eyes: { watched: tests.map(({ id }) => id), journals: tests.map(({ id }) => ({ case: id, attempt: 1, journal: journal(by) })) },
  };
}

/** The mainline's whole run of the file, seen by `by`. */
export const wholeBy = (by: string) => async (record: string) => {
  const { index, eyes } = sections(WHOLE, by);
  await writeTestCoverage(record, { ...await readTestCoverage(record), modules: [moduleBy(WHOLE)] });
  await writeFile(record, withCaseSections(await readFile(record), { index, eyes: Buffer.from(`${JSON.stringify({ version: 1, ...eyes })}\n`) }));
};

/** CI pushes `SOURCE` to main and publishes a whole run there. */
export async function publishedSource(home: string, ci: string): Promise<string> {
  await writeFile(join(ci, 'src/total.ts'), SOURCE);
  await git(ci, 'add', 'src/total.ts');
  return publishedNext(home, ci, wholeBy('M2'));
}

/** This checkout stands at the mainline's commit. */
export async function checkedOut(worktree: string, mainline: string): Promise<void> {
  await git(worktree, 'fetch', '--quiet', 'origin');
  await git(worktree, 'checkout', '--quiet', '--detach', mainline);
}

/** This checkout makes a run, seen by `by`, at a commit of its own over `mainline`, and says which. */
export async function ranHere(own: string, worktree: string, mainline: string, { ran, finished, named }: Omit<Run, 'did' | 'over'>, by: string): Promise<string> {
  await checkedOut(worktree, mainline);
  // A run of the commit reads the commit's text. The message keeps two runs over one mainline commit two commits.
  await writeFile(join(worktree, 'src/total.ts'), SOURCE);
  await git(worktree, 'add', 'src/total.ts');
  await git(worktree, 'commit', '--quiet', '--allow-empty', '-m', by);
  const commit = await git(worktree, 'rev-parse', 'HEAD');
  const tests = [{ file: FILE, complete: finished }];
  const { index, eyes } = sections(ran, by);
  // A run that names no case kept none.
  await landRun(own, { version: 3, instrumentation: 'fixture', commit, tests: [{ ...tests[0]!, preconditions: [] }], modules: [moduleBy(ran)] }, worktree, undefined,
    named ? { fresh: index, run: { tests, commit }, eyes } : undefined);
  return commit;
}

/** This checkout, over `mainline`, reads the mainline's record published there. */
export async function movedTo(home: string, worktree: string, mainline: string): Promise<void> {
  await checkedOut(worktree, mainline);
  await refetch(home, worktree, mainline);
  expect(await suiteBase(worktree, { env: LOCAL })).toMatchObject({ repin: { repinned: true, to: mainline } });
}

/** Who saw each case the record holds. */
export const seenBy = (own: string) => Object.fromEntries(Object.entries(held(own)).map(([name, { by }]) => [name, by]));

export const PART = { ran: { discounts: ['applyDiscount'] }, finished: false, named: true };

/** Who saw each case the record holds, and the regions it entered. */
export function held(own: string): Readonly<Record<string, { readonly by: string; readonly regions: readonly string[] }>> {
  const index = decodeExecutionIndex(caseSectionsAt(own).index!);
  const blocks = index.modules.flatMap((module) => module.blocks);
  const seen = new Map((recordedEyesAt(own)?.journals ?? []).map((each) => [each.case, (each.journal as unknown as { by: string }).by]));
  return Object.fromEntries(index.tests.map(({ id, name }, test) => [name, {
    by: seen.get(id) ?? 'nobody',
    regions: blocks.filter(({ kind, crossings }) => kind !== 'module' && crossings.some((crossing) => crossing.test === test)).map((block) => block.name).sort(),
  }]));
}

/** The commits the runs record says each case of the file may have last run at. */
export async function dated(own: string): Promise<Readonly<Record<string, readonly (string | undefined)[]>>> {
  const runs = await readCommitRuns(own);
  const place = testPlaces({ commit: runs?.commit, runs, tests: [FILE] }).places.get(FILE)!;
  const { tests } = decodeExecutionIndex(caseSectionsAt(own).index!);
  return Object.fromEntries(tests.map((test) => [test.name, lastRunsOf(place, FILE, [test])[0]!.runs.map(({ commit }) => commit)]));
}
