// compass: variance-authority.report.agent-surface
import { parseSync, type Expression } from 'oxc-parser';

/**
 * Where each value of a JSON text stands, so that one entry can be put in or
 * taken out while every other byte stays. JSON is a JavaScript expression, so
 * the parser that reads the source says where.
 */
export interface Span {
  readonly start: number;
  readonly end: number;
  /** The members of an object or the elements of an array, in order; none for any other value. */
  readonly items: readonly Item[];
}

export interface Item {
  /** Its name in an object. */
  readonly key?: string | undefined;
  readonly value: Span;
}

/** Undefined where the parser refuses a text `JSON.parse` takes, such as one that names `__proto__` twice. */
export function spanOf(text: string): Span | undefined {
  // The bracket makes an object of what would open a block, and moves every place by one.
  const { program, errors } = parseSync('settings.js', `(${text})`, { preserveParens: false });
  const [statement] = program.body;
  return errors.length === 0 && statement?.type === 'ExpressionStatement' ? spanAt(statement.expression) : undefined;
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
export function under(span: Span, key: string): Span | undefined {
  return span.items.filter((item) => item.key === key).at(-1)?.value;
}

/** `text` with `node` as the first member of `container`, on a line of its own. */
export function put(text: string, container: Span, node: string, indent: string): string {
  const open = container.start + 1;
  return `${text.slice(0, open)}${indent}${node}${container.items.length === 0 ? '' : ','}${text.slice(open)}`;
}

/** `text` without the member of `container` at `index`: what {@link put} added, to the byte. */
export function cut(text: string, container: Span, index: number): string {
  const { end } = container.items[index]!.value;
  if (index > 0) return text.slice(0, container.items[index - 1]!.value.end) + text.slice(end);
  const next = container.items[1];
  return text.slice(0, container.start + 1) + text.slice(next === undefined ? end : text.indexOf(',', end) + 1);
}
