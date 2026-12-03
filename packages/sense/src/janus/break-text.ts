// compass: variance-authority.reach
/**
 * The text of one file with one region broken in the extreme: a function
 * returns nothing, a branch, continuation or handler is skipped.
 */

import { parseSync } from 'oxc-parser';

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
  const stack: unknown[] = [program];
  while (stack.length > 0) {
    const node = stack.pop();
    if (node === null || typeof node !== 'object') continue;
    if (Array.isArray(node)) {
      stack.push(...node);
      continue;
    }
    const { body } = node as { body?: { type?: string; start: number; end: number } };
    if (body?.end === end && body.start >= start && 'params' in node) return { start: body.start, block: body.type === 'BlockStatement' };
    stack.push(...Object.values(node));
  }
  return undefined;
}

/**
 * The empty text a function's span is replaced with: its parameters as they
 * were, so its length and defaults stand, then an empty body. A branch,
 * continuation or handler is skipped with an empty block or a statement. Each
 * carries the span's newlines, inside its brackets where it has them, so every
 * line after the span stands where the recording placed it.
 */
const empty = (source: string, path: string, { kind, start, end }: BrokenSpan, newlines: string): string | undefined => {
  if (kind !== 'function') return source[start] === '{' ? `{${newlines}}` : `;${newlines}`;
  const body = bodyOf(parseSync(path, source).program, start, end);
  if (body === undefined) return undefined;
  const head = source.slice(start, body.start);
  const rest = newlines.slice(head.split('\n').length - 1);
  return body.block ? `${head}{${rest}}` : `${head}(${rest}undefined)`;
};

/**
 * The file's text with the span broken, or why it cannot be. The text parses,
 * has as many lines as the file, and differs from it only inside the span.
 */
export function breakText(path: string, source: string, span: BrokenSpan): { text: string } | { reason: string } {
  const newlines = '\n'.repeat(source.slice(span.start, span.end).split('\n').length - 1);
  const emptied = empty(source, path, span, newlines);
  if (emptied === undefined) return { reason: 'no function of the file ends where the region does' };
  const text = source.slice(0, span.start) + emptied + source.slice(span.end);
  if (text === source) return { reason: 'it is empty already, so breaking it changes nothing' };
  return parseSync(path, text).errors.length === 0 ? { text } : { reason: 'the break does not parse' };
}
