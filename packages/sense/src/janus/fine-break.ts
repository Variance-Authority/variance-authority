// compass: variance-authority.reach
/**
 * The fine breaks of one function's own code: each condition negated, each
 * comparison, equality and logical operator swapped, each numeric literal
 * bumped, each call statement removed, and each property, entry or spread of
 * an object or array literal removed, alone. Each is made behind a switch, so
 * one run repeats a case once per break, and with every switch off the code is
 * the code as written.
 */

import { around, functionAt, parseRead, type Insertion } from './break-text.js';

/** One way an expression of a function's own code is broken. */
export type FineOperator = 'negated' | 'swapped' | 'bumped' | 'callRemoved' | 'propertyRemoved' | 'entryRemoved';

/** One fine break: where its change stands, what it changes, and the text its switch inserts, or why its switch cannot go in. */
export interface FineSite {
  readonly kind: 'fine';
  readonly operator: FineOperator;
  /** The line and column, from 1, of the token the break changes. */
  readonly line: number;
  readonly column: number;
  /** What the break does, as a reader names it: `` `&&` → `||` ``. */
  readonly change: string;
  /** The source expression and its grouped replacement, when a token edit may change the parse. */
  readonly replacement?: { readonly before: string; readonly after: string };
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
type Span = { readonly start: number; readonly end: number };

/**
 * The fine breaks of the function whose span is `block`, ordered by line and
 * column. A function nested in it that `functions`, the cut's function
 * regions, holds is its own region with its own breaks, and a type is no code.
 */
export function fineSites(path: string, source: string, block: Span, functions: readonly Span[]): readonly FineSite[] {
  const parsed = parseRead(path, source);
  const program = parsed.program as unknown as Node;
  // The cut's function regions and this parse agree on every function, so it is always found.
  const fn = (functionAt(program, block.start, block.end) as Node | undefined)!;
  const nested = functions.filter(({ start, end }) => start > block.start && end <= block.end);
  // A region's span runs from its parameters to the end of its body.
  const own = (node: Node) => {
    const body = node.body as Node | undefined;
    return body !== undefined && nested.some(({ start, end }) => body.end === end && node.start <= start && start < body.start);
  };
  const sites: FineSite[] = [];
  const place = (offset: number) => {
    const line = source.slice(0, offset).split('\n').length;
    return { line, column: offset - source.lastIndexOf('\n', offset - 1) };
  };
  // An operator's token after its left side, past any comment between that spells it.
  const operatorAt = (op: string, from: number): number => {
    let at = source.indexOf(op, from);
    while (parsed.comments.some(({ start, end }) => at >= start && at < end)) at = source.indexOf(op, at + 1);
    return at;
  };
  const add = (
    operator: FineOperator,
    at: number,
    change: string,
    node: Node,
    insert: (on: string) => Insertion[] | string,
    replacement?: FineSite['replacement'],
  ) => {
    sites.push({ kind: 'fine', operator, ...place(at), change, start: node.start, end: node.end, switched: insert, ...(replacement === undefined ? {} : { replacement }) });
  };
  // Take `node` out of the literal it stands in, `empty` when nothing is in it: spread there behind its switch, it adds nothing.
  const remove = (operator: FineOperator, node: Node, empty: '{}' | '[]') => {
    const said = (kind: string, { start, end }: Node) => `${kind}${short(source.slice(start, end))}\` removed`;
    if (node.type === 'SpreadElement') {
      const argument = node.argument as Node;
      add(operator, node.start, said('spread `...', argument), node, (on) => around(argument.start, argument.end, `((${on}) ? ${empty} : `, ')'));
      return;
    }
    add(operator, node.start, node.type === 'Property' ? said('property `', node.key as Node) : said('entry `', node), node, (on) =>
      around(node.start, node.end, `...((${on}) ? ${empty} : ${empty[0]}`, `${empty[1]})`));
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
    if (TYPED.has(each.type) || each.type === 'ParenthesizedExpression') return visit(each.expression, parent);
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
      // The `!` itself becomes the switch, so text opening at the same offset for a wider break stays outside it; on, it gives the operand itself.
      add('negated', node.start, '`!` dropped', node, (on) => [
        { at: node.start, text: `((v) => (${on}) ? v : !v)(`, side: 'open', start: node.start, end: node.end, cut: 1 },
        { at: node.end, text: ')', side: 'close', start: node.start, end: node.end },
      ]);
    }
    if (node.type === 'BinaryExpression' && SWAPS[node.operator as string] !== undefined) {
      const { left, right } = node as unknown as { left: Node; right: Node };
      const op = node.operator as string;
      const at = operatorAt(op, left.end);
      add('swapped', at, `\`${op}\` → \`${SWAPS[op]}\``, node, (on) =>
        around(left.start, right.end, `((l, r) => (${on}) ? l ${SWAPS[op]} r : l ${op} r)(`, ')', { at, length: op.length, text: ',' }));
    }
    if (node.type === 'LogicalExpression' && LOGICAL[node.operator as string] !== undefined) {
      const { left, right } = node as unknown as { left: Node; right: Node };
      const op = node.operator as string;
      const at = operatorAt(op, left.end);
      const swapped = LOGICAL[op];
      const operand = ({ type, start, end }: Node): string => {
        const text = source.slice(start, end);
        return type === 'LogicalExpression' ? `(${text})` : text;
      };
      const replacement = {
        before: source.slice(left.start, right.end),
        after: `(${operand(left)}${source.slice(left.end, at)}${swapped}${source.slice(at + op.length, right.start)}${operand(right)})`,
      };
      add('swapped', at, `\`${op}\` → \`${swapped}\``, node, (on) => {
        // Let the operator choose whether to read the right operand, in its original scope.
        // A kept value is boxed in a truthy array. Using || avoids a temporary in the original scope when ?? is lowered.
        const choose = `((value) => { let useRight = false; (${on}) ? value ${swapped} (useRight = true) : value ${op} (useRight = true); return useRight ? null : [value]; })(`;
        // Return the value through a call so the array cannot become its receiver.
        return around(left.start, right.end, `((result) => result)((${choose}`, ')])[0])', { at, length: op.length, text: ') || [(' });
      }, replacement);
    }
    if (node.type === 'Literal' && typeof node.value === 'number' && !(parent?.type === 'Property' && parent.key === node && !parent.computed)) {
      const raw = source.slice(node.start, node.end);
      const bumped = String((node.value as number) + 1);
      add('bumped', node.start, `\`${raw}\` → \`${bumped}\``, node, (on) => around(node.start, node.end, `((${on}) ? ${bumped} : `, ')'));
    }
    if (node.type === 'ExpressionStatement' && called(node.expression as Node)) {
      add('callRemoved', node.start, 'call removed', node, (on) => around(node.start, node.end, `{if (!(${on})) {`, '}}'));
    }
    if (parent?.type === 'ObjectExpression' && (node.type === 'SpreadElement' || (node.kind === 'init' && !node.method && !(named(node.key as Node) === '__proto__' && !node.computed && !node.shorthand)))) {
      remove('propertyRemoved', node, '{}');
    }
    // An array that is itself an entry, a row of a table, is taken out whole. One handed to a call on
    // `import.meta` is read by the bundler as text, and a switch in it would fail the file's build.
    if (node.type === 'ArrayExpression' && parent?.type !== 'ArrayExpression' && !(parent?.type === 'CallExpression' && onImportMeta(parent.callee as Node))) {
      for (const entry of node.elements as readonly (Node | null)[]) if (entry !== null) remove('entryRemoved', entry, '[]');
    }
  };
  visit(fn.body);
  return sites.sort((a, b) => a.line - b.line || a.column - b.column);
}

/** Whether a callee is a member of `import.meta`, at any depth. */
function onImportMeta(callee: Node): boolean {
  return callee.type === 'MetaProperty' || (callee.type === 'MemberExpression' && onImportMeta(callee.object as Node));
}

/** The expression inside any parentheses around it. */
function unwrapped(node: Node): Node {
  return node.type === 'ParenthesizedExpression' ? unwrapped(node.expression as Node) : node;
}

/** Whether a statement's expression is a call: awaited, chained, typed or bare. */
function called(expression: Node): boolean {
  const inner = unwrapped(expression);
  if (TYPED.has(inner.type)) return called(inner.expression as Node);
  if (inner.type === 'AwaitExpression') return called(inner.argument as Node);
  if (inner.type === 'ChainExpression') return called(inner.expression as Node);
  return inner.type === 'CallExpression';
}

/** A property key's name, when it is one. */
function named(key: Node): unknown {
  return key.type === 'Identifier' ? key.name : key.value;
}

/** Text to name in a change, on one line and short. */
function short(text: string): string {
  const line = text.replaceAll(/\s+/g, ' ');
  return line.length > 40 ? `${line.slice(0, 39)}…` : line;
}
