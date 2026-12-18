// compass: variance-authority.reach
/**
 * The candidates a parameter's guards are put to: each value a case handed
 * it, then each class no case handed that a guard compares it with, by value,
 * by `typeof` or by length. `grow-values.ts` ranks them; nothing here reads a
 * file.
 */

import { constants } from 'node:buffer';
import {
  classOf, FAMILIES, LONGEST_ARRAY, NULLISH, SAMPLE, sparse, valueOf, type Candidate, type HandedCandidate,
} from './grow-values-classes.js';
import { EQUALITY, compared, literalOf } from './grow-values-outcome.js';
import type { ParameterGuard } from './grow-values.js';

/** Which way a relational guard's literal is crossed: one up for `>` and `<=`, one down for `<` and `>=`. */
const ACROSS: Readonly<Record<string, number>> = { '>': 1, '<=': 1, '<': -1, '>=': -1 };
/** The classes of strings and arrays that have no one length, each sampled at its shortest. */
const OPEN: ReadonlySet<string> = new Set(['str', 'Array(n)']);
/** The class a `typeof` literal names. */
const TYPE_CLASS: Readonly<Record<string, string>> = {
  string: 'str', number: 'num', boolean: 'true', bigint: 'bigint', undefined: 'undefined', object: 'Object', function: 'function', symbol: 'symbol',
};

/**
 * What a parameter's guards are put to: each value handed it, as its note shows it, then each class no case handed.
 * With nothing handed there is nothing to tell a class apart from, so no class is offered.
 */
export function offered(shown: readonly string[], guards: readonly ParameterGuard[]): { readonly handed: readonly HandedCandidate[]; readonly unhanded: readonly Candidate[] } {
  const handed = shown.map((value) => ({ shown: value, class: classOf(value), ...valueOf(value) }));
  return { handed, unhanded: handed.length === 0 ? [] : candidates(handed, guards) };
}

/**
 * The classes no case handed: the rest of each handed family, then the literals a guard compares the value or its
 * length with, and the number just across a relational one, then `undefined` and `null`.
 */
function candidates(observed: readonly Candidate[], guards: readonly ParameterGuard[]): readonly Candidate[] {
  const handed = new Set(observed.map((one) => one.class));
  const out: Candidate[] = [];
  const add = (kind: string, value: unknown, compared = false): void => {
    if (handed.has(kind)) return;
    const at = out.findIndex((one) => one.class === kind);
    if (at === -1) out.push({ class: kind, value, ...(compared ? { compared } : {}) });
    // A sample that is the compared value stands for it, and so goes as that value: its constant, not its class.
    else if (compared && Object.is(out[at]!.value, value)) out[at] = { ...out[at]!, compared };
  };
  for (const family of FAMILIES) if (family.some((kind) => handed.has(kind))) for (const kind of family) add(kind, SAMPLE.get(kind));
  for (const guard of guards) {
    const literals = literalsOf(guard), [literal] = literals;
    if (guard.subject === 'typeof' && typeof literal === 'string') {
      const kind = TYPE_CLASS[literal];
      if (kind !== undefined) add(kind, SAMPLE.has(kind) ? SAMPLE.get(kind) : {});
    } else if (guard.subject === 'value' && literal !== undefined && literal !== null) {
      for (const value of literals) {
        // A class no case handed carries the value's outcome only where it stands for it; a handed class, or one a
        // sample already stands for, hides it, so the value is named.
        const kind = classOf(shownOf(value));
        const sampled = out.find((one) => one.class === kind);
        add(handed.has(kind) || (sampled !== undefined && !Object.is(sampled.value, value)) ? shownOf(value) : kind, value, true);
      }
    } else if (guard.subject === 'length') {
      for (const length of literals) {
        const sized = ofLength(length, observed);
        if (sized !== undefined && !observed.some((one) => lengthOf(one, sized) === length) && !out.some((one) => standsFor(one, sized, guard))) out.push(sized);
      }
    }
  }
  for (const kind of NULLISH) add(kind, SAMPLE.get(kind));
  return out;
}

/** What a comparison asks for: its literal and, as a sample need not cross a relational one, the number just across it. */
export function literalsOf(guard: ParameterGuard): readonly unknown[] {
  if (guard.test !== 'compare' || guard.literal == null) return [];
  const ordered = orderedAgainst(guard);
  return ordered === undefined ? [literalOf(guard.literal)] : [ordered, ordered + ACROSS[guard.operator!]!];
}

/** The finite number an ordering guard, `<`, `<=`, `>` or `>=`, compares against; none for any other guard. */
export function orderedAgainst(guard: ParameterGuard): number | undefined {
  if (guard.literal == null || ACROSS[guard.operator ?? ''] === undefined) return undefined;
  const literal = literalOf(guard.literal);
  return typeof literal === 'number' && Number.isFinite(literal) ? literal : undefined;
}

/**
 * A string or an array of a length, whichever the cases handed, a string where they handed both. None where neither
 * was handed, where nothing has that length, or where a note cut a string short, since it may have had it.
 */
function ofLength(length: unknown, observed: readonly Candidate[]): Candidate | undefined {
  if (typeof length !== 'number' || !Number.isInteger(length) || length < 0 || observed.some((one) => one.partly === 'clipped')) return undefined;
  const sized = { class: `length ${length}`, partly: 'length' } as const;
  if (observed.some((one) => typeof one.value === 'string')) return length > constants.MAX_STRING_LENGTH ? undefined : { ...sized, value: 'a'.repeat(length) };
  return length <= LONGEST_ARRAY && observed.some((one) => Array.isArray(one.value)) ? { ...sized, value: sparse(length) } : undefined;
}

/** The length of a candidate of another's type: both strings, or both arrays. */
export function lengthOf({ value }: Candidate, { value: like }: Candidate): number | undefined {
  return typeof value === 'string' && typeof like === 'string' ? value.length : Array.isArray(value) && Array.isArray(like) ? value.length : undefined;
}

/**
 * Whether a class already says what a length would: it has only that length, or every length it has goes the same way
 * at the guard. An open class has no longest member, so its shortest and `Infinity` are put to the guard.
 */
function standsFor(one: Candidate, sized: Candidate, guard: ParameterGuard): boolean {
  const own = lengthOf(one, sized), length = lengthOf(sized, sized)!;
  if (own === undefined) return false;
  if (!OPEN.has(one.class)) return own === length && (SAMPLE.has(one.class) || one.class === sized.class);
  const went = (n: number): boolean => compared(n, guard.operator!, literalOf(guard.literal!));
  return !EQUALITY.has(guard.operator!) && own <= length && went(own) === went(length) && went(Infinity) === went(length);
}

/** A literal as the tap would show it. */
function shownOf(value: unknown): string {
  return typeof value === 'string' ? `'${value}'` : String(value);
}
