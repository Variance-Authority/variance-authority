// compass: variance-authority.reach
/**
 * The one status of each line a `covering` question asks, decided once over
 * both sources. A line the record places is read from the case index: a case
 * the answer counts called into its regions, so it ran; else a case is flagged
 * there as having run it over a text a later run wrote over, so which case ran
 * it is not known; else no case ran it. A line the record has no place for is
 * read from the texts the cases that crossed the file ran over: which case ran
 * it is not known when one of them holds it unmoved, whether one did is not
 * known when the record cannot say a text one of them ran over, and it was
 * written since the recording when none holds it.
 *
 * Nothing else writes `written`, `overwritten` or `unknown`, so a line is never
 * in two, and never beside a case the answer names as having run it.
 */

import { linesIn, runsOfLines } from './covering-at.js';
import type { HoldsLine } from './covering-ran.js';
import type { Covering } from './covering.js';
import { ownRecord } from './suite-record.js';

/** The lines a question asks, as the case index reads them, before the texts the cases ran over are read. */
export interface AskedLines {
  /** Each asked line a recorded region holds. */
  readonly placed: readonly PlacedLine[];
  /** In the held text: the asked lines the record has no place for. */
  readonly unplaced: readonly number[];
  /** In the held text: the lines of a region the record holds and the text does not place, with why. */
  readonly unsure?: NonNullable<Covering['unknown']>;
  /** Why the file-level evidence for the unplaced lines could not be read. */
  readonly unread?: string;
}

/** An asked line a recorded region holds: where it stands in the held text, and what the case index says of the recorded line it is placed at. */
export interface PlacedLine {
  readonly held: number;
  /** Whether a case the answer counts called into a region the recorded line lands on. */
  readonly called: () => boolean;
  /** Whether a region the recorded line lands on holds a case flagged as having run it over a text written over since. */
  readonly flagged: () => boolean;
}

/**
 * The asked lines whose run the record did not measure, by status, each as
 * ascending runs; a status no line has is absent. `ranOver` says whether a case
 * that crossed the file ran over a text holding an unplaced line, or why that
 * is not known.
 */
export function lineStatus(asked: AskedLines, ranOver?: (held: number) => HoldsLine): Pick<Covering, 'written' | 'overwritten' | 'unknown'> {
  const overwritten: number[] = [];
  const written: number[] = [];
  const unknown: number[] = [];
  const why = new Set<string>();
  const unsure = new Set((asked.unsure?.lines ?? []).flatMap(linesIn));
  for (const line of asked.placed) if (!unsure.has(line.held) && line.flagged() && !line.called()) overwritten.push(line.held);
  for (const held of asked.unplaced) {
    const holds = asked.unread === undefined ? (ranOver?.(held) ?? false) : { unknown: asked.unread };
    if (typeof holds === 'object') why.add(holds.unknown);
    (holds === true ? overwritten : holds === false ? written : unknown).push(held);
  }
  unknown.push(...unsure);
  if (asked.unsure !== undefined) why.add(asked.unsure.why);
  const ascending = (lines: number[]) => runsOfLines([...new Set(lines)].sort((left, right) => left - right));
  return {
    ...(written.length === 0 ? {} : { written: ascending(written) }),
    ...(overwritten.length === 0 ? {} : { overwritten: ascending(overwritten) }),
    ...(unknown.length === 0 ? {} : { unknown: { lines: ascending(unknown), why: [...why].join('; ') } }),
  };
}

/**
 * `ranOver`, for the held text of `file` in this checkout: a line no recorded
 * text holds is unknown, not new, where a run over uncommitted edits entered
 * the file in a text since written over, which nothing keeps.
 */
export async function overGoneText(
  asked: { readonly root: string; readonly suite?: string; readonly execution?: string },
  file: string,
  ranOver: ((held: number) => HoldsLine) | undefined,
): Promise<((held: number) => HoldsLine) | undefined> {
  const { ranOverGoneText } = await import('@variance-authority/sense/commit-runs');
  // `--execution` names the one record it asks.
  if (asked.execution !== undefined || !(await ranOverGoneText(await ownRecord(asked.root, asked.suite), asked.root, file))) return ranOver;
  const unknown = `a test ran over uncommitted edits to ${file} that have been written over since, and no record keeps that text`;
  return (held) => ranOver?.(held) || { unknown };
}
