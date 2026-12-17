// compass: variance-authority.report.agent-surface

/**
 * `@variance-authority/package/outline` — what one file holds, and how its
 * parts use each other.
 *
 * [`declare.ts`](./declare.ts) finds each top-level declaration and where it
 * begins and ends. This adds what somebody finding their way in the file needs:
 * which functions and long blocks stand inside each one, and which of the file's
 * own declarations and imports it reaches. It reads the file as it stands, with no index and no
 * workspace. Whose name a use is, `readModule` answers by scope, a line at a
 * time, so two declarations sharing a line share its uses. Its requests do not
 * tell an import statement from a `require`, so imports are read here.
 */

import { type Read as ReadFile, readModule } from '@variance-authority/sense/read';
import { type Statement, visitorKeys } from 'oxc-parser';
import { type Placed, type Source, headEnd, parseFile, placedBy, placedIn } from './declare.js';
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

/** What declares members. */
const TYPES = new Set(['ClassDeclaration', 'ClassExpression', 'TSInterfaceDeclaration', 'TSTypeAliasDeclaration', 'TSEnumDeclaration']);

/** What a module block declares beside functions, classes and variables. */
const DECLARED = new Set(['TSDeclareFunction', 'TSInterfaceDeclaration', 'TSTypeAliasDeclaration', 'TSEnumDeclaration', 'TSModuleDeclaration']);

interface Open {
  readonly name?: string;
  readonly head: string;
  readonly first: number;
  readonly last: number;
  readonly exported: boolean;
  readonly says?: string;
  readonly members: Member[];
  readonly holds: Open[];
}

type MembersRead = NonNullable<ReadFile['memberDeclarations']>;

/** What the native reader says of the file, by line. */
interface Read {
  readonly uses: readonly Use[];
  readonly members: MembersRead;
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
  const { ownUses: uses = [], exports = [], memberDeclarations: members = [] } = readModule(file, source.text);
  const published = new Set(exports.flatMap((one) => (one.from === undefined && one.local !== undefined ? [one.local] : [])));
  const holds = placedIn(source).flatMap((placed) => topLevel(source, placed, published, { uses, members }));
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

function topLevel(source: Source, placed: Placed, published: ReadonlySet<string>, { uses, members }: Read): readonly Held[] {
  const { statement, names } = placed;
  const node = placed.node as Node;
  const isDefault = statement.type === 'ExportDefaultDeclaration';
  if (node.type === 'EmptyStatement' || typeof node['directive'] === 'string' || (isDefault && node.type === 'Identifier')) return [];
  if (takenBy(source, statement as Statement).length > 0) return [];

  const exported = isDefault || statement.type === 'ExportNamedDeclaration';
  const name = nameOf(node) ?? (isDefault ? 'default' : undefined);
  const own = new Set(name === undefined ? names : [name, ...names]);
  const opened = open(source, cutOf(source, placed, name), exported || [...own].some((one) => published.has(one)), node);
  return [closed(filled(source, opened, node, members), uses, own)];
}

/** Where a declaration is cut. A statement that declares nothing goes by its first line. */
function cutOf(source: Source, { kind, start, end, headEnd, statement }: Placed, name: string | undefined): Cut {
  const block = kind === undefined && name === undefined;
  return { ...(name === undefined ? {} : { name }), start, headEnd: block ? lineEnd(source, start, end) : headEnd, end, subject: statement.start };
}

function nameOf(node: Node): string | undefined {
  const named = (node['id'] ?? node['key']) as { readonly type: string; readonly name?: string; readonly value?: unknown } | null | undefined;
  if (named === null || named === undefined || (node['computed'] === true && named.type !== 'Literal')) return undefined;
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
    members: [],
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
function filled(source: Source, into: Open, root: Node, members: MembersRead): Open {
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
    if (node === root || within !== holder) within.members.push(...membersOf(source, node, within, members));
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
    const [one, ...more] = placedBy(node as unknown as Statement);
    if (one === undefined || more.length > 0) return undefined;
    const value = (one.node as Node)['init'] as Node | null;
    return long || declared || FUNCTIONS.has(value?.type ?? '') ? cutOf(source, one, nameOf(one.node as Node)) : undefined;
  }
  const value = (node.type === 'ReturnStatement' ? node['argument'] : MEMBERS.has(node.type) ? node['value'] : undefined) as Node | null | undefined;
  if (value !== null && value !== undefined && FUNCTIONS.has(value.type)) return cut(headEnd(value), node.type === 'ReturnStatement' ? value : node);
  return long && BLOCKS.has(node.type) ? cut(lineEnd(source, node.start, node.end)) : undefined;
}

/**
 * What a type, a class or an enum declares itself that holds no code: an overload
 * once, and not when its body is listed. The native reader names them, but for
 * the values of an enum and the `#` fields of a class, which are read here.
 */
function membersOf(source: Source, node: Node, { name, first, last, holds }: Open, members: MembersRead): readonly Member[] {
  const type = classIn(node) ?? node;
  if (!TYPES.has(type.type)) return [];
  const body = (type['body'] as Node | undefined)?.[type.type === 'TSEnumDeclaration' ? 'members' : 'body'] as readonly Node[] | undefined;
  const here = (body ?? []).flatMap((one) => {
    const own = nameOf(one);
    return own === undefined || (type.type !== 'TSEnumDeclaration' && !own.startsWith('#')) ? [] : [{ name: own, line: lineAt(source.writing, one.start) }];
  });
  const on = type.type === 'ClassExpression' ? (nameOf(type) ?? 'a class') : name;
  // A class made inside a method has no name to tell it by, so what stands inside a listed part is that part's.
  const read = members.filter((one) => one.on === on && one.line >= first && one.line <= last && !holds.some((part) => one.line > part.first && one.line <= part.last));
  const listed = new Set(holds.map((part) => part.name));
  const found = new Map<string, Member>();
  for (const one of [...here, ...read].sort((a, b) => a.line - b.line)) if (!listed.has(one.name) && !found.has(one.name)) found.set(one.name, { name: one.name, line: one.line });
  return [...found.values()];
}

/** The class a variable is bound to or a `return` gives. */
function classIn(node: Node): Node | undefined {
  const [only] = (node['declarations'] ?? [node]) as readonly Node[];
  const value = (only?.['init'] ?? only?.['argument']) as Node | null | undefined;
  return value?.type === 'ClassExpression' ? value : undefined;
}
