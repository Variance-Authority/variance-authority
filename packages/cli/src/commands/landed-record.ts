// compass: variance-authority.reach
/**
 * The record's half of `variance ask landed`: the lines the window's commits
 * wrote, asked of the record `covering --since` reads, region by region.
 *
 * The lines are the source half's own, in the numbers the checkout holds them
 * in and cut to the asked lines, so nothing the mainline did not land is asked
 * about: not the branch's commits, nor an edit not committed. The record,
 * written at one commit, is joined to lines that many commits wrote: a
 * projection, and said as one. The regions written after the record's commit
 * are named, since no case of it ran them. Which regions a case reached is
 * `covering`'s reading, `unrunOf` and `outermostOf`, so the two never disagree.
 */

import { gitRead as git } from '@variance-authority/sense';
import type { ChangeRead, Hunk, LineRange } from '@variance-authority/sense/test-selection';
import type { Landed, LandedRecord, RecordRegion } from '@variance-authority/help/tools';
import { OperatorError } from '../exit.js';
import { outermostOf, unrunOf } from './covering-frame.js';
import { changeSince, type ListedChange } from './covering-since.js';
import { coveringAnswer } from './covering-suites.js';
import type { Covering } from './covering.js';

/** Cases named per reached region; `covering --file <path> --line <a>-<b>` names the rest. */
const CASES_NAMED = 2;

/** What each record says of the lines the window's commits wrote, or why it says nothing. */
export async function landedRecords(root: string, read: Landed): Promise<readonly LandedRecord[]> {
  if (read.regions.length === 0) {
    return [{ unavailable: read.commits.length === 0 ? 'no commit landed in the window, so no line is asked of it.' : 'no line the window\'s commits wrote is left in the checkout, so none is asked of it.' }];
  }
  const oldest = read.commits.at(-1)!;
  if (!oldest.compared) return [{ unavailable: 'the window begins at the first commit, so there is no commit before it to read the change from.' }];
  const base = git(root, ['rev-parse', '--verify', `${oldest.commit}^1`]).trim();
  const listed: ListedChange = { base, ...listedOf(read), inRecords: new Map() };
  let answer: Awaited<ReturnType<typeof coveringAnswer>>;
  try {
    answer = await coveringAnswer({ command: 'covering', root, format: 'json', since: base, listed });
  } catch (error) {
    if (error instanceof OperatorError) return [{ unavailable: error.message }];
    throw error;
  }
  const suites = 'suites' in answer ? answer.suites : [answer];
  return Promise.all(suites.map(async (one) => {
    const suite = 'suite' in one && typeof one.suite === 'string' ? { suite: one.suite } : {};
    if ('reason' in one) return { ...suite, unavailable: one.reason };
    return { ...suite, ...regionsOf(one, await changeSince(listed, base, root, one.at)), ...afterOf(root, read, one.at) };
  }));
}

/**
 * The source half's regions as a listed change: each region is the new side
 * of one hunk, so `covering` carries it into a record's numbers as it carries
 * a diff's.
 */
export function listedOf(read: Pick<Landed, 'regions'>): ChangeRead {
  const lines = new Map<string, { start: number; end: number }[]>();
  const hunks = new Map<string, Hunk[]>();
  for (const { file, start, end } of read.regions) {
    lines.set(file, [...(lines.get(file) ?? []), { start, end }]);
    hunks.set(file, [...(hunks.get(file) ?? []), { oldStart: start, oldCount: end - start + 1, newStart: start, newCount: end - start + 1 }]);
  }
  return { lines, hunks };
}

/**
 * The recorded regions the lines landed in, split as `covering` reads a
 * region's reach: entered, run by no case, or not known. A region inside one
 * of the same reach is not a second row. A file's own top-level lines are a
 * row where a changed line, in the record's numbers (`lines`), lies outside
 * every changed function or block; without `lines`, only where none changed.
 */
export function regionsOf(answer: Covering, lines: ReadonlyMap<string, readonly LineRange[]> = new Map()): Pick<Extract<LandedRecord, { reached: unknown }>, 'reached' | 'unreached' | 'unsure' | 'unknown'> {
  const reached: RecordRegion[] = [];
  const unreached: RecordRegion[] = [];
  const unsure: RecordRegion[] = [];
  const unknown: string[] = [];
  for (const file of answer.changed ?? []) {
    if (!file.recorded) {
      unknown.push(file.file);
      continue;
    }
    const inner = file.regions.filter((region) => region.kind !== 'module');
    const outside = (lines.get(file.file) ?? []).some(({ start, end }) => {
      for (let line = start; line <= end; line++) if (!inner.some((region) => region.startLine <= line && line <= region.endLine)) return true;
      return false;
    });
    const top = inner.length === 0 || !outside ? [] : file.regions.filter((region) => region.kind === 'module');
    const counted = (inner.length === 0 ? file.regions : inner).map((region) => ({ region, kind: region.kind, startLine: region.startLine, endLine: region.endLine, reach: unrunOf(region) ?? ('entered' as const) }));
    const kept = [...outermostOf(counted), ...top.map((region) => ({ region, reach: unrunOf(region) ?? ('entered' as const) }))];
    for (const { region, reach } of kept) {
      const one = { file: file.file, name: region.name, kind: region.kind, startLine: region.startLine, endLine: region.endLine, cases: region.tests.length + (region.passengers?.length ?? 0) };
      if (reach === 'entered') reached.push({ ...one, named: [...region.tests, ...(region.passengers ?? [])].slice(0, CASES_NAMED).map((test) => `${test.name} (${test.file})`) });
      else if (reach === 'hole' || reach === 'unwalked') unreached.push(one);
      else unsure.push({ ...one, reach });
    }
  }
  return { reached: reached.sort((one, other) => other.cases - one.cases), unreached, unsure, unknown };
}

/** The record's commit, and the window's commits it does not hold; `after` is absent when git could not tell. */
export function afterOf(root: string, read: Landed, at: string | undefined): { readonly at?: string; readonly after?: readonly string[] } {
  if (at === undefined) return {};
  let held: ReadonlySet<string>;
  try {
    // bound: the mainline's first-parent commits in the window that the record's commit does not hold
    held = new Set(git(root, ['rev-list', '--first-parent', `--since=${read.after}T00:00:00Z`, read.tip, `^${at}`]).split('\n').filter((line) => line !== ''));
  } catch {
    return { at };
  }
  return { at, after: read.commits.map(({ commit }) => commit).filter((commit) => held.has(commit)) };
}
