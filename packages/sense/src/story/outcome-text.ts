/**
 * The places an outcome comparison names, as text: one wording for every
 * reader of `compareOutcomes`, `variance story --compare outcome` and the
 * retried cases `variance ask retried-tests` lists alike.
 */

import type { Charge, OutcomeRegion } from './outcomes.js';

/** A line, or a span of lines where it ends on another. */
export function lines(start: number, end: number | undefined): string {
  return end === undefined || end === start ? `${start}` : `${start}-${end}`;
}

/** A region's path as the arm it names: `for#0/body/if#1/else` is the `else` of an `if`. */
export function armWords(path: string): string {
  const parts = path.split('/');
  const arm = parts.at(-1)!;
  const construct = parts.at(-2)?.replace(/#\d+$/u, '');
  if (construct === undefined) return arm.replace(/#\d+$/u, '');
  if (arm === 'after') return `past the ${construct}`;
  return `the ${arm} of the ${construct}`;
}

/** A region as one line: its name, its file and lines, and the arm it is. */
export function regionText({ file, name, path, startLine, endLine }: OutcomeRegion): string {
  const where = `${name === '' ? '(top level)' : name}  ${file}:${lines(startLine, endLine)}`;
  return path === 'entry' || path === 'module' ? where : `${where}, ${armWords(path)}`;
}

/** The test line a region was charged to, or that none was recorded. */
export function chargeText({ line, hook }: Charge): string {
  if (line === undefined) return 'no line recorded';
  const at = line === 0 ? 'before the first line' : `line ${line}`;
  return hook ? `${at}, in a hook` : at;
}

/** The heading of the regions only the runs that passed reached. */
export const ONLY_PASSED = 'reached only when it passed';

/** The heading of the regions only the runs that threw reached. */
export const ONLY_THREW = 'reached only when it threw';

/**
 * The headings of a region charged to another test line or hook, in the order
 * they are listed: an earlier or a later line, a line recorded on one side
 * alone, or the same line in a hook on one side alone.
 */
export const MOVED = [
  'charged to an earlier line when it threw',
  'charged to a later line when it threw',
  'no line recorded only when it threw',
  'no line recorded only when it passed',
  'charged to a hook only when it threw',
  'charged to a hook only when it passed',
] as const;

/** Which of `MOVED` names how a region's charge differs between the outcomes. */
export function movedHeading({ passed, threw }: { readonly passed: Charge; readonly threw: Charge }): (typeof MOVED)[number] {
  const at = threw.line === undefined ? 2
    : passed.line === undefined ? 3
    : threw.line < passed.line ? 0
    : threw.line > passed.line ? 1
    : threw.hook ? 4 : 5;
  return MOVED[at]!;
}

/** A region charged differently by the outcomes, with what each charged it to. */
export function movedText({ region, passed, threw }: { readonly region: OutcomeRegion; readonly passed: Charge; readonly threw: Charge }): string {
  return `${regionText(region)}  ${chargeText(passed)} when it passed, ${chargeText(threw)} when it threw`;
}

/** The warning a comparison with one run on a side carries. */
export const SINGLE = 'one run on a side: what differs below may be a run that went another way, not the outcome';

/** What a comparison that separates nothing says. */
export const NOTHING_SEPARATES = 'nothing separates the outcomes: whatever differs between them differs between runs of one outcome too';

/** The regions a comparison left out, because readings of one outcome differ on them as well; nothing when none. */
export function unsteadyText(unsteady: number): string | undefined {
  return unsteady === 0 ? undefined : `left out, because they differ between runs of one outcome as well: ${unsteady} ${unsteady === 1 ? 'region' : 'regions'}`;
}
