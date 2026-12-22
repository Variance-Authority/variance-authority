// compass: variance-authority.reach
/**
 * Where one guard sends one value, and how its line reads: the guard's own
 * meaning, which the values section ranks unhanded classes by and the states
 * section lays its axes out by. A value the note shows only partly, or a bound
 * that varies by case, goes where the note does not say: `unknown`.
 */

import type { Candidate } from './grow-values-classes.js';
import type { MemberRead, Operator, ParameterGuard } from './grow-values.js';

/** The operators whose outcome on an object or a clipped string depends on what the note does not show of it. */
const CONTENT: ReadonlySet<string> = new Set(['==', '!=', '<', '<=', '>', '>=']);
/** The operators an object or a clipped string is told apart from `undefined` and `null` by, whatever it holds. */
export const EQUALITY: ReadonlySet<string> = new Set(['===', '!==', '==', '!=']);

/** Where a guard sends a value: `truthy` or `falsy`, `nullish` or `held`, `true` or `false`, `throws`, or `unknown` where the note does not show it. */
export function outcome(guard: ParameterGuard, { value, partly }: Candidate): string {
  // A bound no literal spells varies by case, so where it sends a value is not known.
  if (guard.test === 'bound') return 'unknown';
  const uncertainString = partly === 'clipped' || partly === 'ambiguous';
  let subject: unknown = value;
  if (guard.subject === 'typeof') subject = typeof value;
  else if (guard.subject === 'length') {
    if (value === null || value === undefined) return 'throws';
    if ((partly === 'ref' && !Array.isArray(value)) || (uncertainString && guard.test === 'compare')) return 'unknown';
    subject = (value as { readonly length?: unknown }).length;
  } else if (partly === 'length' && typeof value === 'string' && EQUALITY.has(guard.operator ?? '')) {
    // Most strings of a length equal no one literal, and the literal is a candidate of its own.
    return String(guard.operator!.startsWith('!'));
  } else if (partly !== undefined && guard.test === 'compare' && !nullishEquality(guard) && (uncertainString || CONTENT.has(guard.operator ?? ''))) return uncertainString ? byStart(guard, value as string) : 'unknown';
  const operator = guard.operator;
  if (operator == null) {
    if (guard.test === 'nullish') return subject === null || subject === undefined ? 'nullish' : 'held';
    if (guard.test === 'member') return subject === null || subject === undefined ? 'throws' : 'held';
    return subject ? 'truthy' : 'falsy';
  }
  try {
    return String(compared(subject, operator, guard.literal == null ? undefined : literalOf(guard.literal)));
  } catch {
    // A symbol put to `<`, or a bigint to a mixed `<` of no number, throws where the guard is.
    return 'throws';
  }
}

/** Whether a guard asks if a value equals `undefined` or `null`, which no object and no string does. */
function nullishEquality(guard: ParameterGuard): boolean {
  return (guard.literal === 'null' || guard.literal === 'undefined') && EQUALITY.has(guard.operator ?? '');
}

/** Where a string not shown whole goes by its start, which ends at the first line break: the note may mean a backslash there. */
function byStart({ operator, literal }: ParameterGuard, shown: string): string {
  const text = literal == null ? undefined : literalOf(literal);
  if (typeof text !== 'string' || !EQUALITY.has(operator ?? '')) return 'unknown';
  const equal = startsSay('equals', [text], shown.split(/[\n\r]/u, 1)[0]!);
  return equal === undefined ? 'unknown' : String(equal !== operator!.startsWith('!'));
}

/** The answer the start of a string settles, whatever follows it. */
export function startsSay(kind: string, texts: readonly string[], start: string): boolean | undefined {
  if (kind === 'startsWith' && start.startsWith(texts[0]!)) return true;
  if (kind === 'includes' && start.includes(texts[0]!)) return true;
  if (kind === 'includes' || kind === 'endsWith') return undefined;
  return texts.some((text) => text.startsWith(start)) ? undefined : false;
}

export function compared(a: unknown, operator: Operator, b: unknown): boolean {
  const [x, y] = [a as number, b as number];
  switch (operator) {
    case '===': return a === b;
    case '!==': return a !== b;
    // eslint-disable-next-line eqeqeq -- the guard's own operator
    case '==': return a == b;
    // eslint-disable-next-line eqeqeq -- the guard's own operator
    case '!=': return a != b;
    case '<': return x < y;
    case '<=': return x <= y;
    case '>': return x > y;
    case '>=': return x >= y;
  }
}

/** A guard as its line reads it, near enough. */
export function guardText(guard: ParameterGuard): string {
  const subject = guard.subject === 'typeof' ? `typeof ${guard.name}` : guard.subject === 'length' ? `${guard.name}.length` : guard.name;
  if (guard.test === 'compare') return `${subject} ${guard.operator ?? ''} ${guard.literal ?? ''}`.trim();
  if (guard.test === 'bound') return guard.spelled ?? subject;
  if (guard.test === 'nullish') return `${subject} ?? …`;
  if (guard.test === 'member') return `a member of ${subject}`;
  return `${subject} as a condition`;
}

/** A member read as its line reads it, with the fallback that stands in for it. */
export function readText({ name, member, operator }: MemberRead): string {
  return `${name}.${member} ${operator} …`;
}

export function literalOf(literal: string): unknown {
  return literal === 'undefined' ? undefined : JSON.parse(literal);
}
