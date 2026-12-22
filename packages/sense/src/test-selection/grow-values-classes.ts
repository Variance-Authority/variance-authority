// compass: variance-authority.reach
/**
 * The classes of values as the story tap writes them, with a value standing
 * for each sampled class. The Values and States readers use the same classes.
 */

export const FAMILIES: readonly (readonly string[])[] = [
  ['0', 'neg', 'num', 'NaN'],
  ["''", 'str'],
  ['Array(0)', 'Array(1)', 'Array(n)'],
  ['false', 'true'],
  ['0n', 'bigint'],
];
export const NULLISH: readonly string[] = ['undefined', 'null'];

/** The classes of one value: whatever arbitrary spells it, it is the same input. */
export const ONE_VALUE: ReadonlySet<string> = new Set([...NULLISH, 'false', 'true', '0', '0n', 'NaN', "''"]);
/** A value standing for each class no case handed, put to a guard as the case would. */
export const SAMPLE: ReadonlyMap<string, unknown> = new Map<string, unknown>([
  ['0', 0], ['neg', -1], ['num', 1], ['NaN', Number.NaN], ["''", ''], ['str', 'a'], ['Array(0)', []], ['Array(1)', [0]], ['Array(n)', [0, 0]],
  ['false', false], ['true', true], ['0n', 0n], ['bigint', 1n], ['undefined', undefined], ['null', null],
  // A class is a function to `typeof`.
  ['function', Function.prototype], ['class', Function.prototype], ['symbol', Symbol('a')],
]);
/** How long a string the tap clipped is: its first 39 code units, then `…`. */
const CLIPPED = 40;
/** The longest array there is. */
export const LONGEST_ARRAY = 2 ** 32 - 1;
/** An object as a note shows it: the tap's ref, the same wherever the object is handed, and its kind. */
export const REFERENCE = /^(ref\d+) (.+)$/u;

/** A value put to a parameter's guards: a handed one, or a class's sample. */
export interface Candidate {
  readonly class: string;
  readonly value: unknown;
  /**
   * `ref`: the note shows only the object's kind (and an array's length). `clipped`: it shows only a string's start.
   * `ambiguous`: a string whose spelling merges a line break and literal backslash text.
   * `length`: a class that is every string, or every array, of one length.
   */
  readonly partly?: 'ref' | 'clipped' | 'ambiguous' | 'length';
  /** A value a guard compares with, standing for itself where its class is named: what sends the guard its way. */
  readonly compared?: true;
}

/** A handed value put to a parameter's guards, with its note's spelling of it. */
export interface HandedCandidate extends Candidate {
  readonly shown: string;
}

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
  const length = arrayLengthOf(shown);
  if (length !== undefined) return length < 2 ? `Array(${length})` : 'Array(n)';
  if (kind.startsWith('function') || kind.startsWith('async ')) return 'function';
  if (kind.startsWith('class')) return 'class';
  return kind;
}

/** The length of the array a note shows, or nothing where what it shows is no array. */
export function arrayLengthOf(shown: string): number | undefined {
  const length = /^Array\((\d+)\)$/.exec(REFERENCE.exec(shown)?.[2] ?? shown)?.[1];
  return length === undefined ? undefined : Number(length);
}

/** An array of a length that holds no element, so a huge one costs nothing. */
export function sparse(length: number): readonly unknown[] {
  const array: unknown[] = [];
  array.length = length;
  return array;
}

/** The classes of a value that holds no path a note could give: below these the code throws, so no case holds a value at a path there. */
export const THROWS = new Set(NULLISH);

/**
 * The text of a string before its spelling merges a line break and backslash text, or nothing where it never does: the
 * tap spells the first as the second, which it leaves intact.
 */
export function beforeAmbiguity(shown: string): string | undefined {
  const at = shown.startsWith("'") ? shown.search(/\\[nr]/u) : -1;
  return at === -1 ? undefined : shown.slice(1, at);
}

/** A handed value as the case handed it, where the note says it; a sample of its class, said to be known only partly, where it shows only a ref or a string's start. */
export function valueOf(shown: string): Omit<Candidate, 'class'> {
  if (shown.startsWith("'")) {
    const text = shown.slice(1, shown.endsWith("'") ? -1 : undefined).replace(/\\n/g, '\n').replace(/\\r/g, '\r');
    return text.length === CLIPPED && text.endsWith('…') ? { value: text.slice(0, -1), partly: 'clipped' } : { value: text };
  }
  if (/^-?\d+n$/.test(shown)) return { value: BigInt(shown.slice(0, -1)) };
  // An array's length is shown, and a `.length` guard reads that length.
  const length = arrayLengthOf(shown);
  if (length !== undefined) return { value: sparse(Math.min(length, LONGEST_ARRAY)), partly: 'ref' };
  const kind = classOf(shown);
  if (FAMILIES[0]!.includes(kind) && shown !== 'NaN') return { value: Number(shown) };
  const value = SAMPLE.has(kind) ? SAMPLE.get(kind) : {};
  return shown.startsWith('ref') ? { value, partly: 'ref' } : { value };
}
