/**
 * A span as typed on a command line: a count and a unit, such as `2h`, `14d`,
 * `2w` or `1m`.
 *
 * One grammar, read in one place. What the span measures is the caller's: a
 * window of kept history in milliseconds, or a calendar day back, where a month
 * has no fixed length. So this reads the words and nothing else, and a caller
 * that has no meaning for a unit refuses it by its own rule.
 */

/** Hours, days, weeks or months. */
export type SpanUnit = 'h' | 'd' | 'w' | 'm';

/** A count of at least one, and its unit. */
export interface Span {
  readonly count: number;
  readonly unit: SpanUnit;
}

/** `said` as a span, or nothing when it is not one: no sign, no leading zero, no space. */
export function spanOf(said: string): Span | undefined {
  const span = /^([1-9][0-9]*)([hdwm])$/u.exec(said);
  return span === null ? undefined : { count: Number(span[1]), unit: span[2] as SpanUnit };
}

const HOUR = 3_600_000;
const HOURS: Readonly<Record<'h' | 'd' | 'w', number>> = { h: 1, d: 24, w: 168 };

/** A unit with a fixed length: a month has none. */
export type FixedUnit = Exclude<SpanUnit, 'm'>;

/** `said` as a window in milliseconds, when it is a span in one of the caller's `units`; undefined when it is not. */
export function spanWindow(said: string, units: readonly FixedUnit[]): number | undefined {
  const span = spanOf(said);
  return span === undefined || span.unit === 'm' || !units.includes(span.unit) ? undefined : span.count * HOURS[span.unit] * HOUR;
}
