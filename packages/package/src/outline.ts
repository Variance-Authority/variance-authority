// compass: variance-authority.reach

/**
 * `@variance-authority/package/outline` — what one file holds, and how its
 * parts use each other.
 *
 * [`declare.ts`](./declare.ts) answers for what a file publishes: top level
 * only, and where a name begins. This answers for somebody finding their way in
 * the file itself, so it also says where each declaration ends, which functions
 * and long blocks stand inside it, and which of the file's own declarations and
 * imports it reaches. It reads the file as it stands, with no index and no
 * workspace. Whose name a use is, `readModule` answers by scope, a line at a
 * time, so two declarations sharing a line share its uses.
 */

import { readModule } from '@variance-authority/sense/read';
import { type Expression, type Statement, type VariableDeclaration, visitorKeys } from 'oxc-parser';
import { type Source, boundNames, declaratorEnd, headEnd, parseFile } from './declare.js';
import { firstSentence, headOf, lineAt } from './doc.js';

/** A node as a walk meets it: its type, its span, and whatever else its type carries. */
interface Node {
  readonly type: string;
  readonly start: number;
  readonly end: number;
  readonly [key: string]: unknown;
}

/** A line and one of the file's own names it uses, as the native reader resolves it. */
interface Use {
  readonly name: string;
  readonly line: number;
}

/** A field of an interface, a class, an enum or an object type. */
export interface Member {
  readonly name: string;
  readonly line: number;
}

/** A declaration, or a block long enough to read by itself. */
export interface Held {
  /** Absent for a block, a bare call and a destructuring, which `head` names. */
  readonly name?: string;
  /** Everything written before the body, on one line. A block's is its first line. */
  readonly head: string;
  /** The 1-based line it begins on, `export` included and the doc above it not. */
  readonly first: number;
  readonly last: number;
  /** Whether the file publishes it. Only a top-level declaration can be. */
  readonly exported: boolean;
  /** The first sentence of the doc block above it. */
  readonly says?: string;
  /** What it declares that holds no code of its own. */
  readonly members: readonly Member[];
  /** The functions, methods and long blocks inside it, in source order. */
  readonly holds: readonly Held[];
  /** The file's other top-level names and imports it reaches, each once, by the line it reaches them on. */
  readonly uses: readonly string[];
}

/** One statement that names another module. */
export interface Taken {
  readonly from: string;
  /** The names it binds here, or publishes under when `exported`. `*` for `export *`. */
  readonly names: readonly string[];
  readonly line: number;
  /** Whether it publishes what it names instead of binding it. */
  readonly exported: boolean;
}

/** One file, as its parts. */
export interface Outline {
  readonly lines: number;
  readonly imports: readonly Taken[];
  readonly holds: readonly Held[];
}

/** The fewest lines a block inside a declaration has to be listed. */
const BLOCK_LINES = 5;

/** The statements that are a block worth a range of their own. */
const BLOCKS = new Set(['IfStatement', 'ForStatement', 'ForInStatement', 'ForOfStatement', 'WhileStatement', 'DoWhileStatement', 'SwitchStatement', 'SwitchCase', 'TryStatement', 'ReturnStatement', 'ExpressionStatement']);

const FUNCTIONS = new Set(['FunctionExpression', 'ArrowFunctionExpression', 'ClassExpression']);

const MEMBERS = new Set(['MethodDefinition', 'PropertyDefinition', 'AccessorProperty', 'Property']);

/** What a module block declares beside functions, classes and variables. */
const DECLARED = new Set(['TSDeclareFunction', 'TSInterfaceDeclaration', 'TSTypeAliasDeclaration', 'TSEnumDeclaration', 'TSModuleDeclaration']);

interface Open {
  readonly name?: string;
  readonly head: string;
  readonly first: number;
  readonly last: number;
  readonly exported: boolean;
  readonly says?: string;
  readonly members: readonly Member[];
  readonly holds: Open[];
}

/** What a node is listed as: the text its head is cut from, and the name it goes by. */
interface Cut {
  readonly name?: string;
  readonly start: number;
  readonly headEnd: number;
  readonly end: number;
  /** Where a doc block above it is filed. */
  readonly subject: number;
}

/** Read `file`, named `at` in an error. Throws when it does not parse. */
export function outlineOf(file: string, at: string = file): Outline {
  const source = parseFile(new Map(), file, at);
  const { body } = source.parsed.program;
  const imports = body.flatMap((node) => takenBy(source, node));
  const published = new Set(body.flatMap(namesPublishedLater));
  const uses = readModule(file, source.text).ownUses ?? [];
  const holds = body.flatMap((node) => topLevel(source, node, published, uses));
  return { lines: source.writing.lines.length - (source.text.endsWith('\n') ? 1 : 0), imports, holds };
}

function takenBy(source: Source, node: Statement): readonly Taken[] {
  const line = lineAt(source.writing, node.start);
  if (node.type === 'ImportDeclaration') return [{ from: node.source.value, names: node.specifiers.map((one) => one.local.name), line, exported: false }];
  if (node.type === 'ExportAllDeclaration') return [{ from: node.source.value, names: [node.exported === null ? '*' : exportName(node.exported)], line, exported: true }];
  if (node.type === 'ExportNamedDeclaration' && node.source !== null) return [{ from: node.source.value, names: node.specifiers.map((one) => exportName(one.exported)), line, exported: true }];
  if (node.type === 'TSImportEqualsDeclaration' && node.moduleReference.type === 'TSExternalModuleReference') return [{ from: node.moduleReference.expression.value, names: [node.id.name], line, exported: false }];
  return [];
}

function exportName(node: { readonly type: string; readonly name?: string; readonly value?: unknown }): string {
  return node.name ?? String(node.value);
}

/** The local names a statement publishes apart from where they are declared. */
function namesPublishedLater(node: Statement): readonly string[] {
  if (node.type === 'ExportNamedDeclaration' && node.source === null) return node.specifiers.map((one) => exportName(one.local));
  const one: Expression | { readonly type: string } | undefined = node.type === 'ExportDefaultDeclaration' ? node.declaration : node.type === 'TSExportAssignment' ? node.expression : undefined;
  return one?.type === 'Identifier' && 'name' in one ? [one.name] : [];
}

function topLevel(source: Source, node: Statement, published: ReadonlySet<string>, uses: readonly Use[]): readonly Held[] {
  if (takenBy(source, node).length > 0 || ('directive' in node && typeof node.directive === 'string')) return [];
  const wrapped = node.type === 'ExportNamedDeclaration' || node.type === 'ExportDefaultDeclaration';
  const declared = (wrapped ? node.declaration : node) as Node | null;
  if (declared === null || declared.type === 'EmptyStatement' || (wrapped && declared.type === 'Identifier')) return [];

  if (declared.type === 'VariableDeclaration') {
    const opened: Open[] = [];
    const own: ReadonlySet<string>[] = [];
    for (const [declarator, cut] of declarators(declared, node.start, node.end)) {
      const names = new Set(boundNames(declarator.id));
      opened.push(filled(source, open(source, cut, wrapped || [...names].some((name) => published.has(name)), declarator as unknown as Node), declarator as unknown as Node));
      own.push(names);
    }
    return opened.map((one, at) => closed(one, uses, own[at] as ReadonlySet<string>));
  }
  const name = nameOf(declared) ?? (node.type === 'ExportDefaultDeclaration' ? 'default' : undefined);
  const block = name === undefined;
  const cut: Cut = { ...(block ? {} : { name }), start: node.start, headEnd: block ? lineEnd(source, node.start, node.end) : headEnd(declared), end: node.end, subject: node.start };
  const opened = filled(source, open(source, cut, wrapped || (name !== undefined && published.has(name)), declared), declared);
  return [closed(opened, uses, new Set(name === undefined ? [] : [name]))];
}

/** Each declarator with where it is cut: one alone takes its whole statement. */
function declarators(node: Node, start: number, end: number): readonly (readonly [VariableDeclaration['declarations'][number], Cut])[] {
  const { declarations } = node as unknown as VariableDeclaration;
  const alone = declarations.length === 1;
  return declarations.map((one) => [one, {
    ...(one.id.type === 'Identifier' ? { name: one.id.name } : {}),
    start: alone ? start : one.start,
    headEnd: declaratorEnd(one),
    end: alone ? end : one.end,
    subject: start,
  }]);
}

function nameOf(node: Node): string | undefined {
  const named = (node['id'] ?? node['key']) as { readonly type: string; readonly name?: string; readonly value?: unknown } | null | undefined;
  if (named === null || named === undefined) return undefined;
  if (named.type === 'PrivateIdentifier') return `#${named.name}`;
  return named.name ?? (named.value === undefined ? undefined : String(named.value));
}

function lineEnd(source: Source, start: number, end: number): number {
  const next = source.text.indexOf('\n', start);
  return next === -1 ? end : Math.min(next, end);
}

function open(source: Source, cut: Cut, exported: boolean, node: Node): Open {
  const [decorator, ...more] = (node['decorators'] ?? []) as readonly Node[];
  const start = Math.min(cut.start, decorator?.start ?? cut.start);
  const headStart = Math.max(cut.start, (more[more.length - 1] ?? decorator)?.end ?? cut.start);
  const doc = source.writing.docs.get(cut.subject);
  return {
    ...(cut.name === undefined ? {} : { name: cut.name }),
    head: oneLine(headOf(source.text, headStart, cut.headEnd).trimStart()).replace(/ =>$/, ''),
    first: lineAt(source.writing, start),
    last: lineAt(source.writing, cut.end),
    exported,
    ...(doc === undefined ? {} : { says: firstSentence(doc) }),
    members: membersOf(source, node),
    holds: [],
  };
}

/** A head written over several lines, as it reads on one: without the breaks and the trailing comma a bracket held. */
function oneLine(head: string): string {
  return head.replace(/([([<])\s*\n\s*/g, '$1').replace(/,?\s*\n\s*([)\]>])/g, '$1').replace(/\s+/g, ' ');
}

/** An opened declaration with what its lines use, without the name it declares itself. */
function closed(one: Open, uses: readonly Use[], own: ReadonlySet<string>): Held {
  const within = uses.filter(({ name, line }) => line >= one.first && line <= one.last && !own.has(name));
  return { ...one, holds: one.holds.map((inner) => closed(inner, within, own)), uses: [...new Set(within.map(({ name }) => name))] };
}

/** Fills an opened declaration with what stands inside it, in one pass over its code. */
function filled(source: Source, into: Open, root: Node): Open {
  const visit = (node: Node, holder: Open, declared: boolean): void => {
    const inner = node === root ? undefined : inside(source, node, declared);
    const within = inner === undefined ? holder : open(source, inner, false, node);
    if (within !== holder) holder.holds.push(within);
    const declares = node.type === 'TSModuleBlock' || (declared && /^Export(?:Named|Default)Declaration$/.test(node.type));
    for (const child of children(node)) {
      // `else if` is one chain, and its parts are read with the `if` that opens it.
      if (node.type === 'IfStatement' && child === node['alternate'] && child.type === 'IfStatement') {
        for (const part of children(child)) visit(part, within, false);
      } else visit(child, within, declares);
    }
  };
  visit(root, into, false);
  return into;
}

/** A node's children in source order. */
function children(node: Node): readonly Node[] {
  return (visitorKeys[node.type] ?? [])
    .flatMap((key) => node[key] as Node | null | undefined | readonly (Node | null)[])
    .filter((child): child is Node => child !== null && child !== undefined)
    .sort((a, b) => a.start - b.start);
}

/** What `node` is inside a declaration: a function, a long block, what a module block declares, or nothing to list. */
function inside(source: Source, node: Node, declared: boolean): Cut | undefined {
  const long = lineAt(source.writing, node.end) - lineAt(source.writing, node.start) + 1 >= BLOCK_LINES;
  const cut = (end: number, named = node): Cut => {
    const name = nameOf(named);
    return { ...(name === undefined ? {} : { name }), start: node.start, headEnd: end, end: node.end, subject: node.start };
  };
  if (node.type === 'FunctionDeclaration' || node.type === 'ClassDeclaration' || (declared && DECLARED.has(node.type))) return cut(headEnd(node));
  if (node.type === 'VariableDeclaration') {
    const [one, ...more] = declarators(node, node.start, node.end);
    if (one === undefined || more.length > 0) return undefined;
    return long || declared || FUNCTIONS.has(one[0].init?.type ?? '') ? one[1] : undefined;
  }
  const value = (node.type === 'ReturnStatement' ? node['argument'] : MEMBERS.has(node.type) ? node['value'] : undefined) as Node | null | undefined;
  if (value !== null && value !== undefined && FUNCTIONS.has(value.type)) return cut(headEnd(value), node.type === 'ReturnStatement' ? value : node);
  return long && BLOCKS.has(node.type) ? cut(lineEnd(source, node.start, node.end)) : undefined;
}

/** What a type, a class or an enum declares itself that holds no code: an overload once, and not when its body is listed. */
function membersOf(source: Source, node: Node): readonly Member[] {
  const body = bodyOf(node);
  const named = (one: Node): readonly string[] => [nameOf(one) ?? []].flat();
  const coded = new Set(body.filter((one) => inside(source, one, false) !== undefined).flatMap(named));
  const found = new Map<string, Member>();
  for (const one of body) for (const name of named(one)) if (!coded.has(name) && !found.has(name)) found.set(name, { name, line: lineAt(source.writing, one.start) });
  return [...found.values()];
}

function bodyOf(node: Node): readonly Node[] {
  const under = (key: string): Node | undefined => (node[key] ?? undefined) as Node | undefined;
  switch (node.type) {
    case 'ClassDeclaration':
    case 'ClassExpression':
    case 'TSInterfaceDeclaration':
      return (under('body')?.['body'] ?? []) as readonly Node[];
    case 'TSEnumDeclaration':
      return (under('body')?.['members'] ?? []) as readonly Node[];
    case 'TSTypeLiteral':
      return node['members'] as readonly Node[];
    case 'TSIntersectionType':
      return (node['types'] as readonly Node[]).flatMap(bodyOf);
    case 'TSTypeAliasDeclaration':
      return bodyOf(under('typeAnnotation') as Node);
    case 'VariableDeclarator':
      return under('init')?.type === 'ClassExpression' ? bodyOf(under('init') as Node) : [];
    case 'VariableDeclaration':
      return (node['declarations'] as readonly Node[]).flatMap(bodyOf);
    case 'ReturnStatement':
      return under('argument')?.type === 'ClassExpression' ? bodyOf(under('argument') as Node) : [];
    default:
      return [];
  }
}
