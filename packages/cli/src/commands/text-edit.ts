// compass: variance-authority.report.agent-surface
import { parseSync, type Expression, type ExpressionStatement } from 'oxc-parser';

/** One edit of a file, as data: what to change, and not how the text around it is laid out. */
export type Edit =
  /** The file holds this text; `undefined` is no file. */
  | { readonly whole: string | undefined }
  /** `put` is the first element of the list at `into`; what is missing on the way there is made. New lines end in `eol`. */
  | { readonly put: unknown; readonly into: readonly string[]; readonly eol: string }
  /**
   * Element `take` of the list at `from` goes. So do the innermost `made` of
   * the list, the objects around it and the file, each only where it is left empty.
   */
  | { readonly take: number; readonly from: readonly string[]; readonly made: number };

/**
 * `text` after `edits`, in order. An edit of a list moves no other byte, and
 * needs a text `JSON.parse` has read. JSON is a JavaScript expression, so the
 * parser that reads the source says where each value stands.
 */
export function edited(text: string | undefined, edits: readonly Edit[]): string | undefined {
  return edits.reduce<string | undefined>((now, edit) => ('whole' in edit ? edit.whole : 'put' in edit ? added(now!, edit) : taken(now!, edit)), text);
}

function added(text: string, { put: value, into, eol }: Extract<Edit, { readonly put: unknown }>): string {
  const unit = /^\s*\{\r?\n([ \t]+)"/.exec(text)?.[1] ?? '  ';
  const line = (depth: number): string => `${eol}${unit.repeat(depth)}`;
  const printed = (node: unknown, depth: number): string => JSON.stringify(node, null, unit).replaceAll('\n', line(depth));
  let container = spanOf(text);
  for (const [above, key] of into.entries()) {
    const next = under(container, key);
    if (next === undefined) {
      const node = into.slice(above + 1).reduceRight<unknown>((held, name) => ({ [name]: held }), [value]);
      return put(text, container, `${JSON.stringify(key)}: ${printed(node, above + 1)}`, line(above + 1));
    }
    container = next;
  }
  return put(text, container, printed(value, into.length + 1), line(into.length + 1));
}

function taken(text: string, { take, from, made }: Extract<Edit, { readonly take: number }>): string | undefined {
  const at = (now: string, path: readonly string[]): Span => path.reduce((span, key) => under(span, key)!, spanOf(now));
  let now = cut(text, at(text, from), take);
  for (let above = from.length - 1; above >= 0; above -= 1) {
    const holder = at(now, from.slice(0, above));
    const index = holder.items.map((item) => item.key).lastIndexOf(from[above]);
    if (made < from.length - above || holder.items[index]!.value.items.length > 0) return now;
    now = cut(now, holder, index);
  }
  return made > from.length && spanOf(now).items.length === 0 ? undefined : now;
}

interface Span {
  readonly start: number;
  readonly end: number;
  /** The members of an object or the elements of an array, in order; none for any other value. */
  readonly items: readonly Item[];
}

interface Item {
  /** Its name in an object. */
  readonly key?: string | undefined;
  readonly value: Span;
}

/** The places in `text`, which `JSON.parse` has read. */
function spanOf(text: string): Span {
  // The bracket makes an object of what would open a block, and moves every place by one.
  const { program } = parseSync('settings.js', `(${text})`, { preserveParens: false });
  return spanAt((program.body[0] as ExpressionStatement).expression);
}

function spanAt(node: Expression): Span {
  const items: Item[] = [];
  if (node.type === 'ArrayExpression') for (const element of node.elements) items.push({ value: spanAt(element as Expression) });
  if (node.type === 'ObjectExpression') {
    for (const member of node.properties) {
      if (member.type === 'Property' && member.key.type === 'Literal') items.push({ key: String(member.key.value), value: spanAt(member.value) });
    }
  }
  return { start: node.start - 1, end: node.end - 1, items };
}

/** The value of `key`, the last one where it is written twice, as `JSON.parse` reads it. */
function under(span: Span, key: string): Span | undefined {
  return span.items.filter((item) => item.key === key).at(-1)?.value;
}

/** `text` with `node` as the first member of `container`, on a line of its own. */
function put(text: string, container: Span, node: string, indent: string): string {
  const open = container.start + 1;
  return `${text.slice(0, open)}${indent}${node}${container.items.length === 0 ? '' : ','}${text.slice(open)}`;
}

/** `text` without the member of `container` at `index`: what {@link put} added, to the byte. */
function cut(text: string, container: Span, index: number): string {
  const { end } = container.items[index]!.value;
  if (index > 0) return text.slice(0, container.items[index - 1]!.value.end) + text.slice(end);
  const next = container.items[1];
  return text.slice(0, container.start + 1) + text.slice(next === undefined ? end : text.indexOf(',', end) + 1);
}
