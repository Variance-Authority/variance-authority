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
import {
  classOf, FAMILIES, kindOf, LONGEST_ARRAY, NULLISH, SAMPLE, sparse, valueOf, type Candidate, type HandedCandidate,
} from './grow-values-classes.js';
import { BINDING, handedOf } from './grow-values-notes.js';
import { EQUALITY, compared, guardText, literalOf, outcome } from './grow-values-outcome.js';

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
  /**
   * As a condition, against `undefined` and `null` (`??`, `?.`), against a literal, by a member read of a path, which
   * throws on either nullish one, or, as `bound`, a length ordered against what no literal spells, which varies by case.
   */
  readonly test: 'truthy' | 'nullish' | 'compare' | 'member' | 'bound' | (string & {});
  /** A comparison's; a truthiness or nullish test has none. */
  readonly operator?: Operator | null;
  /** For a comparison: the literal compared with, as JSON, or `undefined`. */
  readonly literal?: string | null;
  /** For a `bound` test, the comparison as its text reads, with the length on its left: `second.length - 1 <= index`. */
  readonly spelled?: string | null;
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

interface TestPlace {
  readonly file: string;
  readonly hops: number;
}

interface ClassPlace {
  readonly nearest?: TestPlace;
  /** A nearer file covers the guard line and its recorded inputs would take a different outcome. */
  readonly farther?: TestPlace & { readonly line: number };
  /** A nearer file calls the function and none covers the guard line. */
  readonly noNearer?: number;
  /** Missing evidence precludes a locality claim. */
  readonly reachUnknown?: true;
}

/** A class some case handed a parameter, and how many cases did. */
export interface HandedClass extends ClassPlace {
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
  /** For the empty length at a guard that orders a length against a bound that varies by case: whatever the bound, it is the length no other is below. */
  readonly empty?: true;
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
  /** The directory of its story, when available. */
  readonly from?: string;
  /** The recording cycle the story belongs to, when it is known. */
  readonly storyRun?: string;
  /** Whether the case stopped. */
  readonly stopped?: true;
  /** Whether retention may have dropped readings. */
  readonly retentionReached?: true;
  readonly notes: readonly string[];
  /** The story dropped visits or notes, so the function may have been handed more. */
  readonly partial?: boolean;
  /** The case ran in two or more pages, each numbering its objects from one, so a ref names no one object across its notes. */
  readonly pages?: true;
  /** A loop the story folded holds the function at two steps or more, so its notes stand by step, not in the order of its calls. */
  readonly unordered?: true;
}

export type StoryNote = Omit<HandedNotes, 'notes'> & { readonly notes: readonly string[] | undefined };

export interface LocatedCase {
  readonly file: string;
  readonly key: string;
  readonly stopped: boolean;
  readonly storyKey?: string;
  readonly hops?: number;
}

/** Recorded callers and stories for one function, with case reach at a guard line when measured. */
export interface FunctionHops {
  readonly callers: readonly LocatedCase[];
  readonly ambiguous: ReadonlySet<string>;
  readonly guard: (line: number) => readonly LocatedCase[] | undefined;
  readonly stories: ReadonlyMap<string, readonly StoryNote[]>;
  readonly storyKeys: ReadonlyMap<StoryNote, string>;
}

/** Which way a relational guard's literal is crossed: one up for `>` and `<=`, one down for `<` and `>=`. */
const ACROSS: Readonly<Record<string, number>> = { '>': 1, '<=': 1, '<': -1, '>=': -1 };
/** The classes of strings and arrays that have no one length, each sampled at its shortest. */
const OPEN: ReadonlySet<string> = new Set(['str', 'Array(n)']);
/** The class a `typeof` literal names. */
const TYPE_CLASS: Readonly<Record<string, string>> = {
  string: 'str', number: 'num', boolean: 'true', bigint: 'bigint', undefined: 'undefined', object: 'Object', function: 'function', symbol: 'symbol',
};
/** A `returned` note: the guard site, a name, a line and a column, and the value as shown. */
const PASSED = /^returned ([^=,\s]+@\d+:\d+)=(.*)$/su;
/** The classes of a value that holds no path a note could give: below these the code throws, so no case holds a value at a path there. */
export const THROWS = new Set(['undefined', 'null']);

/**
 * Each parameter of a function, then each other name its cases' notes give a value, with what was handed and what
 * was not that a guard tells apart. A path one level below a parameter (`o.constructor`, `key[1]`) follows its
 * parameter, whether a note gave it a value or only a guard tests it. This is the order handed to `ranked`, which
 * gives the order the values section shows.
 */
export function valuesOf(
  parameters: readonly string[],
  guards: readonly ParameterGuard[],
  handed: readonly HandedNotes[],
  reach?: FunctionHops,
): readonly ParameterValues[] {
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
  const read = handed.flatMap((one) => one.notes.map((note) => ({ one, values: valuesIn(note) })));
  const shown = new Map<string, Map<string, Set<HandedNotes>>>();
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
  const omitted = new Map<string, Set<HandedNotes>>();
  for (const { one, values } of read) {
    for (const path of paths) {
      const object = values.get(BINDING.exec(path)![0]);
      if (object !== undefined && !THROWS.has(classOf(object)) && !values.has(path)) (omitted.get(path) ?? omitted.set(path, new Set()).get(path)!).add(one);
    }
  }
  const under = (name: string): string[] => [name, ...paths.filter((path) => BINDING.exec(path)?.[0] === name)];
  const named = [...new Set([...parameters.flatMap(under), ...[...shown.keys()].filter((name) => !sites.has(name) && !isPath(name)).flatMap(under), ...paths])];
  return [
    ...named.map((name) => parameter(name, shown.get(name) ?? new Map(), own.filter((guard) => guard.name === name), omitted.get(name), reach)),
    // Each value no parameter holds after what was handed, in the order its guards first read it.
    ...[...sites].map(([site, { name, returned, local, binding }]) => ({
      ...parameter(name, shown.get(site) ?? new Map(), guards.filter((guard) => guard.site === site), undefined),
      site,
      ...(local == null ? {} : { local }), ...(returned == null ? {} : { returned }), ...(binding == null ? {} : { binding }),
    })),
  ];
}

/** An arbitrary as a class's field: absent where there is none. */
const given = (arbitrary: string | undefined): { readonly arbitrary?: string } => (arbitrary === undefined ? {} : { arbitrary });

function parameter(
  name: string,
  shown: ReadonlyMap<string, ReadonlySet<HandedNotes>>,
  guards: readonly ParameterGuard[],
  omitted: ReadonlySet<HandedNotes> | undefined,
  reach?: FunctionHops,
): ParameterValues {
  const byClass = new Map<string, Set<string>>();
  for (const [value, cases] of shown) {
    const kind = classOf(value);
    const into = byClass.get(kind) ?? byClass.set(kind, new Set()).get(kind)!;
    for (const one of cases) into.add(one.case);
  }
  const ordered = [...guards].sort((a, b) => a.line - b.line);
  const put = offered([...shown.keys()], ordered);
  const places = classPlaces(reach, shown, put.handed, ordered, omitted);
  const handed = [...byClass].map(([kind, cases]) => ({ class: kind, cases: cases.size, ...given(classArbitrary(kind)), ...places?.get(kind) }))
    .sort((a, b) => b.cases - a.cases || codeUnitOrder(a.class, b.class));
  // A case whose note could not read the path may have held any class there, so none is named as not handed.
  if (omitted !== undefined) return { name, handed, unhanded: [], unnoted: new Set([...omitted].map(({ case: one }) => one)).size };
  const unhanded = put.unhanded.flatMap((candidate) => {
    // A class offered for its length is told apart at a guard that asks for that length.
    const asks = (guard: ParameterGuard): boolean => guard.subject === 'length' && literalsOf(guard).includes(lengthOf(candidate, candidate));
    const ranked = rank(candidate, candidate.partly === 'length' ? ordered.filter(asks) : ordered, put.handed);
    return ranked === undefined ? [] : [{ ...ranked, ...given(arbitraryOf(candidate)) }];
  });
  return { name, handed, unhanded: [...unhanded.filter((one) => one.tier === 1), ...unhanded.filter((one) => one.tier === 2)] };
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

/**
 * Where a guard first tells an unhanded class apart: tier 1 where it sends it where no handed value went, and else where it
 * orders a number and the class is `NaN`, or where it orders a length against a bound that varies and the class is empty; tier 2,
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
  // Only where no guard sends it where no handed value went: one that does says more of it than that it is unordered or empty.
  if (unordered !== undefined) return { class: candidate.class, tier: 1, line: unordered.line, guard: guardText(unordered), unordered: true };
  const bound = guards.find((guard) => emptyAtBound(guard, candidate));
  if (bound !== undefined) return { class: candidate.class, tier: 1, line: bound.line, guard: guardText(bound), empty: true };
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

/** Whether a guard orders a length against a bound no literal spells and the candidate is an empty string or array. */
function emptyAtBound(guard: ParameterGuard, { value }: Candidate): boolean {
  return guard.test === 'bound' && (value === '' || (Array.isArray(value) && value.length === 0));
}

/** The tests that can send a falsy value the way of one of another family, which tier 2 ranks by. */
const CONFLATING = new Set(['truthy', 'nullish', 'member']);

/** Whether two classes are of one family; `undefined` and `null` are of none, so each is told apart from the other. */
function kin(a: string, b: string): boolean {
  return FAMILIES.some((one) => one.includes(a)) && kindOf(a) === kindOf(b);
}

/** A literal as the tap would show it. */
function shownOf(value: unknown): string {
  return typeof value === 'string' ? `'${value}'` : String(value);
}

/** A known shared guard outcome settles the comparison even if other outcomes are unknown. */
function compareOutcomes(guard: ParameterGuard, handed: readonly HandedCandidate[], closer: readonly HandedCandidate[]): 'matching' | 'different' | 'unknown' {
  // The tap spells a line break as backslash text and leaves a literal backslash intact.
  const wayOf = (one: HandedCandidate): string => outcome(guard,
    one.shown.startsWith("'") && /\\[nr]/u.test(one.shown) ? { ...one, partly: 'ambiguous' } : one);
  const near = new Set(closer.map(wayOf)), given = handed.map(wayOf);
  if (given.some((way) => way !== 'unknown' && near.has(way))) return 'matching';
  return near.size === 0 || near.has('unknown') || given.includes('unknown') ? 'unknown' : 'different';
}

function nearestFor(cases: readonly LocatedCase[]): ClassPlace['nearest'] {
  return cases.flatMap(({ file, hops }) => hops === undefined ? [] : [{ file, hops }])
    .sort((left, right) => left.hops - right.hops || codeUnitOrder(left.file, right.file))[0];
}

/** The nearest measured handing file per class, with farther-only reach when every nearer case can be read. */
function classPlaces(
  reach: FunctionHops | undefined,
  shown: ReadonlyMap<string, ReadonlySet<HandedNotes>>,
  handed: readonly HandedCandidate[],
  guards: readonly ParameterGuard[],
  omitted: ReadonlySet<StoryNote> | undefined,
): ReadonlyMap<string, ClassPlace> | undefined {
  if (reach === undefined) return undefined;
  const values = new Map<string, HandedCandidate[]>();
  const notes = new Map<string, Set<StoryNote>>();
  const classes = new Set<string>();
  for (const candidate of handed) {
    classes.add(candidate.class);
    for (const note of shown.get(candidate.shown) ?? []) {
      const key = reach.storyKeys.get(note);
      if (key === undefined) continue;
      (values.get(key) ?? values.set(key, []).get(key)!).push(candidate);
      (notes.get(key) ?? notes.set(key, new Set()).get(key)!).add(note);
    }
  }
  const seen = ({ storyKey }: LocatedCase): readonly HandedCandidate[] => storyKey === undefined ? [] : values.get(storyKey) ?? [];
  const whole = ({ key, stopped, hops, storyKey }: LocatedCase): boolean => {
    if (storyKey === undefined) return false;
    const stories = reach.stories.get(storyKey);
    const read = notes.get(storyKey);
    return hops !== undefined && !stopped && !reach.ambiguous.has(key) && stories !== undefined
      && stories.every((story) => story.notes !== undefined && !story.partial && story.stopped !== true && story.retentionReached !== true
        && !story.notes.some((note) => note.endsWith('…')) && read?.has(story) && !omitted?.has(story));
  };
  const places = new Map<string, ClassPlace>();
  for (const kind of classes) {
    const sources = reach.callers.filter((one) => !reach.ambiguous.has(one.key) && seen(one).some((sample) => sample.class === kind));
    const nearest = nearestFor(sources);
    if (nearest === undefined) {
      places.set(kind, { reachUnknown: true });
      continue;
    }
    const samples = sources.flatMap(seen).filter((sample) => sample.class === kind);
    const possible = reach.callers.filter(({ hops }) => hops === undefined || hops < nearest.hops);
    places.set(kind, { nearest });
    if (guards.length === 0 || possible.length === 0) continue;
    if (!possible.every(whole)) {
      places.set(kind, { nearest, reachUnknown: true });
      continue;
    }
    let noNearer: number | undefined;
    for (const guard of guards) {
      const nearer = reach.guard(guard.line)?.filter(({ hops }) => hops === undefined || hops < nearest.hops);
      if (nearer === undefined || !nearer.every(whole)) {
        places.set(kind, { nearest, reachUnknown: true });
        continue;
      }
      if (nearer.length === 0) {
        noNearer ??= guard.line;
        continue;
      }
      const closest = nearestFor(nearer)!;
      const comparison = compareOutcomes(guard, samples, nearer.filter(({ file }) => file === closest.file).flatMap(seen));
      if (comparison === 'unknown') places.set(kind, { nearest, reachUnknown: true });
      if (comparison === 'different') {
        places.set(kind, { nearest, farther: { ...closest, line: guard.line } });
        break;
      }
    }
    const placed = places.get(kind)!;
    if (noNearer !== undefined && placed.farther === undefined && placed.reachUnknown === undefined) places.set(kind, { nearest, noNearer });
  }
  return places;
}
