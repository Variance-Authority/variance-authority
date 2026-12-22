// compass: variance-authority.reach
/**
 * The parts of a function's tests that no value its cases handed needed: a
 * member of a list, a piece of a pattern, a step that shapes the value first,
 * or a prefix every yes shares with one string. Each test the addon reads
 * whole (`native/src/region_parts.rs`) is asked again without the part, on
 * every value a story noted. A part whose absence changes no answer is told
 * only with an input computed from the source that would change one, so a part
 * nothing could tell is not. A row says what the noted values leave open,
 * never that the code is wrong, and shows no value a case handed.
 */

import { literalOf } from './grow-values-outcome.js';
import { ambiguous, classOf, THROWS, valueOf } from './grow-values-classes.js';
import { BINDING, handedOf } from './grow-values-notes.js';
import type { HandedNotes } from './grow-values.js';

/** What shapes a parameter's value before a test reads it. */
export interface ChainStep {
  readonly op: string;
  /** The separator or the fallback, as JSON. */
  readonly literal?: string | null;
  readonly spelled: string;
  readonly line: number;
  readonly column: number;
  /** Whether what it gives is also read outside the tests, which then do not say all it is for. */
  readonly elsewhere: boolean;
}

/** One optional piece or alternative of a pattern, with the pattern as it reads without it. */
export interface PatternPart {
  readonly spelled: string;
  readonly without: string;
  /** The shortest string through it, where one can be spelled. */
  readonly sample?: string | null;
  /** The part this one stands inside, by its place in the list. */
  readonly inside?: number | null;
}

/** One test of a parameter that the addon read whole. */
export interface ParameterTest {
  /** The parameter, or a path one level below it, as the story names it. */
  readonly name: string;
  readonly steps: readonly ChainStep[];
  /** `member`, `matches`, `startsWith`, `endsWith`, `includes` or `equals`. */
  readonly kind: string;
  readonly spelled: string;
  readonly line: number;
  /** A list's members, each as JSON. */
  readonly members?: readonly string[] | null;
  readonly literal?: string | null;
  readonly pattern?: { readonly source: string; readonly flags: string; readonly sample?: string | null; readonly parts: readonly PatternPart[] } | null;
}

/** What no noted value needed of one test, or of one step several tests read through. */
export interface UnneededParts {
  /** The parameter, or the path below it, that is tested. */
  readonly name: string;
  readonly line: number;
  /** The test, or the shared step, as the source spells it. */
  readonly spelled: string;
  /** Each part whose absence, alone, changes no answer on a noted value. */
  readonly unneeded: readonly string[];
  /** For each of them an input, computed from the source and handed by no case, that it does change the answer of. */
  readonly computed: readonly string[];
  /** Every noted value the test said yes to is one value: another it would say yes to, computed. */
  readonly secondYes?: string;
  /** How many times a story noted the value cut short, or as a reference. */
  readonly unreadable: number;
}

/** A value, or the name of the error its steps threw. */
type Arrived = { readonly value: unknown } | { readonly threw: string };
type Asked = (value: unknown) => boolean;

/** The rows of each test in `tests`, in line order, on the values `handed` notes of its name. */
export function partsOf(parameters: readonly string[], tests: readonly ParameterTest[], handed: readonly HandedNotes[]): readonly UnneededParts[] {
  const rows: UnneededParts[] = [];
  const noted = handed.flatMap(({ notes }) => notes.filter((note) => note.startsWith('handed '))).map((note) => handedOf(note, parameters));
  for (const name of new Set(tests.map((test) => test.name))) {
    const all = tests.filter((test) => test.name === name);
    const own = all.filter(builds);
    const { values, unreadable } = readable(name, noted);
    if (values.length === 0) continue;
    // A step a test that cannot be asked reads through is needed by it, for all the others can say.
    const kept = new Set(all.flatMap((test) => (own.includes(test) ? [] : test.steps.map(site))));
    const dropped = new Map(own.flatMap(({ steps }) => steps.filter((step) => droppable(step) && !kept.has(site(step))).map((step) => [site(step), step])));
    const inputs = literalInputs(own);
    const steps = [...dropped].flatMap(([at, step]) => {
      const through = own.filter((test) => test.steps.some((one) => site(one) === at));
      const input = unneededStep(at, through, inputs, values);
      return input === undefined ? [] : [{ step, test: through.length === 1 ? through[0] : undefined, input }];
    });
    for (const { step, test, input } of steps) {
      if (test === undefined) rows.push({ name, line: step.line, spelled: step.spelled, unneeded: [step.spelled], computed: [quoted(input)], unreadable });
    }
    for (const test of own) {
      const arrived = values.map((value) => arrive(test.steps, value));
      const parts = [
        ...unneededMembers(test, arrived),
        ...unneededPieces(test, arrived),
        ...steps.filter((one) => one.test === test).map(({ step, input }) => ({ spelled: step.spelled, input })),
      ];
      const second = parts.length === 0 ? secondYes(test, arrived) : undefined;
      if (parts.length === 0 && second === undefined) continue;
      rows.push({
        name,
        line: test.line,
        spelled: test.spelled,
        unneeded: parts.map((part) => part.spelled),
        computed: [...new Set(parts.map((part) => quoted(part.input)))],
        ...(second === undefined ? {} : { secondYes: quoted(second) }),
        unreadable,
      });
    }
  }
  return rows.sort((left, right) => left.line - right.line);
}

/**
 * The distinct values the notes show whole of a name, and how many notes show it cut short, ambiguously, as a
 * reference or not at all. A path below `undefined` or `null` is none of these: no value was there to note.
 */
function readable(name: string, noted: readonly ReadonlyMap<string, string>[]): { readonly values: readonly unknown[]; readonly unreadable: number } {
  const values = new Map<string, unknown>();
  let unreadable = 0;
  for (const note of noted) {
    const shown = note.get(name), object = note.get(BINDING.exec(name)![0]);
    if (shown === undefined && object !== undefined && THROWS.has(classOf(object))) continue;
    const read = shown === undefined || ambiguous(shown) ? undefined : valueOf(shown);
    if (read === undefined || read.partly !== undefined) unreadable += 1;
    else values.set(shown!, read.value);
  }
  return { values: [...values.values()], unreadable };
}

const SHAPES: Readonly<Record<string, (value: string) => string>> = {
  toLowerCase: (value) => value.toLowerCase(),
  toUpperCase: (value) => value.toUpperCase(),
  trim: (value) => value.trim(),
  trimStart: (value) => value.trimStart(),
  trimEnd: (value) => value.trimEnd(),
};

/** Whether a test can be asked without the step: a default has no such reading, and what else reads the step's value may need it. */
const droppable = ({ op, elsewhere }: ChainStep): boolean => !elsewhere && (op === 'first' || Object.hasOwn(SHAPES, op));

const site = (step: ChainStep): string => `${step.line}:${step.column}`;

/** The value as the test reads it, `without` naming the site of a step left out. */
function arrive(steps: readonly ChainStep[], handed: unknown, without?: string): Arrived {
  let value = handed;
  try {
    for (const step of steps) if (site(step) !== without) value = shape(step, value);
    return { value };
  } catch (error) {
    return { threw: (error as Error).name };
  }
}

function shape({ op, literal }: ChainStep, value: unknown): unknown {
  if (op === 'or') return value || literalOf(literal!);
  if (op === 'coalesce') return value ?? literalOf(literal!);
  if (op === 'first') return (value as string).split(literalOf(literal!) as string)[0];
  return SHAPES[op]!(value as string);
}

/** The test's own question, of a value its steps have shaped. */
function question({ kind, members, literal, pattern }: ParameterTest): Asked {
  if (kind === 'member') {
    const listed = new Set(members!.map(literalOf));
    return (value) => listed.has(value);
  }
  if (kind === 'matches') return matching(pattern!.source, pattern!.flags);
  const against = literalOf(literal!) as string;
  if (kind === 'startsWith') return (value) => (value as string).startsWith(against);
  if (kind === 'endsWith') return (value) => (value as string).endsWith(against);
  if (kind === 'includes') return (value) => (value as string).includes(against);
  return (value) => value === against;
}

/** Whether this engine builds every pattern of a test; the addon's parser may know a syntax the engine does not. */
function builds({ pattern }: ParameterTest): boolean {
  try {
    if (pattern != null) for (const source of [pattern.source, ...pattern.parts.map(({ without }) => without)]) matching(source, pattern.flags);
    return true;
  } catch {
    return false;
  }
}

function matching(source: string, flags: string): Asked {
  const pattern = new RegExp(source, flags);
  return (value) => pattern.test(value as string);
}

/** What the test comes to: its answer, or the name of the error it or a step before it throws. */
function answer(asked: Asked, arrived: Arrived): boolean | string {
  if ('threw' in arrived) return arrived.threw;
  try {
    return asked(arrived.value);
  } catch (error) {
    return (error as Error).name;
  }
}

/** A string and the other cases of its letters, the inputs a list or a step may tell apart. */
const cased = (text: string): readonly string[] => [text, text.toLowerCase(), text.toUpperCase()];

/** The members no noted value is, each with an input the list says yes to for that member alone. */
function unneededMembers(test: ParameterTest, arrived: readonly Arrived[]): readonly { spelled: string; input: unknown }[] {
  if (test.kind !== 'member') return [];
  const members = test.members!.map(literalOf);
  const seen = new Set(arrived.flatMap((one) => ('threw' in one ? [] : [one.value])));
  return [...new Set(members)].filter((member) => !seen.has(member)).flatMap((member) => {
    const inputs = (typeof member === 'string' ? cased(member) : [member]).filter((one) => {
      const reached = arrive(test.steps, one);
      return !('threw' in reached) && new Set([reached.value]).has(member);
    });
    return inputs.slice(0, 1).map((input) => ({ spelled: quoted(member), input }));
  });
}

/** The pieces of a pattern no noted value needs, the outermost of those that stand inside one another. */
function unneededPieces(test: ParameterTest, arrived: readonly Arrived[]): readonly { spelled: string; input: string }[] {
  if (test.kind !== 'matches') return [];
  const { flags, parts } = test.pattern!;
  const whole = question(test);
  const answers = arrived.map((one) => answer(whole, one));
  // Where nothing matched, no piece of the pattern has been asked for yet.
  if (!answers.includes(true)) return [];
  const told = new Set<number>();
  return parts.flatMap((part, index) => {
    if (part.inside != null && told.has(part.inside)) {
      told.add(index);
      return [];
    }
    const without = matching(part.without, flags);
    const input = part.sample;
    if (input == null || arrived.some((one, at) => answer(without, one) !== answers[at])) return [];
    const reached = arrive(test.steps, input);
    if (answer(whole, reached) === answer(without, reached)) return [];
    told.add(index);
    return [{ spelled: part.spelled, input }];
  });
}

/** An input `tests` answer otherwise without the step at `at`, where they answer every noted value the same. */
function unneededStep(at: string, tests: readonly ParameterTest[], inputs: readonly string[], values: readonly unknown[]): string | undefined {
  const asked = tests.map((test) => ({ test, asks: question(test) }));
  const tells = (value: unknown): boolean => asked.some(({ test, asks }) => answer(asks, arrive(test.steps, value)) !== answer(asks, arrive(test.steps, value, at)));
  return values.some(tells) ? undefined : inputs.find(tells);
}

/** The strings the tests of one name are about, as a step would have to shape them. */
function literalInputs(tests: readonly ParameterTest[]): readonly string[] {
  const separators = tests.flatMap((test) => test.steps.filter((step) => step.op === 'first').map((step) => literalOf(step.literal!) as string));
  const texts = tests.flatMap((test): readonly unknown[] => {
    if (test.kind === 'member') return test.members!.map(literalOf);
    if (test.kind === 'matches') return [test.pattern!.sample];
    const literal = literalOf(test.literal!) as string;
    return test.kind === 'equals' ? [literal] : [literal, test.kind === 'endsWith' ? `x${literal}` : `${literal}x`];
  }).filter((one): one is string => typeof one === 'string');
  return [...new Set(texts.flatMap((text) => [...cased(text), ` ${text} `, ` ${text}`, `${text} `, ...separators.map((separator) => `${text}${separator}x`)]))];
}

/** Another string the test says yes to, where every noted value it said yes to is one string. */
function secondYes(test: ParameterTest, arrived: readonly Arrived[]): string | undefined {
  if (test.kind === 'member' || test.kind === 'equals') return undefined;
  const asks = question(test);
  const said = new Set(arrived.flatMap((one) => ('threw' in one || answer(asks, one) !== true ? [] : [one.value])));
  if (said.size !== 1) return undefined;
  const literal = test.kind === 'matches' ? test.pattern!.sample ?? undefined : literalOf(test.literal!) as string;
  if (literal === undefined) return undefined;
  const longer = test.kind === 'matches' ? [] : [test.kind === 'startsWith' ? `${literal}x` : test.kind === 'endsWith' ? `x${literal}` : `x${literal}x`];
  return [...longer, literal].find((one) => {
    const reached = arrive(test.steps, one);
    return !('threw' in reached) && !said.has(reached.value) && answer(asks, reached) === true;
  });
}

/** A value as source spells it, a string in single quotes with its control characters escaped. */
function quoted(value: unknown): string {
  if (typeof value !== 'string') return String(value);
  return `'${JSON.stringify(value).slice(1, -1).replace(/\\"/g, '"').replace(/'/g, "\\'")}'`;
}
