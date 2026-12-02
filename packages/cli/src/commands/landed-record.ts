// compass: variance-authority.reach
/**
 * The record's half of `variance ask landed`: the window's change on the area,
 * asked of the record `covering --since` reads, region by region.
 *
 * The change is what the area holds now against the mainline commit the window
 * began from, so the record, written at one commit, is joined to lines that
 * many commits wrote: a projection, and said as one. The commits the record's
 * commit does not hold are named, since no case of it ran their lines.
 */

import { DIFF_UNDECORATED, gitRead as git } from '@variance-authority/sense';
import { changedLines, hunksByFile } from '@variance-authority/sense/test-selection';
import type { Landed, LandedRecord, RecordRegion } from '@variance-authority/help/tools';
import { OperatorError } from '../exit.js';
import { coveringAnswer } from './covering-suites.js';
import type { Covering } from './covering.js';

/** What each record says of the change the window's commits made to the area, or why none can. */
export async function landedRecords(root: string, read: Landed): Promise<readonly LandedRecord[]> {
  const oldest = read.commits.at(-1);
  if (oldest === undefined) return [];
  if (!oldest.compared) return [{ unavailable: 'the window begins at the first commit, so there is no commit before it to read the change from.' }];
  const base = git(root, ['rev-parse', '--verify', `${oldest.commit}^1`]).trim();
  // bound: the area's paths, which the asker named
  const diff = git(root, ['diff', ...DIFF_UNDECORATED, '--no-renames', '-U0', base, '--', ...read.area.paths]);
  const lines = changedLines(diff);
  if (lines.size === 0) return [{ unavailable: 'the area holds the same text as it did before the window, so no line is left to ask the record about.' }];
  let answer: Awaited<ReturnType<typeof coveringAnswer>>;
  try {
    answer = await coveringAnswer({ command: 'covering', root, format: 'json', since: base, listed: { base, lines, hunks: hunksByFile(diff), inRecords: new Map() } });
  } catch (error) {
    if (error instanceof OperatorError) return [{ unavailable: error.message }];
    throw error;
  }
  const suites = 'suites' in answer ? answer.suites : [answer];
  return suites.map((one) => {
    const suite = 'suite' in one && typeof one.suite === 'string' ? { suite: one.suite } : {};
    if ('reason' in one) return { ...suite, unavailable: one.reason };
    return { ...suite, ...regionsOf(one), ...afterOf(root, read, one.at) };
  });
}

/**
 * The recorded regions the change landed in, split by whether a case entered
 * them. A block nested in a function carries the function's name, and a
 * callback in it the name with its own after a `/`, so of the rows one
 * top-level function holds, the innermost of each side is kept: it is the
 * finest the record says.
 */
export function regionsOf(answer: Covering): Pick<Extract<LandedRecord, { reached: unknown }>, 'reached' | 'unreached' | 'unknown'> {
  const reached = new Map<string, RecordRegion>();
  const unreached = new Map<string, RecordRegion>();
  const unknown: string[] = [];
  for (const file of answer.changed ?? []) {
    if (!file.recorded) unknown.push(file.file);
    for (const region of file.regions) {
      const cases = region.tests.length + (region.passengers?.length ?? 0);
      const one = { file: file.file, name: region.name, kind: region.kind, startLine: region.startLine, endLine: region.endLine, cases };
      const side = cases > 0 ? reached : unreached;
      const key = `${file.file}\0${region.name.split('/')[0]!}`;
      const held = side.get(key);
      if (held === undefined || one.endLine - one.startLine < held.endLine - held.startLine) side.set(key, one);
    }
  }
  return { reached: [...reached.values()].sort((one, other) => other.cases - one.cases), unreached: [...unreached.values()], unknown };
}

/** The record's commit, and the window's commits it does not hold. */
export function afterOf(root: string, read: Landed, at: string | undefined): { readonly at?: string; readonly after: readonly string[] } {
  if (at === undefined) return { after: [] };
  let held: ReadonlySet<string>;
  try {
    // bound: the mainline's first-parent commits in the window that the record's commit does not hold
    held = new Set(git(root, ['rev-list', '--first-parent', `--since=${read.after}T00:00:00Z`, read.tip, `^${at}`]).split('\n').filter((line) => line !== ''));
  } catch {
    return { at, after: [] };
  }
  return { at, after: read.commits.map(({ commit }) => commit).filter((commit) => held.has(commit)) };
}
