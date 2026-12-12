// compass: variance-authority.reach
/**
 * What a function's cases handed it, and what none did that one of its guards
 * tells apart: the values section of `variance grow --function`. Each value a
 * story's `handed` note shows is read as a class, and each class no case
 * handed is put to the function's guards (`native/src/region_guards.rs`)
 * beside what was handed. Nothing here reads a file.
 */

import { constants } from 'node:buffer';
import { codeUnitOrder } from '@variance-authority/core/segment';
import { arbitraryOf, classArbitrary } from './grow-arbitraries.js';
import { BINDING, handedOf } from './grow-values-notes.js';

/** One function of a module's text, as the addon reads it: its parameters and the guards it makes of them. */
export interface FunctionGuards {
  /** As the case index carries the function's region: `name\0path\0n`. */
  readonly address: string;
  /** Its parameter bindings, in the order the story tap hands them; none for a generator. */
  readonly parameters: readonly string[];
  readonly guards: readonly ParameterGuard[];
  /** Whether it is a generator, whose calls the story tap hands nothing of. */
  readonly generator: boolean;
}

/** The operators the addon reads a comparison by, with the parameter on its left. */
export type Operator = '===' | '!==' | '==' | '!=' | '<' | '<=' | '>' | '>=';

/** One test of a parameter in a function's text, as the addon reads it. */
export interface ParameterGuard {
  /** The parameter's binding, however it is destructured. */
  readonly name: string;
  /** What is tested: the value, its `typeof`, or its `.length`. */
  readonly subject: 'value' | 'typeof' | 'length' | (string & {});
  /** As a condition, against `undefined` and `null` (`??`, `?.`), against a literal, or by a member read of a path, which throws on either nullish one. */
  readonly test: 'truthy' | 'nullish' | 'compare' | 'member' | (string & {});
  /** A comparison's; a truthiness or nullish test has none. */
  readonly operator?: Operator | null;
  /** For a comparison: the literal compared with, as JSON, or `undefined`. */
  readonly literal?: string | null;
  readonly line: number;
  /** For a local assigned once what a call returned, the call: `split(value)`. Its name is the local's. */
  readonly returned?: string | null;
  /**
   * For a value no parameter holds, a local's or a call's, the key the tap notes it under where the guard reads it:
   * `base@4:9`, `getQueryData@2:15`, by line and column. Its name is the local's, or the call as its text spells it.
   */
  readonly site?: string | null;
  /** For a value no parameter holds, whether it is a local's rather than what a call returned. */
  readonly local?: boolean | null;
  /** For a local, where it is declared, as the resolver binds it: `base@3:7`. One local's guards share it. */
  readonly binding?: string | null;
}

/** A class some case handed a parameter, and how many cases did. */
export interface HandedClass {
  readonly class: string;
  readonly cases: number;
  /** The fast-check arbitrary that generates the class and no other, as source; absent where fast-check has no exact one. */
  readonly arbitrary?: string;
}

/** A class no case handed a parameter that a guard tells apart. */
export interface UnhandedClass {
  /** A class, a compared value as shown, or `length 101`: a string or an array of that length. */
  readonly class: string;
  /** `1`: a guard sends it where nothing handed went. `2`: a guard sends it where a handed falsy value of another family, or the other nullish one, went. */
  readonly tier: 1 | 2;
  /** The first guard, by line, that tells it apart. */
  readonly line: number;
  readonly guard: string;
  /** For tier 2: the handed class the guard conflates it with. */
  readonly conflated?: string;
  /** For `NaN` at a guard that orders a number, where it goes the way a handed number went: it fails the order and its opposite both. */
  readonly unordered?: true;
  /** The fast-check arbitrary that generates the class and no other, as source; absent where fast-check has no exact one. */
  readonly arbitrary?: string;
}

/** One parameter of a function: the classes its cases handed it, and those none handed that a guard tells apart. */
export interface ParameterValues {
  readonly name: string;
  /** Most cases first. */
  readonly handed: readonly HandedClass[];
  /**
   * As `valuesOf` hands them over: the first tier first, then a handed class's family before a compared literal before
   * `undefined` and `null`. The values section shows them in `ranked`'s order instead.
   */
  readonly unhanded: readonly UnhandedClass[];
  /** For a path some case's note read: the cases whose note gave its binding an object and the path nothing, when any did. */
  readonly unnoted?: number;
  /** For a local assigned once what a call returned, the call: its classes are what the call returned. */
  readonly returned?: string;
  /** For a value no parameter holds, the guard site its classes were noted at: `base@4:9`. */
  readonly site?: string;
  /** For a value no parameter holds, whether it is a local's rather than what a call returned. */
  readonly local?: boolean;
  /** For a local, where it is declared: `base@3:7`. Its sites share it, and two locals sharing a name do not. */
  readonly binding?: string;
}

/** What one case's stories say a function was handed: every `handed` note at its stops, and every `returned` note of a value a guard of it read. */
export interface HandedNotes {
  readonly case: string;
  readonly notes: readonly string[];
  /** The story dropped visits or notes, so the function may have been handed more. */
  readonly partial?: boolean;
  /** The case ran in two or more pages, each numbering its objects from one, so a ref names no one object across its notes. */
  readonly pages?: true;
  /** A loop the story folded holds the function at two steps or more, so its notes stand by step, not in the order of its calls. */
  readonly unordered?: true;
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
  ['false', false], ['true', true], ['0n', 0n], ['bigint', 1n], ['undefined', undefined], ['null', null],
  // A class is a function to `typeof`.
  ['function', Function.prototype], ['class', Function.prototype], ['symbol', Symbol('a')],
]);
/** The operators whose outcome on an object or a clipped string depends on what the note does not show of it. */
const CONTENT: ReadonlySet<string> = new Set(['==', '!=', '<', '<=', '>', '>=']);
/** The operators an object or a clipped string is told apart from `undefined` and `null` by, whatever it holds. */
const EQUALITY: ReadonlySet<string> = new Set(['===', '!==', '==', '!=']);
/** Which way a relational guard's literal is crossed: one up for `>` and `<=`, one down for `<` and `>=`. */
const ACROSS: Readonly<Record<string, number>> = { '>': 1, '<=': 1, '<': -1, '>=': -1 };
/** The classes of strings and arrays that have no one length, each sampled at its shortest. */
const OPEN: ReadonlySet<string> = new Set(['str', 'Array(n)']);
/** How long a string the tap clipped is: its first 39 code units, then `…`. */
const CLIPPED = 40;
/** The longest array there is. */
const LONGEST_ARRAY = 2 ** 32 - 1;
/** The class a `typeof` literal names. */
const TYPE_CLASS: Readonly<Record<string, string>> = {
  string: 'str', number: 'num', boolean: 'true', bigint: 'bigint', undefined: 'undefined', object: 'Object', function: 'function', symbol: 'symbol',
};
/** A `returned` note: the guard site, a name, a line and a column, and the value as shown. */
const PASSED = /^returned ([^=,\s]+@\d+:\d+)=(.*)$/su;
/** An object as a note shows it: the tap's ref, the same wherever the object is handed, and its kind. */
export const REFERENCE = /^(ref\d+) (.+)$/u;
/** The classes of a value that holds no path a note could give: below these the code throws, so no case holds a value at a path there. */
export const THROWS = new Set(['undefined', 'null']);

/**
 * The kind of a shown class, which the values section ranks by: its family, `undefined` and `null` as one, else the
 * class itself (`Object`, `function`). Each kind is spelled by one class of it, such as `0` for every number.
 */
export function kindOf(kind: string): string {
  const family = FAMILIES.find((one) => one.includes(kind)) ?? (NULLISH.includes(kind) ? NULLISH : undefined);
  return family === undefined ? kind : family[0]!;
}

/**
 * The class of a value as the tap shows it (`handed n=0, s='text', d=ref1 Object`): `0`, `neg`, `num`, `NaN`; `''`,
 * `str`; `Array(0)`, `Array(1)`, `Array(n)`; `true`, `false`; `undefined`, `null`; an object's kind. The classes no
 * case handed are the rest of each handed class's family, the literals a guard compares with, and the nullish two.
 */
export function classOf(shown: string): string {
  if (shown.startsWith("'")) return shown === "''" ? "''" : 'str';
  if (/^-?\d+n$/.test(shown)) return /^-?0n$/.test(shown) ? '0n' : 'bigint';
  if (shown === 'NaN' || SAMPLE.has(shown)) return shown;
  if (shown.startsWith('Symbol(')) return 'symbol';
  if (/^-?(?:\d|Infinity)/.test(shown) && !Number.isNaN(Number(shown))) {
    const number = Number(shown);
    return number === 0 ? '0' : number < 0 ? 'neg' : 'num';
  }
  const kind = REFERENCE.exec(shown)?.[2] ?? shown;
  const length = /^Array\((\d+)\)$/.exec(kind)?.[1];
  if (length !== undefined) return length === '0' ? 'Array(0)' : length === '1' ? 'Array(1)' : 'Array(n)';
  if (kind.startsWith('function') || kind.startsWith('async ')) return 'function';
  if (kind.startsWith('class')) return 'class';
  return kind;
}

/**
 * Each parameter of a function, then each other name its cases' notes give a value, with what was handed and what
 * was not that a guard tells apart. A path one level below a parameter (`o.constructor`, `key[1]`) follows its
 * parameter, whether a note gave it a value or only a guard tests it. This is the order handed to `ranked`, which
 * gives the order the values section shows.
 */
export function valuesOf(parameters: readonly string[], guards: readonly ParameterGuard[], handed: readonly HandedNotes[]): readonly ParameterValues[] {
  // A value no parameter holds is noted where a guard reads it, `returned base@4:9=ref1 Object`, under its site: one row
  // a site, in the order the guards read them, kept only for a site a guard of the function names.
  const sites = new Map<string, ParameterGuard>();
  for (const guard of guards) if (guard.site != null && !sites.has(guard.site)) sites.set(guard.site, guard);
  const own = guards.filter((guard) => guard.site == null);
  const valuesIn = (note: string): ReadonlyMap<string, string> => {
    if (!note.startsWith('returned ')) return handedOf(note, parameters);
    const passed = PASSED.exec(note);
    // A note cut at the tap's length ends mid-value: its value is not read.
    return passed === null || !sites.has(passed[1]!) || note.endsWith('…') ? new Map() : new Map([[passed[1]!, passed[2]!]]);
  };
  const read = handed.flatMap(({ case: one, notes }) => notes.map((note) => ({ one, values: valuesIn(note) })));
  const shown = new Map<string, Map<string, Set<string>>>();
  for (const { one, values } of read) {
    for (const [name, value] of values) {
      const byValue = shown.get(name) ?? shown.set(name, new Map()).get(name)!;
      (byValue.get(value) ?? byValue.set(value, new Set()).get(value)!).add(one);
    }
  }
  // A path stands under the binding it starts with, its paths in code-unit order; one a guard tests is listed though
  // no note gave it a value, so the gap reads as unnoted rather than as untested.
  const isPath = (name: string): boolean => name !== BINDING.exec(name)?.[0];
  const paths = [...new Set([...shown.keys(), ...own.map((guard) => guard.name)])].filter((name) => !sites.has(name) && isPath(name)).sort(codeUnitOrder);
  // A note that gave a path's binding a value the code reads below and the path nothing could not read it: a getter, a
  // proxy, a page or a cut held it, so what that case held there is not known.
  const unnoted = new Map<string, Set<string>>();
  for (const { one, values } of read) {
    for (const path of paths) {
      const object = values.get(BINDING.exec(path)![0]);
      if (object !== undefined && !THROWS.has(classOf(object)) && !values.has(path)) (unnoted.get(path) ?? unnoted.set(path, new Set()).get(path)!).add(one);
    }
  }
  const under = (name: string): string[] => [name, ...paths.filter((path) => BINDING.exec(path)?.[0] === name)];
  const named = [...new Set([...parameters.flatMap(under), ...[...shown.keys()].filter((name) => !sites.has(name) && !isPath(name)).flatMap(under), ...paths])];
  return [
    ...named.map((name) => parameter(name, shown.get(name) ?? new Map(), own.filter((guard) => guard.name === name), unnoted.get(name)?.size ?? 0)),
    // Each value no parameter holds after what was handed, in the order its guards first read it.
    ...[...sites].map(([site, { name, returned, local, binding }]) => ({
      ...parameter(name, shown.get(site) ?? new Map(), guards.filter((guard) => guard.site === site), 0),
      site,
      ...(local == null ? {} : { local }), ...(returned == null ? {} : { returned }), ...(binding == null ? {} : { binding }),
    })),
  ];
}

/** An arbitrary as a class's field: absent where there is none. */
const given = (arbitrary: string | undefined): { readonly arbitrary?: string } => (arbitrary === undefined ? {} : { arbitrary });

function parameter(name: string, shown: ReadonlyMap<string, ReadonlySet<string>>, guards: readonly ParameterGuard[], unnoted: number): ParameterValues {
  const byClass = new Map<string, Set<string>>();
  for (const [value, cases] of shown) {
    const into = byClass.get(classOf(value)) ?? byClass.set(classOf(value), new Set()).get(classOf(value))!;
    for (const one of cases) into.add(one);
  }
  const handed = [...byClass].map(([kind, cases]) => ({ class: kind, cases: cases.size, ...given(classArbitrary(kind)) }))
    .sort((a, b) => b.cases - a.cases || codeUnitOrder(a.class, b.class));
  // A case whose note could not read the path may have held any class there, so none is named as not handed; with
  // nothing handed there is nothing to tell a class apart from.
  if (unnoted > 0) return { name, handed, unhanded: [], unnoted };
  if (byClass.size === 0) return { name, handed, unhanded: [] };
  const ordered = [...guards].sort((a, b) => a.line - b.line);
  const put = offered([...shown.keys()], ordered);
  const unhanded = put.unhanded.flatMap((candidate) => {
    // A class offered for its length is told apart at a guard that asks for that length.
    const asks = (guard: ParameterGuard): boolean => guard.subject === 'length' && literalsOf(guard).includes(lengthOf(candidate, candidate));
    const ranked = rank(candidate, candidate.partly === 'length' ? ordered.filter(asks) : ordered, put.handed);
    return ranked === undefined ? [] : [{ ...ranked, ...given(arbitraryOf(candidate)) }];
  });
  return { name, handed, unhanded: [...unhanded.filter((one) => one.tier === 1), ...unhanded.filter((one) => one.tier === 2)] };
}

/** A value put to a parameter's guards: a handed one, or a class's sample. */
export interface Candidate {
  readonly class: string;
  readonly value: unknown;
  /**
   * `ref`: the note shows only the object's kind (and an array's length). `clipped`: it shows only a string's start.
   * `length`: a class that is every string, or every array, of one length.
   */
  readonly partly?: 'ref' | 'clipped' | 'length';
  /** A value a guard compares with, standing for itself where its class is named: what sends the guard its way. */
  readonly compared?: true;
}

/** A handed value put to a parameter's guards, with its note's spelling of it. */
export interface HandedCandidate extends Candidate {
  readonly shown: string;
}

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
function literalsOf(guard: ParameterGuard): readonly unknown[] {
  if (guard.test !== 'compare' || guard.literal == null) return [];
  const ordered = orderedAgainst(guard);
  return ordered === undefined ? [literalOf(guard.literal)] : [ordered, ordered + ACROSS[guard.operator!]!];
}

/** The finite number an ordering guard, `<`, `<=`, `>` or `>=`, compares against; none for any other guard. */
function orderedAgainst(guard: ParameterGuard): number | undefined {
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
function lengthOf({ value }: Candidate, { value: like }: Candidate): number | undefined {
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

/** An array of a length that holds no element, so a huge one costs nothing. */
function sparse(length: number): readonly unknown[] {
  const array: unknown[] = [];
  array.length = length;
  return array;
}

/**
 * Where a guard first tells an unhanded class apart: tier 1 where it sends it where no handed value went, and else where it
 * orders a number and the class is `NaN`; tier 2,
 * for a falsy one, where a truthiness, nullish or member guard sends it where a handed falsy value of another family, or the
 * other nullish one, went. None where no guard does: nothing in the code says it matters.
 */
function rank(candidate: Candidate, guards: readonly ParameterGuard[], observed: readonly Candidate[]): UnhandedClass | undefined {
  let unordered: ParameterGuard | undefined;
  for (const guard of guards) {
    const went = new Set(observed.map((one) => outcome(guard, one)));
    // A guard the notes do not show a handed value's way through tells nothing apart from it.
    if (went.has('unknown')) continue;
    if (!went.has(outcome(guard, candidate))) return { class: candidate.class, tier: 1, line: guard.line, guard: guardText(guard) };
    if (unordered === undefined && ordersNaN(guard, candidate)) unordered = guard;
  }
  // Only where no guard sends it where no handed value went: one that does says more of it than that it is unordered.
  if (unordered !== undefined) return { class: candidate.class, tier: 1, line: unordered.line, guard: guardText(unordered), unordered: true };
  if (candidate.value) return undefined;
  for (const guard of guards) {
    if (guard.subject !== 'value' || !CONFLATING.has(guard.test)) continue;
    const went = outcome(guard, candidate);
    const with_ = observed.find((one) => !one.value && !kin(one.class, candidate.class) && outcome(guard, one) === went);
    if (with_ !== undefined) return { class: candidate.class, tier: 2, line: guard.line, guard: guardText(guard), conflated: with_.class };
  }
  return undefined;
}

/**
 * Whether a guard orders a number against a finite numeric literal and the candidate is `NaN`, which fails the compare and its
 * complement both: wherever it goes, it does not go there for the reason a handed number did.
 */
function ordersNaN(guard: ParameterGuard, { value }: Candidate): boolean {
  return Number.isNaN(value) && guard.subject === 'value' && orderedAgainst(guard) !== undefined;
}

/** The tests that can send a falsy value the way of one of another family, which tier 2 ranks by. */
const CONFLATING = new Set(['truthy', 'nullish', 'member']);

/** Whether two classes are of one family; `undefined` and `null` are of none, so each is told apart from the other. */
function kin(a: string, b: string): boolean {
  return FAMILIES.some((one) => one.includes(a)) && kindOf(a) === kindOf(b);
}

/** Where a guard sends a value: `truthy` or `falsy`, `nullish` or `held`, `true` or `false`, `throws`, or `unknown` where the note does not show it. */
export function outcome(guard: ParameterGuard, { value, partly }: Candidate): string {
  let subject: unknown = value;
  if (guard.subject === 'typeof') subject = typeof value;
  else if (guard.subject === 'length') {
    if (value === null || value === undefined) return 'throws';
    if ((partly === 'ref' && !Array.isArray(value)) || (partly === 'clipped' && guard.test === 'compare')) return 'unknown';
    subject = (value as { readonly length?: unknown }).length;
  } else if (partly === 'length' && typeof value === 'string' && EQUALITY.has(guard.operator ?? '')) {
    // Most strings of a length equal no one literal, and the literal is a candidate of its own.
    return String(guard.operator!.startsWith('!'));
  } else if (partly !== undefined && guard.test === 'compare' && !nullishEquality(guard) && (partly === 'clipped' || CONTENT.has(guard.operator ?? ''))) return 'unknown';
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

function compared(a: unknown, operator: Operator, b: unknown): boolean {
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
  if (guard.test === 'nullish') return `${subject} ?? …`;
  if (guard.test === 'member') return `a member of ${subject}`;
  return `${subject} as a condition`;
}

function literalOf(literal: string): unknown {
  return literal === 'undefined' ? undefined : JSON.parse(literal);
}

/** A literal as the tap would show it. */
function shownOf(value: unknown): string {
  return typeof value === 'string' ? `'${value}'` : String(value);
}

/** A handed value as the case handed it, where the note says it; a sample of its class, said to be known only partly, where it shows only a ref or a string's start. */
export function valueOf(shown: string): Omit<Candidate, 'class'> {
  if (shown.startsWith("'")) {
    const text = shown.slice(1, shown.endsWith("'") ? -1 : undefined).replace(/\\n/g, '\n').replace(/\\r/g, '\r');
    return text.length === CLIPPED && text.endsWith('…') ? { value: text.slice(0, -1), partly: 'clipped' } : { value: text };
  }
  if (/^-?\d+n$/.test(shown)) return { value: BigInt(shown.slice(0, -1)) };
  // An array's length is shown, and a `.length` guard reads that length.
  const length = /^Array\((\d+)\)$/.exec(REFERENCE.exec(shown)?.[2] ?? '')?.[1];
  if (length !== undefined) return { value: sparse(Math.min(Number(length), LONGEST_ARRAY)), partly: 'ref' };
  const kind = classOf(shown);
  if (FAMILIES[0]!.includes(kind) && shown !== 'NaN') return { value: Number(shown) };
  const value = SAMPLE.has(kind) ? SAMPLE.get(kind) : {};
  return shown.startsWith('ref') ? { value, partly: 'ref' } : { value };
}
