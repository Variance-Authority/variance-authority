// compass: variance-authority.reach
/**
 * The text of one file with one region broken in the extreme: a function
 * returns nothing or throws, a branch is skipped or taken always, a
 * continuation or handler is skipped.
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
