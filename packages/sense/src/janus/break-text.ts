// compass: variance-authority.reach
/**
 * The text of one file with one region broken in the extreme: a function
 * returns nothing or throws, a branch is skipped or taken always, a
 * continuation or handler is skipped. Or the file with many such breaks, each
 * behind a switch that turns it on, for a run that repeats a case once per break.
 */

import { parseSync } from 'oxc-parser';

/** One way a region is broken. */
export type BreakOperator = 'returnsNothing' | 'throws' | 'skipped' | 'alwaysTaken';

/** The span of the file a region cuts out, as the instrumenter's block holds it. */
export interface BrokenSpan {
  readonly kind: string;
  readonly start: number;
  readonly end: number;
  /** A branch's: the span of its `if`'s condition, and the value of it that takes the branch. */
  readonly guard?: { readonly start: number; readonly end: number; readonly taken: boolean };
}

/**
 * Where the body of the function that ends at `end` begins, and whether it is
 * a block: a function's span runs from its parameters to the end of its body,
 * so what lies before the body, its parameters and an arrow, stays as written.
 */
function bodyOf(program: unknown, start: number, end: number): { start: number; block: boolean; directives?: number } | undefined {
  return firstNode(program, (node) => {
    const { body } = node as { body?: { type?: string; start: number; end: number; body?: readonly { directive?: unknown; end: number }[] } };
    if (body?.end !== end || body.start < start || !('params' in node)) return undefined;
    const block = body.type === 'BlockStatement';
    // A directive, such as `'use strict'`, is one only before every other statement.
    const statements = block ? body.body ?? [] : [];
    const prologue = statements.findIndex(({ directive }) => typeof directive !== 'string');
    const last = (prologue === -1 ? statements : statements.slice(0, prologue)).at(-1);
    return { start: body.start, block, ...(last === undefined ? {} : { directives: last.end }) };
  });
}

/** What `found` answers for the first node of the parsed program it answers for, depth first. */
function firstNode<T>(program: unknown, found: (node: object) => T | undefined): T | undefined {
  const stack: unknown[] = [program];
  while (stack.length > 0) {
    const node = stack.pop();
    if (node === null || typeof node !== 'object') continue;
    if (Array.isArray(node)) {
      stack.push(...node);
      continue;
    }
    const answer = found(node);
    if (answer !== undefined) return answer;
    stack.push(...Object.values(node));
  }
  return undefined;
}

/**
 * What a function's span is replaced with: its parameters as they were, so its
 * length and defaults stand, then a body that is empty or throws. A branch,
 * continuation or handler is skipped with an empty block or a statement. Each
 * carries the span's newlines, inside its brackets where it has them, so every
 * line after the span stands where the recording placed it.
 */
const emptied = (source: string, path: string, { kind, start, end }: BrokenSpan, operator: BreakOperator, thrown: string, newlines: string): string | undefined => {
  if (kind !== 'function') return source[start] === '{' ? `{${newlines}}` : `;${newlines}`;
  const body = bodyOf(parseSync(path, source).program, start, end);
  if (body === undefined) return undefined;
  const head = source.slice(start, body.start);
  const rest = newlines.slice(head.split('\n').length - 1);
  // A JSON string is a JavaScript string literal, whatever the message holds.
  const throws = `throw new Error(${JSON.stringify(thrown)});`;
  if (operator === 'throws') return body.block ? `${head}{ ${throws}${rest}}` : `${head}(${rest}(() => { ${throws} })())`;
  return body.block ? `${head}{${rest}}` : `${head}(${rest}undefined)`;
};

/**
 * The file's text with the span broken by `operator`, a function broken to
 * throw throwing `thrown`, or why it cannot be. The
 * text parses, has as many lines as the file, and differs from it only inside
 * the span; a branch taken always differs only in the condition that guards it.
 */
export function breakText(path: string, source: string, span: BrokenSpan, operator: BreakOperator, thrown: string): { text: string } | { reason: string } {
  const text = operator === 'alwaysTaken' ? taken(source, span) : spanBroken(path, source, span, operator, thrown);
  if ('reason' in text) return text;
  if (text.text === source) return { reason: operator === 'alwaysTaken' ? 'its condition takes it already, so taking it always changes nothing' : 'it is empty already, so breaking it changes nothing' };
  return parseSync(path, text.text).errors.length === 0 ? text : { reason: 'the break does not parse' };
}

function spanBroken(path: string, source: string, span: BrokenSpan, operator: BreakOperator, thrown: string): { text: string } | { reason: string } {
  const newlines = '\n'.repeat(source.slice(span.start, span.end).split('\n').length - 1);
  const replaced = emptied(source, path, span, operator, thrown, newlines);
  if (replaced === undefined) return { reason: 'no function of the file ends where the region does' };
  return { text: source.slice(0, span.start) + replaced + source.slice(span.end) };
}

/** The file with the condition that guards the branch replaced by the value that takes it, its newlines kept. */
function taken(source: string, { guard }: BrokenSpan): { text: string } | { reason: string } {
  // A guard, not a case: the instrumenter cuts a branch only as a side of an `if`, and carries its condition.
  if (guard === undefined) return { reason: 'the cut names no `if` it is a side of, so it cannot be taken always' };
  const { start, end, taken: value } = guard;
  const newlines = '\n'.repeat(source.slice(start, end).split('\n').length - 1);
  return { text: `${source.slice(0, start)}${value}${newlines}${source.slice(end)}` };
}

/** One break made behind a switch: the span and how it is broken, and the expression that is true when its switch is on. */
export interface SwitchedBreak {
  readonly span: BrokenSpan;
  readonly operator: BreakOperator;
  readonly on: string;
}

/** Text inserted at an offset: a bracket that opens or closes around a span, or a statement at a point. */
interface Insertion {
  readonly at: number;
  readonly text: string;
  readonly side: 'close' | 'point' | 'open';
  readonly start: number;
  readonly end: number;
}

/**
 * The file's text with every break of `switched` made behind its switch, and
 * which of them could be, each that could not with why. Nothing of the file is
 * replaced and no newline is inserted, so with every switch off the code is the
 * code as written, and every line stands where the recording placed it: a
 * function returns or throws `thrown` first thing, a branch's condition is
 * taken, and a branch, continuation or handler is skipped, when its switch is on.
 * Not `breakText`'s form: a switch is a branch of its own, so the cut of the
 * switched text keys the regions apart from the record, and only a run whose
 * switch says what it reached can read it. A run of its own reads the broken
 * region by the record's key, which `breakText` keeps.
 */
export function switchedText(path: string, source: string, switched: readonly SwitchedBreak[], thrown: string): { text: string; made: readonly (string | true)[] } {
  const program = parseSync(path, source).program;
  const made: (string | true)[] = [];
  const kept: Insertion[][] = [];
  for (const each of switched) {
    const inserted = insertionsOf(program, source, each, thrown);
    // Each alone first: one that does not parse leaves the others switched.
    const alone = typeof inserted === 'string' || parseSync(path, applied(source, inserted)).errors.length === 0 ? inserted : 'the break does not parse behind its switch';
    made.push(typeof alone === 'string' ? alone : true);
    if (typeof alone !== 'string') kept.push(alone);
  }
  const text = applied(source, kept.flat());
  if (parseSync(path, text).errors.length === 0) return { text, made };
  return { text: source, made: made.map((each) => (each === true ? 'the breaks of its file do not parse behind their switches together' : each)) };
}

/** Where one break's switch goes, or why it cannot go in. */
function insertionsOf(program: unknown, source: string, { span, operator, on }: SwitchedBreak, thrown: string): Insertion[] | string {
  const { start, end } = span;
  const around = (open: number, close: number, before: string, after: string): Insertion[] => [
    { at: open, text: before, side: 'open', start: open, end: close },
    { at: close, text: after, side: 'close', start: open, end: close },
  ];
  const throws = `throw new Error(${JSON.stringify(thrown)})`;
  if (operator === 'alwaysTaken') {
    if (span.guard === undefined) return 'the cut names no `if` it is a side of, so it cannot be taken always';
    return around(span.guard.start, span.guard.end, `((${on}) ? ${span.guard.taken} : (`, '))');
  }
  if (span.kind === 'function') {
    const body = bodyOf(program, start, end);
    if (body === undefined) return 'no function of the file ends where the region does';
    if (!body.block) return around(body.start, end, `((${on}) ? ${operator === 'throws' ? `(() => { ${throws}; })()` : 'undefined'} : (`, '))');
    const at = body.directives ?? body.start + 1;
    return [{ at, text: ` if (${on}) ${operator === 'throws' ? `${throws};` : 'return;'}`, side: 'point', start: at, end: at }];
  }
  if (source[start] !== '{' && declaresPast(program, start, end)) return 'it declares a name the code after it may read, so it cannot be skipped behind a switch';
  // Two braces, so an `else` after the span stays the `if`'s it was.
  return around(start, end, `{if (!(${on})) {`, '}}');
}

/** The source with each insertion made, those at one offset closing inner first, then points, then opening outer first. */
function applied(source: string, insertions: readonly Insertion[]): string {
  const rank = { close: 0, point: 1, open: 2 } as const;
  const sorted = [...insertions].sort((a, b) =>
    a.at - b.at || rank[a.side] - rank[b.side] || (a.side === 'close' ? b.start - a.start : b.end - b.start - (a.end - a.start)));
  let text = '';
  let from = 0;
  for (const { at, text: inserted } of sorted) {
    text += source.slice(from, at) + inserted;
    from = at;
  }
  return text + source.slice(from);
}

/**
 * Whether the statements of the span declare a name block-scoped, or a
 * function, where a block around them would hide it from the code that follows
 * or precedes them in their list.
 */
function declaresPast(program: unknown, start: number, end: number): boolean {
  type Statement = { type?: string; kind?: string; start: number; end: number };
  return firstNode(program, (node) => {
    const { body, consequent } = node as { body?: unknown; consequent?: unknown };
    const list = (Array.isArray(body) ? body : Array.isArray(consequent) ? consequent : undefined) as Statement[] | undefined;
    const inside = list?.filter((each) => each.start >= start && each.end <= end) ?? [];
    if (inside.length === 0) return undefined;
    const follows = list!.some((each) => each.start >= end);
    return inside.some(({ type, kind }) => type === 'FunctionDeclaration' || ((type === 'ClassDeclaration' || (type === 'VariableDeclaration' && kind !== 'var')) && follows)) || undefined;
  }) === true;
}
