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
import type { MemberRead, ParameterGuard, UnhandedClass } from './grow-values.js';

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
  // Where each class stands in `out`, which holds a class once: a parameter compared with k literals is not walked k times.
  const placed = new Map<string, number>();
  const put = (one: Candidate): void => void placed.set(one.class, out.push(one) - 1);
  const add = (kind: string, value: unknown, compared = false): void => {
    if (handed.has(kind)) return;
    const at = placed.get(kind);
    if (at === undefined) put({ class: kind, value, ...(compared ? { compared } : {}) });
    // A sample that is the compared value stands for it, and so goes as that value: its constant, not its class.
    else if (compared && Object.is(out[at]!.value, value)) out[at] = { ...out[at]!, compared };
  };
  // Only a sampled class or the length's own can stand for a length, so those are all that are put to the guard.
  const stood = (sized: Candidate, guard: ParameterGuard): boolean => [...SAMPLE.keys(), sized.class].some((kind) => {
    const at = placed.get(kind);
    return at !== undefined && standsFor(out[at]!, sized, guard);
  });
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
        const sampled = placed.get(kind);
        add(handed.has(kind) || (sampled !== undefined && !Object.is(out[sampled]!.value, value)) ? shownOf(value) : kind, value, true);
      }
    } else if (guard.subject === 'length') {
      for (const length of literals) {
        const sized = ofLength(length, observed);
        if (sized !== undefined && !observed.some((one) => lengthOf(one, sized) === length) && !stood(sized, guard)) put(sized);
      }
    }
  }
  for (const kind of NULLISH) add(kind, SAMPLE.get(kind));
  return out;
}

/**
 * Each member read with a fallback that no handed value has, so every case took the fallback. Only where each value is a
 * primitive the note shows whole and neither nullish one: an object's members are not noted, so it may hold any.
 */
export function lacking(handed: readonly HandedCandidate[], reads: readonly MemberRead[]): readonly UnhandedClass[] {
  if (handed.length === 0 || handed.some(({ value, partly }) => partly !== undefined || Object(value) === value || value === undefined || value === null)) return [];
  const first = new Map<string, MemberRead>();
  for (const read of [...reads].sort((a, b) => a.line - b.line)) if (!first.has(read.member)) first.set(read.member, read);
  return [...first.values()].filter(({ member }) => !handed.some(({ value }) => member in Object(value)))
    .map(({ name, member, operator, line }) => ({ class: `a value with .${member}`, tier: 1, line, guard: `${name}.${member} ${operator} …` }));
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
 * Whether a sampled class, or the length's own, already says what a length would: it has only that length, or every
 * length it has goes the same way at the guard. An open class has no longest member, so its shortest and `Infinity` are put to the guard.
 */
function standsFor(one: Candidate, sized: Candidate, guard: ParameterGuard): boolean {
  const own = lengthOf(one, sized), length = lengthOf(sized, sized)!;
  if (own === undefined) return false;
  if (!OPEN.has(one.class)) return own === length;
  const went = (n: number): boolean => compared(n, guard.operator!, literalOf(guard.literal!));
  return !EQUALITY.has(guard.operator!) && own <= length && went(own) === went(length) && went(Infinity) === went(length);
}

/** A literal as the tap would show it. */
function shownOf(value: unknown): string {
  return typeof value === 'string' ? `'${value}'` : String(value);
}
