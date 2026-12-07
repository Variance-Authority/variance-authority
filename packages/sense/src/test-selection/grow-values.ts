// compass: variance-authority.reach
/**
 * What a function's cases handed it, and what none did that one of its guards
 * tells apart: the values section of `variance grow --function`.
 *
 * A case's story notes every call's arguments as the tap shows them
 * (`handed n=0, s='text', d=ref1 Object`). Each shown value is read as a
 * class — `0`, `neg`, `num`, `NaN`; `''`, `str`; `Array(0)`, `Array(1)`,
 * `Array(n)`; `true`, `false`; `undefined`, `null`; an object's kind — and the
 * classes no case handed are the rest of each handed class's family, the
 * literals a guard compares with, and `undefined` and `null`. Each is put to
 * the function's guards (`native/src/region_guards.rs`) beside what was
 * handed: one that a guard sends where no handed value went ranks first; a
 * falsy one a truthiness or nullish guard sends where a handed falsy value of
 * another family went is conflated with it, and ranks second. One no guard
 * tells apart is left out: nothing in the code says it matters. Nothing here
 * reads a file.
 */

import { codeUnitOrder } from '@variance-authority/core/segment';

/** One function of a module's text, as the addon reads it: its parameters and the guards it makes of them. */
export interface FunctionGuards {
  /** As the case index carries the function's region: `name\0path\0n`. */
  readonly address: string;
  /** Its parameter bindings, in the order the story tap hands them; none for a generator, whose calls the tap hands nothing of. */
  readonly parameters: readonly string[];
  readonly guards: readonly ParameterGuard[];
}

/** One test of a parameter in a function's text, as the addon reads it. */
export interface ParameterGuard {
  /** The parameter's binding, however it is destructured. */
  readonly name: string;
  /** What is tested: the value, its `typeof`, or its `.length`. */
  readonly subject: 'value' | 'typeof' | 'length' | (string & {});
  /** As a condition, against `undefined` and `null` (`??`, `?.`), or against a literal. */
  readonly test: 'truthy' | 'nullish' | 'compare' | (string & {});
  readonly operator?: string | null;
  /** For a comparison: the literal compared with, as JSON, or `undefined`. */
  readonly literal?: string | null;
  readonly line: number;
}

/** A class some case handed a parameter, and how many cases did. */
export interface HandedClass {
  readonly class: string;
  readonly cases: number;
}

/** A class no case handed a parameter that a guard tells apart. */
export interface UnhandedClass {
  readonly class: string;
  /** `1`: a guard sends it where nothing handed went. `2`: a guard sends it where a handed falsy value of another family went. */
  readonly tier: 1 | 2;
  /** The first guard, by line, that tells it apart. */
  readonly line: number;
  readonly guard: string;
  /** For tier 2: the handed class the guard conflates it with. */
  readonly conflated?: string;
}

/** One parameter of a function: the classes its cases handed it, and those none handed that a guard tells apart. */
export interface ParameterValues {
  readonly name: string;
  /** Most cases first. */
  readonly handed: readonly HandedClass[];
  /** The first tier first, then a handed class's family before a compared literal before `undefined` and `null`. */
  readonly unhanded: readonly UnhandedClass[];
}

/** What one case's stories say a function was handed: every `handed` note at its stops. */
export interface HandedNotes {
  readonly case: string;
  readonly notes: readonly string[];
}

const FAMILIES: readonly (readonly string[])[] = [
  ['0', 'neg', 'num', 'NaN'],
  ["''", 'str'],
  ['Array(0)', 'Array(1)', 'Array(n)'],
  ['false', 'true'],
  ['0n', 'bigint'],
];
const NULLISH: readonly string[] = ['undefined', 'null'];
/** A value standing for each class no case handed, put to a guard as the case would. */
const SAMPLE: ReadonlyMap<string, unknown> = new Map<string, unknown>([
  ['0', 0], ['neg', -1], ['num', 1], ['NaN', Number.NaN], ["''", ''], ['str', 'a'], ['Array(0)', []], ['Array(1)', [0]], ['Array(n)', [0, 0]],
  ['false', false], ['true', true], ['0n', 0n], ['bigint', 1n], ['undefined', undefined], ['null', null], ['function', () => undefined], ['symbol', Symbol('a')],
]);
/** The class a `typeof` literal names. */
const TYPE_CLASS: Readonly<Record<string, string>> = {
  string: 'str', number: 'num', boolean: 'true', bigint: 'bigint', undefined: 'undefined', object: 'Object', function: 'function', symbol: 'symbol',
};
/** A note's next `name=`. */
const NAME = /^([\p{ID_Start}$_][\p{ID_Continue}$]*)=/u;
/** Where a value that is no string ends: at a `, ` the next `name=` follows. */
const NEXT = /, (?=[\p{ID_Start}$_][\p{ID_Continue}$]*=)/u;

/** Each name a `handed` note gives a value, with the value as shown; nothing for a note of another kind. */
export function handedOf(note: string): ReadonlyMap<string, string> {
  const values = new Map<string, string>();
  if (!note.startsWith('handed ')) return values;
  const pairs: [string, string][] = [];
  let rest = note.slice('handed '.length);
  for (let name = NAME.exec(rest); name !== null; name = NAME.exec(rest)) {
    const value = rest.slice(name[0].length);
    const end = value.startsWith("'") ? quoted(value) : NEXT.exec(value)?.index ?? value.length;
    pairs.push([name[1]!, value.slice(0, end)]);
    rest = value.slice(end + ', '.length);
  }
  // A note cut at the tap's length ends mid-value: its last value is not read.
  if (note.endsWith('…')) pairs.pop();
  for (const [name, value] of pairs) values.set(name, value);
  return values;
}

/** Where a shown string ends: at a quote the note's end or its next `name=` follows, since the tap escapes no quote inside it. */
function quoted(value: string): number {
  for (let at = value.indexOf("'", 1); at > 0; at = value.indexOf("'", at + 1)) {
    if (at === value.length - 1 || (value.startsWith(', ', at + 1) && NAME.test(value.slice(at + 3)))) return at + 1;
  }
  return value.length;
}

/** The class of a value as the tap shows it. */
export function classOf(shown: string): string {
  if (shown.startsWith("'")) return shown === "''" ? "''" : 'str';
  if (/^-?\d+n$/.test(shown)) return /^-?0n$/.test(shown) ? '0n' : 'bigint';
  if (shown === 'NaN' || SAMPLE.has(shown)) return shown;
  if (shown.startsWith('Symbol(')) return 'symbol';
  if (/^-?(?:\d|Infinity)/.test(shown) && !Number.isNaN(Number(shown))) {
    const number = Number(shown);
    return number === 0 ? '0' : number < 0 ? 'neg' : 'num';
  }
  const kind = /^ref\d+ (.+)$/.exec(shown)?.[1];
  if (kind === undefined) return shown;
  const length = /^Array\((\d+)\)$/.exec(kind)?.[1];
  if (length !== undefined) return length === '0' ? 'Array(0)' : length === '1' ? 'Array(1)' : 'Array(n)';
  if (kind.startsWith('function') || kind.startsWith('async ')) return 'function';
  if (kind.startsWith('class')) return 'class';
  return kind;
}

/**
 * Each parameter of a function, then each other name its cases' notes give a value, with what was handed and what
 * was not that a guard tells apart.
 */
export function valuesOf(parameters: readonly string[], guards: readonly ParameterGuard[], handed: readonly HandedNotes[]): readonly ParameterValues[] {
  const shown = new Map<string, Map<string, Set<string>>>();
  for (const { case: one, notes } of handed) {
    for (const note of notes) {
      for (const [name, value] of handedOf(note)) {
        const byValue = shown.get(name) ?? shown.set(name, new Map()).get(name)!;
        (byValue.get(value) ?? byValue.set(value, new Set()).get(value)!).add(one);
      }
    }
  }
  return [...new Set([...parameters, ...shown.keys()])].map((name) => parameter(name, shown.get(name) ?? new Map(), guards.filter((guard) => guard.name === name)));
}

function parameter(name: string, shown: ReadonlyMap<string, ReadonlySet<string>>, guards: readonly ParameterGuard[]): ParameterValues {
  const byClass = new Map<string, Set<string>>();
  for (const [value, cases] of shown) {
    const into = byClass.get(classOf(value)) ?? byClass.set(classOf(value), new Set()).get(classOf(value))!;
    for (const one of cases) into.add(one);
  }
  const handed = [...byClass].map(([kind, cases]) => ({ class: kind, cases: cases.size }))
    .sort((a, b) => b.cases - a.cases || codeUnitOrder(a.class, b.class));
  // With nothing handed there is nothing to tell a class apart from.
  if (byClass.size === 0) return { name, handed, unhanded: [] };
  const observed = [...shown.keys()].map((value) => ({ class: classOf(value), value: valueOf(value) }));
  const ordered = [...guards].sort((a, b) => a.line - b.line);
  const unhanded = candidates(byClass, ordered).flatMap((candidate) => {
    const ranked = rank(candidate, ordered, observed);
    return ranked === undefined ? [] : [ranked];
  });
  return { name, handed, unhanded: [...unhanded.filter((one) => one.tier === 1), ...unhanded.filter((one) => one.tier === 2)] };
}

interface Candidate {
  readonly class: string;
  readonly value: unknown;
}

/** The classes no case handed: the rest of each handed family, then the literals a guard compares with, then `undefined` and `null`. */
function candidates(handed: ReadonlyMap<string, unknown>, guards: readonly ParameterGuard[]): readonly Candidate[] {
  const out: Candidate[] = [];
  const add = (kind: string, value: unknown): void => {
    if (!handed.has(kind) && !out.some((one) => one.class === kind)) out.push({ class: kind, value });
  };
  for (const family of FAMILIES) if (family.some((kind) => handed.has(kind))) for (const kind of family) add(kind, SAMPLE.get(kind));
  for (const guard of guards) {
    if (guard.test !== 'compare' || guard.literal == null) continue;
    const literal = literalOf(guard.literal);
    if (guard.subject === 'typeof' && typeof literal === 'string') {
      const kind = TYPE_CLASS[literal];
      if (kind !== undefined) add(kind, SAMPLE.has(kind) ? SAMPLE.get(kind) : {});
    } else if (guard.subject === 'value' && literal !== undefined && literal !== null) {
      // A class no case handed already carries the literal's outcome; a handed one hides it, so the literal is named.
      add(handed.has(classOf(shownOf(literal))) ? shownOf(literal) : classOf(shownOf(literal)), literal);
    }
  }
  for (const kind of NULLISH) add(kind, SAMPLE.get(kind));
  return out;
}

function rank(candidate: Candidate, guards: readonly ParameterGuard[], observed: readonly { readonly class: string; readonly value: unknown }[]): UnhandedClass | undefined {
  for (const guard of guards) {
    const went = new Set(observed.map((one) => outcome(guard, one.value)));
    if (!went.has(outcome(guard, candidate.value))) return { class: candidate.class, tier: 1, line: guard.line, guard: guardText(guard) };
  }
  if (candidate.value) return undefined;
  const family = familyOf(candidate.class);
  for (const guard of guards) {
    if (guard.subject !== 'value' || (guard.test !== 'truthy' && guard.test !== 'nullish')) continue;
    const went = outcome(guard, candidate.value);
    const with_ = observed.find((one) => !one.value && familyOf(one.class) !== family && outcome(guard, one.value) === went);
    if (with_ !== undefined) return { class: candidate.class, tier: 2, line: guard.line, guard: guardText(guard), conflated: with_.class };
  }
  return undefined;
}

/** Where a guard sends a value: `truthy` or `falsy`, `nullish` or `held`, `true` or `false`, or `throws`. */
function outcome(guard: ParameterGuard, value: unknown): string {
  let subject: unknown = value;
  if (guard.subject === 'typeof') subject = typeof value;
  else if (guard.subject === 'length') {
    if (value === null || value === undefined) return 'throws';
    subject = (value as { readonly length?: unknown }).length;
  }
  if (guard.test === 'truthy') return subject ? 'truthy' : 'falsy';
  if (guard.test === 'nullish') return subject === null || subject === undefined ? 'nullish' : 'held';
  return String(compared(subject, guard.operator ?? '', guard.literal == null ? undefined : literalOf(guard.literal)));
}

function compared(a: unknown, operator: string, b: unknown): boolean | undefined {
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
    default: return undefined;
  }
}

function guardText(guard: ParameterGuard): string {
  const subject = guard.subject === 'typeof' ? `typeof ${guard.name}` : guard.subject === 'length' ? `${guard.name}.length` : guard.name;
  if (guard.test === 'compare') return `${subject} ${guard.operator ?? ''} ${guard.literal ?? ''}`.trim();
  if (guard.test === 'nullish') return `${subject} ?? …`;
  return `${subject} as a condition`;
}

function familyOf(kind: string): number {
  return FAMILIES.findIndex((family) => family.includes(kind));
}

function literalOf(literal: string): unknown {
  return literal === 'undefined' ? undefined : JSON.parse(literal);
}

/** A literal as the tap would show it. */
function shownOf(value: unknown): string {
  return typeof value === 'string' ? `'${value}'` : String(value);
}

/** A handed value as the case handed it, where the note says it; a sample of its class where it shows only a ref. */
function valueOf(shown: string): unknown {
  if (shown.startsWith("'")) return shown.slice(1, shown.endsWith("'") ? -1 : undefined).replace(/\\n/g, '\n').replace(/\\r/g, '\r');
  if (/^-?\d+n$/.test(shown)) return BigInt(shown.slice(0, -1));
  // An array's length is shown, and a `.length` guard reads that length.
  const length = /^ref\d+ Array\((\d+)\)$/.exec(shown)?.[1];
  if (length !== undefined) return Array.from({ length: Number(length) });
  const kind = classOf(shown);
  if (FAMILIES[0]!.includes(kind) && shown !== 'NaN') return Number(shown);
  return SAMPLE.has(kind) ? SAMPLE.get(kind) : {};
}
