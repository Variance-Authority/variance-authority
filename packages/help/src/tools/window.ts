/**
 * The window a history question is read over: `--after` for `landed` and
 * `containment` alike, a date or a span back from today, two weeks when none
 * is said.
 */

// compass: variance-authority.report.agent-surface

import { spanOf } from '@variance-authority/core/span';
import { operatorError } from '../operator.js';

/** `after` as a tool's input says it, once for every tool that reads a window. */
export const WINDOW_SCHEMA = { type: 'string', description: 'Optional. YYYY-MM-DD, or 1d, 1w, 1m back; two weeks when not said.' } as const;

/** The first day of the window: a date, a span back from today, or two weeks when none is said. */
export function windowStart(said: unknown, now: Date): string {
  if (typeof said !== 'string') return twoWeeksBefore(now);
  return spanBefore(said, now) ?? (realDate(said) ? said : refuseWindow(said));
}

/** The day two weeks before `now`: a repository moves faster than a longer window stays true. */
function twoWeeksBefore(now: Date): string {
  const then = new Date(now);
  then.setUTCDate(then.getUTCDate() - 14);
  return then.toISOString().slice(0, 10);
}

/** A day as YYYY-MM-DD that the calendar holds, which git cannot read as something else: its own reader takes `lately` for now. */
function realDate(said: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/u.test(said) && !Number.isNaN(Date.parse(said)) && new Date(said).toISOString().startsWith(said);
}

/**
 * `1d`, `2w`, `1m`: that many days, weeks or calendar months before `now`, read
 * by `spanOf` as `view --since` is. A month back from a day its target month
 * lacks is that month's last day: March 31 less a month is February's end, not
 * the days past it rolled into March.
 */
function spanBefore(said: string, now: Date): string | undefined {
  const span = spanOf(said);
  // The window starts on a day: an hour back names no other one.
  if (span === undefined || span.unit === 'h') return undefined;
  const { count, unit } = span;
  if (unit !== 'm') {
    const then = new Date(now);
    then.setUTCDate(then.getUTCDate() - count * (unit === 'w' ? 7 : 1));
    return then.toISOString().slice(0, 10);
  }
  const month = now.getUTCFullYear() * 12 + now.getUTCMonth() - count;
  const last = new Date(Date.UTC(Math.floor(month / 12), (month % 12) + 1, 0)).getUTCDate();
  return new Date(Date.UTC(Math.floor(month / 12), month % 12, Math.min(now.getUTCDate(), last))).toISOString().slice(0, 10);
}

function refuseWindow(said: string): never {
  throw operatorError(`\`--after\` takes a date as YYYY-MM-DD, or a span back from today such as \`1d\`, \`1w\` or \`1m\`, not \`${said}\``);
}
