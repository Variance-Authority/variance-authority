// compass: variance-authority.reach
/**
 * The text of one file with one region broken in the extreme: a function
 * returns nothing or throws, a branch is skipped or taken always, a
 * continuation or handler is skipped.
 */

import { parseSync } from 'oxc-parser';

/** One way a region is broken. */
export type BreakOperator = 'returnsNothing' | 'throws' | 'skipped' | 'alwaysTaken';

/** What a function broken to throw throws: a message a reader of the run's output can tell from the code's own. */
const THROWN = "throw new Error('variance proves: broken');";

/** The span of the file a region cuts out, as the instrumenter's block holds it. */
export interface BrokenSpan {
  readonly kind: string;
  readonly start: number;
  readonly end: number;
}

/**
 * Where the body of the function that ends at `end` begins, and whether it is
 * a block: a function's span runs from its parameters to the end of its body,
 * so what lies before the body, its parameters and an arrow, stays as written.
 */
function bodyOf(program: unknown, start: number, end: number): { start: number; block: boolean } | undefined {
  return firstNode(program, (node) => {
    const { body } = node as { body?: { type?: string; start: number; end: number } };
    return body?.end === end && body.start >= start && 'params' in node ? { start: body.start, block: body.type === 'BlockStatement' } : undefined;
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

/** A node of the parsed program, by what each break reads of it. */
interface Node {
  readonly type?: string;
  readonly start: number;
  readonly end: number;
  readonly test?: Node;
  readonly consequent?: Node;
  readonly alternate?: Node | null;
}

/**
 * The condition of the `if` that guards the branch at the span, and the value
 * that takes it: `true` for its consequent, `false` for its alternate, written
 * or left implicit, which the cut holds as an empty span where the consequent
 * ends. Nested `if`s without an `else` share that place, so a place more than
 * one guards has no one condition.
 */
function guardOf(program: unknown, { start, end }: BrokenSpan): { test: Node; taken: boolean } | 'shared' | undefined {
  const guards: { test: Node; taken: boolean }[] = [];
  firstNode(program, (node) => {
    const { type, test, consequent, alternate } = node as Node;
    if (type !== 'IfStatement' || test === undefined || consequent === undefined) return undefined;
    if (consequent.start === start && consequent.end === end) guards.push({ test, taken: true });
    const implicit = alternate == null && start === end && consequent.end === start;
    if (implicit || (alternate != null && alternate.start === start && alternate.end === end)) guards.push({ test, taken: false });
    return undefined;
  });
  return guards.length > 1 ? 'shared' : guards[0];
}

/**
 * What a function's span is replaced with: its parameters as they were, so its
 * length and defaults stand, then a body that is empty or throws. A branch,
 * continuation or handler is skipped with an empty block or a statement. Each
 * carries the span's newlines, inside its brackets where it has them, so every
 * line after the span stands where the recording placed it.
 */
const emptied = (source: string, path: string, { kind, start, end }: BrokenSpan, operator: BreakOperator, newlines: string): string | undefined => {
  if (kind !== 'function') return source[start] === '{' ? `{${newlines}}` : `;${newlines}`;
  const body = bodyOf(parseSync(path, source).program, start, end);
  if (body === undefined) return undefined;
  const head = source.slice(start, body.start);
  const rest = newlines.slice(head.split('\n').length - 1);
  if (operator === 'throws') return body.block ? `${head}{ ${THROWN}${rest}}` : `${head}(${rest}(() => { ${THROWN} })())`;
  return body.block ? `${head}{${rest}}` : `${head}(${rest}undefined)`;
};

/**
 * The file's text with the span broken by `operator`, or why it cannot be. The
 * text parses, has as many lines as the file, and differs from it only inside
 * the span; a branch taken always differs only in the condition that guards it.
 */
export function breakText(path: string, source: string, span: BrokenSpan, operator: BreakOperator): { text: string } | { reason: string } {
  const text = operator === 'alwaysTaken' ? taken(path, source, span) : spanBroken(path, source, span, operator);
  if ('reason' in text) return text;
  if (text.text === source) return { reason: operator === 'alwaysTaken' ? 'its condition takes it already, so taking it always changes nothing' : 'it is empty already, so breaking it changes nothing' };
  return parseSync(path, text.text).errors.length === 0 ? text : { reason: 'the break does not parse' };
}

function spanBroken(path: string, source: string, span: BrokenSpan, operator: BreakOperator): { text: string } | { reason: string } {
  const newlines = '\n'.repeat(source.slice(span.start, span.end).split('\n').length - 1);
  const replaced = emptied(source, path, span, operator, newlines);
  if (replaced === undefined) return { reason: 'no function of the file ends where the region does' };
  return { text: source.slice(0, span.start) + replaced + source.slice(span.end) };
}

/** The file with the condition that guards the branch replaced by the value that takes it, its newlines kept. */
function taken(path: string, source: string, span: BrokenSpan): { text: string } | { reason: string } {
  const guard = guardOf(parseSync(path, source).program, span);
  if (guard === 'shared') return { reason: 'two conditions guard its place, so which to take cannot be told' };
  // A guard, not a case: the instrumenter cuts a branch only from an `if`.
  if (guard === undefined) return { reason: 'no condition guards it, so it cannot be taken always' };
  const { test, taken: value } = guard;
  const newlines = '\n'.repeat(source.slice(test.start, test.end).split('\n').length - 1);
  return { text: `${source.slice(0, test.start)}${value}${newlines}${source.slice(test.end)}` };
}
