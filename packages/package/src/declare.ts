import { readFileSync } from 'node:fs';
import type {
  BindingPattern,
  ExportDefaultDeclarationKind,
  ParseResult,
  Statement,
  VariableDeclarator,
} from 'oxc-parser';
import { parseSync } from 'oxc-parser';
import { dialectOf } from '@variance-authority/sense/read';
import { type Writing, headOf, lineAt, readWriting } from './doc.js';

/**
 * What a file declares, and what it says about each name.
 *
 * Three things per name, and they answer three different questions. The **kind**
 * is one word — *is `digestValue` still a function, still exported* — and it is
 * what a published surface is watched for. The **head** is the source text above
 * the body, which is what somebody needs in order to call the thing. The **doc**
 * is whatever was written above it, which is what somebody needs in order to
 * know whether they should.
 *
 * The kind vocabulary stays deliberately coarse, because the question it answers
 * is answerable in a word. The head is carried as text rather than as a resolved
 * type on purpose: resolving `Options` to its members is the compiler's subject
 * and needs a program, and what an adopter reads in the editor is the text
 * anyway.
 */

export type DeclarationKind =
  | 'function'
  | 'class'
  | 'interface'
  | 'type'
  | 'enum'
  | 'namespace'
  | 'var'
  | 'let'
  | 'const'
  | 'using'
  | 'await using'
  | 'object'
  | 'namespace-object'
  | 'foreign'
  // What the Rust, Python, Swift, Java and Kotlin readers call a declaration.
  | 'struct'
  | 'union'
  | 'trait'
  | 'static'
  | 'module'
  | 'macro'
  | 'record'
  | 'annotation'
  | 'protocol'
  | 'actor'
  | 'property'
  | 'variable';

/** One name, as the file that publishes it declares it. */
export interface Declaration {
  readonly kind: DeclarationKind;
  /** The file that declares it, relative to the workspace root. */
  readonly at: string;
  /** The 1-based line the statement begins on. */
  readonly line: number;
  /** Everything written before the body. Empty for nothing worth quoting. */
  readonly signature?: string;
  /** The block comment written above it, undented. Absent is the finding. */
  readonly doc?: string;
}

/**
 * A top-level declaration, said in one word.
 *
 * Total over the forms TypeScript has, and fatal outside them. A form nobody
 * mapped is a real thing somebody publishes, and the worst possible response is
 * a surface that omits it without saying so.
 */
const KINDS: Readonly<Record<string, DeclarationKind>> = {
  FunctionDeclaration: 'function',
  TSDeclareFunction: 'function',
  ClassDeclaration: 'class',
  TSInterfaceDeclaration: 'interface',
  TSTypeAliasDeclaration: 'type',
  TSEnumDeclaration: 'enum',
  TSModuleDeclaration: 'namespace',
};

/**
 * What a default export is, when it is an expression rather than a declaration.
 *
 * `export default function f() {}` is a declaration and `KINDS` answers it.
 * `export default {…}` — a Worker's `{ fetch }`, a config object — is not, and
 * an object is what that entrypoint publishes.
 */
const EXPRESSIONS: Readonly<Record<string, DeclarationKind>> = {
  ObjectExpression: 'object',
  ArrayExpression: 'object',
  FunctionExpression: 'function',
  ArrowFunctionExpression: 'function',
  ClassExpression: 'class',
};

/** One file, parsed, held for the length of one read. */
export interface Source {
  /** The path, relative to the workspace root, that every name is reported at. */
  readonly at: string;
  readonly text: string;
  readonly parsed: ParseResult;
  readonly writing: Writing;
}

/** Files already parsed, held for the length of one read. */
export type Parses = Map<string, Source>;

export function parseFile(parses: Parses, file: string, at: string): Source {
  const held = parses.get(file);
  if (held !== undefined) return held;

  const text = readFileSync(file, 'utf8');
  const parsed = parseSync(file, text, dialectOf(file));
  const failure = parsed.errors[0];
  if (failure !== undefined) throw new Error(`${at} does not parse: ${failure.message}`);

  // A directive is no statement a doc documents, as the source index reads it.
  const first = parsed.program.body.find((node) => node.type !== 'ImportDeclaration' && !('directive' in node))?.start;
  const source: Source = { at, text, parsed, writing: readWriting(text, parsed.comments, first) };
  parses.set(file, source);
  return source;
}

/** What the statement around a declaration contributes to every name in it. */
interface Around {
  readonly line: number;
  readonly doc: string | undefined;
}

/** Where a statement begins, and whatever was written above it. */
export function around(source: Source, start: number): Around {
  return { line: lineAt(source.writing, start), doc: source.writing.docs.get(start) };
}

/** One name, assembled from the statement it sits in and the head it was written with. */
export function declarationOf(
  source: Source,
  context: Around,
  kind: DeclarationKind,
  head: string,
): Declaration {
  return {
    kind,
    at: source.at,
    line: context.line,
    ...(head === '' ? {} : { signature: head }),
    ...(context.doc === undefined ? {} : { doc: context.doc }),
  };
}

/**
 * Where a declaration's head stops.
 *
 * At the body, when there is one — `function measure(): number` rather than the
 * forty lines under it. At the end of the declaration when there is not, which
 * is what a type alias and an ambient declaration both are: the whole of a
 * `type Span = readonly [number, number]` *is* its head.
 */
export function headEnd(node: { readonly end: number }): number {
  const body = 'body' in node ? (node.body as { readonly start?: number } | null | undefined) : undefined;
  return typeof body?.start === 'number' ? body.start : node.end;
}

/**
 * Where a declarator's head stops.
 *
 * A `const` bound to a function is the shape somebody has to call, so the head
 * runs to that function's body and the reader gets `const make = (x: number):
 * string =>`. A `const` bound to anything else stops at the name and its type
 * annotation, because the value is an implementation detail that may be a
 * thousand-line literal.
 */
function declaratorEnd(declarator: VariableDeclarator): number {
  const init = declarator.init;
  if (init !== null && (init.type === 'ArrowFunctionExpression' || init.type === 'FunctionExpression')) {
    return init.body?.start ?? init.end;
  }
  return declarator.id.end;
}

/** Every name a pattern binds, destructuring included, in the order it writes them. */
function boundNames(pattern: BindingPattern): readonly string[] {
  switch (pattern.type) {
    case 'Identifier':
      return [pattern.name];
    case 'ObjectPattern':
      return pattern.properties.flatMap((property) => boundNames(property.type === 'RestElement' ? property.argument : property.value));
    case 'ArrayPattern':
      return pattern.elements.flatMap((element) => (element === null ? [] : boundNames(element.type === 'RestElement' ? element.argument : element)));
    case 'AssignmentPattern':
      return boundNames(pattern.left);
  }
}

function kindOfDefault(declaration: ExportDefaultDeclarationKind, at: string): DeclarationKind {
  const kind = KINDS[declaration.type] ?? EXPRESSIONS[declaration.type];
  if (kind === undefined) {
    throw new Error(`${at} default-exports a \`${declaration.type}\`, which nothing here names`);
  }
  return kind;
}

/** One declaration where it stands, by the offsets its head and its lines are cut at. */
export interface Placed {
  /** The declaration itself, or one declarator of a `const`. */
  readonly node: Statement | ExportDefaultDeclarationKind | VariableDeclarator;
  /** Absent for a statement that declares nothing. */
  readonly kind?: DeclarationKind;
  /** The identifiers it binds. None for `declare module 'x'` and an anonymous default, which bind nothing. */
  readonly names: readonly string[];
  /** Where the declaration begins, without the `export` before it. */
  readonly from: number;
  readonly headEnd: number;
  /** What it spans: its whole statement, or its own declarator when the statement has several. */
  readonly start: number;
  readonly end: number;
  /** The statement it is written in, which a doc block is read against. */
  readonly statement: { readonly type: string; readonly start: number; readonly end: number };
}

/** The declarations one declaration statement makes: each declarator of a `const`, or the one it is. */
export function placedBy(node: Statement | ExportDefaultDeclarationKind, statement: Placed['statement'] = node): readonly Placed[] {
  const { start, end } = statement;
  if (node.type === 'VariableDeclaration') {
    const alone = node.declarations.length === 1;
    return node.declarations.map((one) => ({
      node: one,
      kind: node.kind,
      names: boundNames(one.id),
      from: node.start,
      headEnd: declaratorEnd(one),
      ...(alone ? { start, end } : { start: one.start, end: one.end }),
      statement,
    }));
  }
  const kind = KINDS[node.type];
  const id = 'id' in node ? node.id : null;
  const names = kind !== undefined && id?.type === 'Identifier' ? [id.name] : [];
  return [{ node, ...(kind === undefined ? {} : { kind }), names, from: node.start, headEnd: headEnd(node), start, end, statement }];
}

/** Every top-level statement of a file as what it declares, in source order. One that only names another module's exports declares nothing. */
export function placedIn(source: Source): readonly Placed[] {
  return source.parsed.program.body.flatMap((node) => {
    const declared = node.type === 'ExportNamedDeclaration' || node.type === 'ExportDefaultDeclaration' ? node.declaration : node;
    return declared === null ? [] : placedBy(declared, node);
  });
}

function declarationAt(source: Source, { statement, from, headEnd: to }: Placed, kind: DeclarationKind): Declaration {
  return declarationOf(source, around(source, statement.start), kind, headOf(source.text, from, to));
}

/**
 * Every locally declared name in a file, to what the file says about it.
 *
 * Top level only. A name a module publishes is either declared at its top level
 * or arrives from somewhere else, and the somewhere else is a re-export to
 * follow rather than a scope to search.
 *
 * A doc block is read against the **statement**, not the declaration under it,
 * because `export` is where the comment sits. That also means the two names of
 * `export const { third, ...others } = …` share one doc, which is the truth: one
 * comment was written, above both of them.
 */
export function declarationsIn(source: Source): Map<string, Declaration> {
  const found = new Map<string, Declaration>();
  for (const placed of placedIn(source)) {
    const { node, kind, names, statement } = placed;
    if (statement.type === 'ExportDefaultDeclaration') {
      const word = kindOfDefault(node as ExportDefaultDeclarationKind, source.at);
      // A default-exported object literal has no head to quote — the whole of it
      // is a value, and a config object is a hundred lines of one.
      found.set('default', 'body' in node ? declarationAt(source, placed, word) : declarationOf(source, around(source, statement.start), word, ''));
    } else if (kind !== undefined) {
      const declaration = declarationAt(source, placed, kind);
      // Declaration merging gives a callable function its namespace members. The
      // callable remains the public head when a CommonJS `export =` names it.
      for (const name of names) if (kind !== 'namespace' || !found.has(name)) found.set(name, declaration);
    }
  }
  return found;
}

/**
 * Every declaration a file makes at its top level, under each name it binds and
 * in source order, for an export to find the one it declares: `const Kind` and
 * `type Kind` are two, and `export default function f` binds `f`.
 */
export function everyBindingIn(source: Source): Map<string, readonly Declaration[]> {
  const every = new Map<string, Declaration[]>();
  for (const placed of placedIn(source)) {
    if (placed.kind === undefined) continue;
    const declaration = declarationAt(source, placed, placed.kind);
    for (const name of placed.names) {
      const held = every.get(name);
      if (held === undefined) every.set(name, [declaration]);
      else held.push(declaration);
    }
  }
  return every;
}
