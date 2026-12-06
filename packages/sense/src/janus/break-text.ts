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
/** What a function broken to throw throws, so a run's record tells a test that stopped on the break from one that stopped elsewhere. */
export const BROKEN_MESSAGE = 'variance proves: broken';
const THROWN = `throw new Error('${BROKEN_MESSAGE}');`;

/** The span of the file a region cuts out, as the instrumenter's block holds it. */
export interface BrokenSpan {
  readonly kind: string;
  readonly start: number;
  readonly end: number;
  /** The block's structural path: a branch's ends in `/then` or `/else`, the side of the `if` it is. */
  readonly path?: string;
  /** The span of the block that encloses it: the `if` a branch is a side of is the outermost one inside it. */
  readonly within?: { readonly start: number; readonly end: number };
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
 * The condition of the `if` the branch at the span is a side of, and the value
 * that takes that side. The cut says which side, by the branch's path, and
 * which `if`: the outermost one inside the block that encloses the branch whose
 * side stands at the span. An `else` left implicit is an empty span where the
 * consequent ends, which nested `if`s share, and only the enclosing block tells
 * them apart.
 */
function guardOf(program: unknown, { start, end, path, within }: BrokenSpan): { test: Node; taken: boolean } | undefined {
  const side = path?.endsWith('/then') ? true : path?.endsWith('/else') ? false : undefined;
  if (side === undefined || within === undefined) return undefined;
  let outermost: { readonly start: number; readonly test: Node } | undefined;
  firstNode(program, (node) => {
    const { type, test, consequent, alternate } = node as Node & { start: number; end: number };
    if (type !== 'IfStatement' || test === undefined || consequent === undefined) return undefined;
    const { start: at, end: to } = node as Node;
    if (at < within.start || to > within.end || (outermost !== undefined && outermost.start <= at)) return undefined;
    const stands = side
      ? consequent.start === start && consequent.end === end
      : alternate == null ? start === end && consequent.end === start : alternate.start === start && alternate.end === end;
    if (stands) outermost = { start: at, test };
    return undefined;
  });
  return outermost === undefined ? undefined : { test: outermost.test, taken: side };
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
  // A guard, not a case: the instrumenter cuts a branch only as a side of an `if`, inside the block it names.
  if (guard === undefined) return { reason: 'the cut names no `if` it is a side of, so it cannot be taken always' };
  const { test, taken: value } = guard;
  const newlines = '\n'.repeat(source.slice(test.start, test.end).split('\n').length - 1);
  return { text: `${source.slice(0, test.start)}${value}${newlines}${source.slice(test.end)}` };
}
