// compass: variance-authority.reach
/**
 * The fine breaks of one function's own code: each condition negated, each
 * comparison, equality and logical operator swapped, each numeric literal
 * bumped, each call statement removed, and each object property or spread
 * removed, alone. Each is made behind a switch, so one run repeats a case once
 * per break, and with every switch off the code is the code as written.
 */

import { parseSync } from 'oxc-parser';
import { around, firstNode, functionAt, type Insertion } from './break-text.js';

/** One way an expression of a function's own code is broken. */
export type FineOperator = 'negated' | 'swapped' | 'bumped' | 'callRemoved' | 'propertyRemoved';

/** One fine break: where its change stands, what it changes, and the text its switch inserts, or why its switch cannot go in. */
export interface FineSite {
  readonly kind: 'fine';
  readonly operator: FineOperator;
  /** The line and column, from 1, of the token the break changes. */
  readonly line: number;
  readonly column: number;
  /** What the break does, as a reader names it: `` `&&` → `||` ``. */
  readonly change: string;
  /** The span of the expression or statement the break changes. */
  readonly start: number;
  readonly end: number;
  readonly switched: (on: string) => readonly Insertion[] | string;
}

type Node = { type: string; start: number; end: number; [key: string]: unknown };

const SWAPS: Readonly<Record<string, string>> = {
  '<': '<=', '<=': '<', '>': '>=', '>=': '>', '===': '!==', '!==': '===', '==': '!=', '!=': '==',
};
const LOGICAL: Readonly<Record<string, string>> = { '&&': '||', '||': '&&', '??': '&&' };
/** A TypeScript node whose expression is code, and whose type is not. */
const TYPED = new Set(['TSAsExpression', 'TSSatisfiesExpression', 'TSNonNullExpression', 'TSTypeAssertion', 'TSInstantiationExpression']);
/** A statement whose own `}` ends it, so a `(` after it starts a statement of its own. */
const CLOSED = new Set(['BlockStatement', 'FunctionDeclaration', 'ClassDeclaration', 'SwitchStatement', 'TryStatement', 'TSInterfaceDeclaration', 'TSEnumDeclaration', 'TSModuleDeclaration']);
type Span = { readonly start: number; readonly end: number };
const JOINS = 'it starts a statement after a line it could join, so its switch cannot go in front of it';

/**
 * The fine breaks of the function whose span is `block`, ordered by line and
 * column. A function nested in it that `functions`, the cut's function
 * regions, holds is its own region with its own breaks, and a type is no code.
 */
export function fineSites(path: string, source: string, block: Span, functions: readonly Span[]): readonly FineSite[] {
  const program = parseSync(path, source).program as unknown as Node;
  const fn = functionAt(program, block.start, block.end) as Node | undefined;
  if (fn === undefined) return [];
  const nested = functions.filter(({ start, end }) => start > block.start && end <= block.end);
  // A region's span runs from its parameters to the end of its body.
  const own = (node: Node) => {
    const body = node.body as Node | undefined;
    return body !== undefined && nested.some(({ start, end }) => body.end === end && node.start <= start && start < body.start);
  };
  const sites: FineSite[] = [];
  const joins = joining(program, source);
  const place = (offset: number) => {
    const line = source.slice(0, offset).split('\n').length;
    return { line, column: offset - source.lastIndexOf('\n', offset - 1) };
  };
  const add = (operator: FineOperator, at: number, change: string, node: Node, insert: (on: string) => Insertion[] | string) => {
    const first = (on: string) => {
      const made = insert(on);
      return typeof made !== 'string' && made.some(({ at: offset, text }) => text.startsWith('(') && joins.has(offset)) ? JOINS : made;
    };
    sites.push({ kind: 'fine', operator, ...place(at), change, start: node.start, end: node.end, switched: first });
  };
  const visit = (node: unknown, parent?: Node): void => {
    if (node === null || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const each of node) visit(each, parent);
      return;
    }
    const each = node as Node;
    if (typeof each.type !== 'string') return;
    if ('params' in each && own(each)) return;
    if (TYPED.has(each.type)) return visit(each.expression, each);
    if (each.type.startsWith('TS')) return;
    sited(each, parent);
    for (const [key, value] of Object.entries(each)) {
      // A key that is no computed expression is a name, not code.
      if (key === 'key' && !each.computed) continue;
      if (key === 'typeAnnotation' || key === 'typeArguments' || key === 'typeParameters' || key === 'returnType') continue;
      visit(value, each);
    }
  };
  const sited = (node: Node, parent?: Node) => {
    const test = node.test as Node | undefined;
    if ((node.type === 'IfStatement' || node.type === 'ConditionalExpression') && test && !(unwrapped(test).type === 'UnaryExpression' && unwrapped(test).operator === '!')) {
      add('negated', test.start, 'condition negated', test, (on) => around(test.start, test.end, `(!(${on}) !== !(`, '))'));
    }
    if (node.type === 'UnaryExpression' && node.operator === '!') {
      // The `!` itself becomes the switch, so text opening at the same offset for a wider break stays outside it.
      add('negated', node.start, '`!` dropped', node, (on) => [
        { at: node.start, text: `(!(${on}) === !(`, side: 'open', start: node.start, end: node.end, cut: 1 },
        { at: node.end, text: '))', side: 'close', start: node.start, end: node.end },
      ]);
    }
    if (node.type === 'BinaryExpression' && SWAPS[node.operator as string] !== undefined) {
      const { left, right } = node as unknown as { left: Node; right: Node };
      const op = node.operator as string;
      const at = source.indexOf(op, left.end);
      add('swapped', at, `\`${op}\` → \`${SWAPS[op]}\``, node, (on) =>
        around(left.start, right.end, `((l, r) => (${on}) ? l ${SWAPS[op]} r : l ${op} r)(`, ')', { at, length: op.length, text: ',' }));
    }
    if (node.type === 'LogicalExpression' && LOGICAL[node.operator as string] !== undefined) {
      const { left, right } = node as unknown as { left: Node; right: Node };
      const op = node.operator as string;
      const at = source.indexOf(op, left.end);
      add('swapped', at, `\`${op}\` → \`${LOGICAL[op]}\``, node, (on) =>
        suspends(right)
          ? 'its right side awaits or yields, which a switch cannot hold back'
          : around(left.start, right.end, `((l, r) => (${on}) ? l ${LOGICAL[op]} r() : l ${op} r())(`, '))', { at, length: op.length, text: ', () => (' }));
    }
    if (node.type === 'Literal' && typeof node.value === 'number' && !(parent?.type === 'Property' && parent.key === node)) {
      const raw = source.slice(node.start, node.end);
      const bumped = String((node.value as number) + 1);
      add('bumped', node.start, `\`${raw}\` → \`${bumped}\``, node, (on) => around(node.start, node.end, `((${on}) ? ${bumped} : `, ')'));
    }
    if (node.type === 'ExpressionStatement' && called(node.expression as Node)) {
      add('callRemoved', node.start, 'call removed', node, (on) => around(node.start, node.end, `{if (!(${on})) {`, '}}'));
    }
    if (parent?.type === 'ObjectExpression' && node.type === 'Property' && node.kind === 'init' && !node.method && named(node.key as Node) !== '__proto__') {
      add('propertyRemoved', node.start, `property \`${short(source.slice((node.key as Node).start, (node.key as Node).end))}\` removed`, node, (on) =>
        around(node.start, node.end, `...((${on}) ? {} : {`, '})'));
    }
    if (parent?.type === 'ObjectExpression' && node.type === 'SpreadElement') {
      const argument = node.argument as Node;
      add('propertyRemoved', node.start, `spread \`...${short(source.slice(argument.start, argument.end))}\` removed`, node, (on) =>
        around(argument.start, argument.end, `((${on}) ? {} : `, ')'));
    }
  };
  visit(fn.body);
  return sites.sort((a, b) => a.line - b.line || a.column - b.column);
}

/** The expression inside any parentheses around it. */
function unwrapped(node: Node): Node {
  return node.type === 'ParenthesizedExpression' ? unwrapped(node.expression as Node) : node;
}

/** Whether a statement's expression is a call: awaited, chained or bare. */
function called(expression: Node): boolean {
  const inner = unwrapped(expression);
  if (inner.type === 'AwaitExpression') return called(inner.argument as Node);
  if (inner.type === 'ChainExpression') return called(inner.expression as Node);
  return inner.type === 'CallExpression';
}

/** A property key's name, when it is one. */
function named(key: Node): unknown {
  return key.type === 'Identifier' ? key.name : key.value;
}

/** Whether an expression awaits or yields outside a function within it. */
function suspends(node: Node): boolean {
  return firstNode(node, (each) => ('params' in each ? false : (each as Node).type === 'AwaitExpression' || (each as Node).type === 'YieldExpression' ? true : undefined)) === true;
}

/** Text to name in a change, on one line and short. */
function short(text: string): string {
  const line = text.replaceAll(/\s+/g, ' ');
  return line.length > 40 ? `${line.slice(0, 39)}…` : line;
}

/**
 * The starts of expression statements that text opening with `(` would join
 * to the line before: what stands before the statement is not a `;`, a `{`, a
 * label's `:`, the start of the file, or the `}` of a statement that cannot end
 * in an expression.
 */
function joining(program: Node, source: string): ReadonlySet<number> {
  const statements: Node[] = [];
  const ends = new Map<number, Node>();
  firstNode(program, (node) => {
    const each = node as Node;
    // The outermost node to end at an offset is the one the parse reached first.
    if (typeof each.type === 'string' && !ends.has(each.end)) ends.set(each.end, each);
    if (each.type === 'ExpressionStatement') statements.push(each);
    return undefined;
  });
  const offsets = [...ends.keys()].sort((a, b) => b - a);
  const joins = new Set<number>();
  for (const { start } of statements) {
    const end = offsets.find((offset) => offset <= start);
    // Between the code before and the statement: a comment, or a token no node holds, as `{`, `:` or an `if`'s `)`, which no `(` joins.
    if (end === undefined || source.slice(end, start).replaceAll(/\/\/[^\n]*|\/\*[\s\S]*?\*\//gu, '').trim() !== '') continue;
    if (source[end - 1] === ';' || (source[end - 1] === '}' && CLOSED.has(tail(ends.get(end)!).type))) continue;
    joins.add(start);
  }
  return joins;
}

/** The statement `node` ends with: the last body of an `if`, a loop, a label or an export, or itself. */
function tail(node: Node): Node {
  if (CLOSED.has(node.type)) return node;
  const last = (node.type.startsWith('Export') ? node.declaration : (node.alternate ?? node.consequent ?? node.body)) as Node | null | undefined;
  return last !== null && typeof last?.type === 'string' && /(Statement|Declaration)$/u.test(last.type) ? tail(last) : node;
}
