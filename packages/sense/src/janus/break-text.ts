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
 * The empty text a span is replaced with, in the order each is tried: a
 * function's span runs from its parameters to the end of its body. It carries
 * the span's newlines, inside its brackets where it has them, so every line
 * after the span stands where the recording placed it.
 */
const empties = (kind: string, opening: string | undefined, newlines: string): readonly string[] =>
  kind === 'function' ? [`() {${newlines}}`, `() => (${newlines}undefined)`] : [opening === '{' ? `{${newlines}}` : `;${newlines}`];

/**
 * The file's text with the span broken, or why it cannot be. The text parses,
 * has as many lines as the file, and differs from it only inside the span.
 */
export function breakText(path: string, source: string, { kind, start, end }: BrokenSpan): { text: string } | { reason: string } {
  const newlines = '\n'.repeat(source.slice(start, end).split('\n').length - 1);
  for (const empty of empties(kind, source[start], newlines)) {
    const text = source.slice(0, start) + empty + source.slice(end);
    if (text === source) return { reason: 'it is empty already, so breaking it changes nothing' };
    if (parseSync(path, text).errors.length === 0) return { text };
  }
  return { reason: 'the break does not parse' };
}
