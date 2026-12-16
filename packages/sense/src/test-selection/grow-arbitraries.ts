// compass: variance-authority.reach
/**
 * The Values section's classes in fast-check's words: for each class, the
 * source text of the arbitrary that generates that class and no other, so an
 * agent hands a function what no case did by pasting it into a property. A
 * class is a set of values, as `classOf` reads them from a `handed` note, and
 * its arbitrary is exact: `neg` never generates `0`, and `Array(n)` never an
 * array of one. A class fast-check has no exact arbitrary of has none here, and
 * is never approximated. This is spelling only: nothing here runs fast-check.
 */

import type { Candidate } from './grow-values-classes.js';

/**
 * A string's unit as `.length` counts it: any of the 65,536 UTF-16 code units, lone surrogates among them, which
 * fast-check's `'binary'` unit leaves out.
 */
const CODE_UNIT = 'unit: fc.integer({ min: 0, max: 0xffff }).map((code) => String.fromCharCode(code))';

/** Each class by name, as `classOf` reads it, with its arbitrary. */
const ARBITRARIES: ReadonlyMap<string, string> = new Map([
  ['0', 'fc.constantFrom(0, -0)'],
  ['neg', 'fc.double({ max: -Number.MIN_VALUE, noNaN: true })'],
  ['num', 'fc.double({ min: Number.MIN_VALUE, noNaN: true })'],
  ['NaN', 'fc.constant(Number.NaN)'],
  ["''", "fc.constant('')"],
  ['str', `fc.string({ ${CODE_UNIT}, minLength: 1 })`],
  ['Array(0)', 'fc.array(fc.anything(), { maxLength: 0 })'],
  ['Array(1)', 'fc.array(fc.anything(), { minLength: 1, maxLength: 1 })'],
  ['Array(n)', 'fc.array(fc.anything(), { minLength: 2 })'],
  ['false', 'fc.constant(false)'],
  ['true', 'fc.constant(true)'],
  ['0n', 'fc.constant(0n)'],
  ['bigint', 'fc.bigInt().filter((n) => n !== 0n)'],
  ['undefined', 'fc.constant(undefined)'],
  ['null', 'fc.constant(null)'],
  ['function', 'fc.func(fc.anything())'],
  ['symbol', 'fc.string().map((name) => Symbol(name))'],
  ['Object', 'fc.object()'],
  ['Date', 'fc.date()'],
  ['Map', 'fc.array(fc.tuple(fc.anything(), fc.anything())).map((entries) => new Map(entries))'],
  ['Set', 'fc.array(fc.anything()).map((items) => new Set(items))'],
]);

/** The arbitrary of a class as `classOf` reads a handed value; nothing for a kind fast-check has no exact one of. */
export function classArbitrary(kind: string): string | undefined {
  return ARBITRARIES.get(kind);
}

/**
 * The arbitrary of a class, a compared value or a length, as fast-check source text; nothing where fast-check has no
 * exact one, as for an object kind of the code's own. A length is a string's where the candidate stands for a string,
 * and an array's where it stands for an array.
 */
export function arbitraryOf({ class: kind, value, partly, compared }: Candidate): string | undefined {
  if (partly === 'length') {
    if (typeof value === 'string') return `fc.string({ ${CODE_UNIT}, minLength: ${value.length}, maxLength: ${value.length} })`;
    return Array.isArray(value) ? `fc.array(fc.anything(), { minLength: ${value.length}, maxLength: ${value.length} })` : undefined;
  }
  // A compared value is what sends its guard the way no handed value went; the rest of its class may not.
  return compared === true ? literalOf(value) : classArbitrary(kind);
}

/** A compared value as a constant, written as source; nothing for an object, which a guard compares by identity. */
function literalOf(value: unknown): string | undefined {
  if (typeof value === 'string') return `fc.constant(${JSON.stringify(value)})`;
  if (typeof value === 'bigint') return `fc.constant(${value}n)`;
  if (typeof value === 'number') {
    const source = Number.isNaN(value) ? 'Number.NaN' : Object.is(value, -0) ? '-0'
      : value === Infinity ? 'Number.POSITIVE_INFINITY' : value === -Infinity ? 'Number.NEGATIVE_INFINITY' : String(value);
    return `fc.constant(${source})`;
  }
  return typeof value === 'boolean' || value === null || value === undefined ? `fc.constant(${String(value)})` : undefined;
}
