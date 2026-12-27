/**
 * One file's outgoing requests and published names, without resolving anything.
 *
 * The {@link Read} every language reader fills, and the module reader `oxc`
 * backs. The boundary between "this file says it depends on `./x`" and "`./x` is
 * that file over there" is deliberate: resolution needs a disk and a resolution
 * algorithm, and this needs neither, so every rule about what counts as an edge
 * is assertable against a string. The other readers sit in the native addon —
 * `native/read/src/style.rs` and `native/read/src/languages/` — and everything below the
 * headings here is about the module one.
 *
 * ## A request is not a name
 *
 * `import { Card, type Props } from './ui'` binds `Card` on an `imports`
 * request and `Props` on a `type` request. Both name `./ui`, but the runtime
 * and the importing file's TypeScript project can resolve it to different
 * files. Re-exports group names by the same rule, so fifty value exports
 * from one module share one request.
 *
 * So a request carries the specifier **as written** and the bindings hang off
 * it. The specifier survives resolution on purpose: a bare one that resolves to
 * nothing is the package this file depends on, and that question has no answer
 * once the string has been thrown away for a file id.
 *
 * ## Why the module record and not the tree
 *
 * `.module` is the ES module record the parser computed while it parsed — every
 * static import and every re-export, with the imported, local and exported name
 * of each binding. The tree is walked only for what the record does not hold:
 * top-level declarations, the mocks a test writes, and the loads a module calls
 * for. The record lists no `require`, and gives an `import()` only as a span of
 * text, so `import()`, `require()`, `module.require()` and
 * `import x = require()` are read off the tree, in the walk that reads the
 * members a module takes off a namespace.
 *
 * Everything returned is a string or a small object copied out, so the parse
 * result is garbage once its file is read: a scan holds findings, not trees.
 *
 * ## What this cannot read
 *
 * A missed edge is not a smaller answer; it is a **wrong** one. A file whose
 * imports this cannot enumerate may import the file that just changed, and
 * "I found no imports" spelled as "it imports nothing" hides that.
 *
 * So this refuses to guess, and says so instead. `unknown` is set, with its
 * reason, when:
 *
 * | shape | why |
 * |---|---|
 * | the parser reported an error | the record may be truncated at the error |
 * | `import(x)` where `x` is not a literal | the target is a runtime value |
 * | a `require(…)` this could not read as a literal | same, and invisible to the module record |
 *
 * The reason is recorded for whoever reports on the scan, and nothing is widened
 * for it: the edges this did read stay edges, and the one it could not is left
 * to the recorded run, which sees the module load whatever expression named it.
 * A graph that stood in for the missing edge by depending on everything would
 * put one `require(name)` in front of every question the repository asks.
 *
 * A literal `require('./x')` is *not* in that table: it is read and becomes an
 * edge, which is what keeps a CommonJS corner of a repository in the graph.
 *
 * `export * from './x'` is not in that table either, and the distinction is the
 * point. The *edge* is known — it is `./x`, right there. What is unknown is this
 * file's export set, which is a fact about names and is carried as one: an
 * `Export` with no `exported`. Treating it as an unknown edge list would report
 * every barrel in the repository as unreadable over an edge it states, and
 * barrels are most of them.
 */

import type { ParserOptions } from 'oxc-parser';
import type { EdgeKind } from '@variance-authority/core/relate';
import { native, nativeRefusal } from './addon.js';
import type { BindingMember, MemberDeclaration, OwnUse, SourceSize } from './cache.js';
import { isTypeOnly, type SourceSymbol, type TextSpan } from './harvest.js';
import type { ImportDiff } from './taint/index.js';
import { lineOfStart, lineStarts } from './test-selection/line-starts.js';

/**
 * The imported name of a default import, and the exported name of a default
 * export. Not a legal identifier, so it cannot collide with a written one.
 */
export const DEFAULT_NAME = 'default';

/** The imported name of a namespace object — `import * as ns`, `export * as ns`. */
export const NAMESPACE_NAME = '*';

export interface Binding {
  /**
   * The name under which the module this came from publishes it.
   *
   * `DEFAULT_NAME` for a default import and `NAMESPACE_NAME` for a namespace
   * object, so every binding has a name and none of them is a written one.
   */
  readonly imported: string;

  /** The name bound in this file. Differs from `imported` only for an alias. */
  readonly local: string;

  /** `import type { x }` and `import { type x }` alike. */
  readonly type: boolean;

  /**
   * The 1-based line the statement binding it is written on.
   *
   * A barrel can group names from several statements in one request. Each
   * binding keeps the line of the statement that names it.
   */
  readonly line: number;
}

export interface Request {
  /** As written. Unresolved — `./x`, `@scope/pkg`, `../theme.css`. */
  readonly value: string;

  /**
   * What the whole request is, for the file-level edge.
   *
   * Every request in a declaration file is `type`. In an implementation,
   * `import type` and `export type` make only a `type` request. An inline
   * type name belongs to a separate `type` request alongside the runtime one.
   */
  readonly kind: EdgeKind;

  /**
   * What this request binds, one entry per name.
   *
   * A side-effect import binds no names. So does the runtime request for
   * `import { type T } from './x'`, which can load `./x` under
   * `verbatimModuleSyntax`. A bare `export *` republishes an open set of
   * names, and a dynamic `import()` binds nothing the module record sees.
   */
  readonly bindings: readonly Binding[];

  /**
   * The 1-based line this request is first written on.
   *
   * For re-exports grouped across statements, each binding keeps its own line.
   */
  readonly line: number;

  /**
   * Whether the reader derived this specifier rather than read it.
   *
   * Python is the language that needs it: `from a.b import c` names three
   * modules that might exist — `a`, `a.b`, and `a.b.c` if `c` is a submodule
   * rather than a name `a/b/__init__.py` defines — and nothing in the statement
   * says which. Emitting only what is written misses a tenth of the first-party
   * edges in a real repository (`native/read/src/languages/python.rs`),
   * so the rest are derived and marked.
   *
   * A guess that resolves is an ordinary edge. A guess that does not is
   * **silence**: not an unresolved specifier, not a hole, not an `unknown`.
   * That is the whole point of the flag — {@link Read.unknown} exists because a
   * specifier nobody could follow means a surface nobody looked at, and a guess
   * nobody could follow means only that the reader guessed, which is not a
   * surface at all. Setting it on anything a file actually wrote would turn a
   * real hole into a silent one, which is the failure this package refuses.
   */
  readonly guessed?: boolean;

  /**
   * Whether the reader asked for the whole specifier as the item it names,
   * one prefix of a path that does not say where its modules end, such as
   * `crate::map::Map::new` or `com.example.util.Counter`: it lands only on the
   * file it names exactly, and is silent elsewhere, as a guess is
   * (`native/src/resolve_rust.rs`, `native/src/resolve_jvm.rs`).
   */
  readonly item?: boolean;

  /**
   * Whether the item's binding is a name the file's scope holds, as an
   * import's is. Java asks a package imported on demand, `import p.*;`, for
   * each type name the body uses, `p.Units` bound to `Units`: it lands only on
   * the file it names, and every line that uses `Units` is its use. An item
   * without it is a reference at its own line alone.
   */
  readonly binds?: boolean;

  /**
   * Whether `value` is a pattern an `import.meta.glob` wrote rather than a
   * specifier: each file it matches is an edge, and matching none is no hole.
   * A call with several patterns makes a request for each.
   */
  readonly glob?: boolean;

  /**
   * Set on an `export … from`: what it binds it passes on, and takes for no
   * use of its own. Every `reexports` request carries it, and a `type` one
   * does when an export passes on types, including inline type names.
   */
  readonly republishes?: true;
}

export interface Export {
  /**
   * The name this file publishes.
   *
   * Absent for `export * from './x'`, where the set is whatever the other file
   * publishes and is not knowable from these bytes. Absent is not empty: a
   * consumer asking whether this file exports `Card` must follow `from` rather
   * than answer no.
   */
  readonly exported?: string;

  /**
   * The name this file binds it under, when it binds one.
   *
   * A declaration's own name for `export const x` and `export default function
   * Named() {}`, and the identifier written for `export default name` when this
   * file declares it or imports it as a namespace. Absent for a default that is
   * an expression or an anonymous declaration, and for a name republished
   * `from` another module, since neither binds a name here. A name imported and
   * exported as the default, `import a from 'm'; export default a`, is
   * republished: `from` and `imported` say where it comes from.
   */
  readonly local?: string;

  /** The specifier it was republished from, when it was republished. */
  readonly from?: string;

  /** The name under which that module publishes it. */
  readonly imported?: string;

  /** `export type { x }`, `export { type x }`, `export type * from './x'`. */
  readonly type: boolean;

  /**
   * The 1-based line the statement publishing it is written on.
   *
   * Carried for the same reason a binding's is: a reader that has been told a
   * name exists needs somewhere to open, and this is the only line anything
   * records for a name no manifest publishes. It is the export statement, which
   * for `export { x }` at the foot of a file is not where `x` is declared —
   * whoever needs the declaration has the file and can ask for it.
   */
  readonly line: number;
  /** The complete export statement, for a name declared outside this workspace. */
  readonly signature?: TextSpan;
  /** The doc block attached to that export statement. */
  readonly doc?: TextSpan;

  /**
   * The roles its doc declares with `@testOnly` or `@production`.
   *
   * Read off the export statement's doc, or for `export { x }` off the doc of
   * the statement declaring `x`. Absent when the doc declares neither. Both at
   * once is a contradiction the reader keeps, so the check can name it.
   */
  readonly roles?: readonly DeclaredRole[];

  /**
   * A key of the object literal `export =` or `module.exports =` assigns at the
   * top level, which CommonJS hands out as the module itself. Read on a
   * best-effort basis: what an importer's `default` is, the reader does not say.
   */
  readonly assigned?: true;

  /** The line {@link line} names, as the read saw it, its line end dropped; absent when the reader kept none. */
  readonly lineText?: string;
}

/**
 * A role a doc comment settles for a name: `testOnly` means only tests may run
 * it, `production` means it ships however many tests use it.
 */
export type DeclaredRole = 'testOnly' | 'production';

export interface Read {
  readonly requests: readonly Request[];

  /** Every name this file publishes. Absent when it publishes nothing. */
  readonly exports?: readonly Export[];

  /** Top-level declarations reduced while the AST is already resident. */
  readonly symbols?: readonly SourceSymbol[];

  /** The declarations were read, including when the file declares none. */
  readonly harvested?: true;

  /** The component names the file declares, sorted. Absent when it declares none. */
  readonly declares?: readonly string[];

  /** What the file mocks and loads for real, read off the same tree. Recorded, never applied. */
  readonly mocks?: ImportDiff;

  /** Every line that uses a name the file declares at its top level or binds by an import. Absent when there are none. */
  readonly ownUses?: readonly OwnUse[];

  /** Every member of an interface, a type literal or a class the file declares. Absent when it declares none. */
  readonly memberDeclarations?: readonly MemberDeclaration[];

  /** Every name read off a binding a named import takes. Absent when there are none. */
  readonly bindingMembers?: readonly BindingMember[];

  /**
   * Why this file's requests are not the whole set, when they are not. An import
   * or export whose specifier holds a lone surrogate is one such reason: no text
   * holds it, and the module record leaves it out.
   */
  readonly unknown?: string;

  /** How big the module is. */
  readonly size?: SourceSize;

  /** The module's own doc comment, inside its marks, as `Parsed.doc` says. */
  readonly doc?: TextSpan;
}

/** Extensions the module reader claims. Everything else is somebody else's. */
export const MODULE_EXTENSIONS = ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs'];

/**
 * 1-based line numbers from offsets, over one file's text.
 *
 * Built once per file and searched, rather than counted per request: a barrel
 * makes hundreds of requests and counting newlines for each one is quadratic on
 * exactly the largest files. The same structure, for the same reason, is behind
 * [`package/doc.ts`](https://github.com/Variance-Authority/variance-authority/blob/main/packages/package/src/doc.ts).
 */
export function linesOf(contents: string): (offset: number) => number {
  const starts = lineStarts(contents);
  return (offset) => lineOfStart(starts, offset) + 1;
}

/**
 * One module's requests, published names, symbols and mocks, read by the native
 * addon (`native/read/src/read.rs`) from text the caller already holds. There is one
 * module reader and it is the native one, so a machine the addon did not reach
 * cannot read a module and says why rather than reading it some other way.
 */
export function readModule(file: string, contents: string): Read {
  const addon = native();
  if (addon === undefined) {
    throw new Error(`sense: reading ${file} needs the native addon, which did not load: ${nativeRefusal()}`);
  }
  return JSON.parse(addon.readSource(file, contents)) as Read;
}

/**
 * The exports of `read` that hand out a value, an `export *` among them. A
 * name declared only as a type is none, however its export is written.
 */
export function valueExports(read: Pick<Read, 'exports' | 'symbols'>): readonly Export[] {
  const types = new Set((read.symbols ?? []).filter(({ kind }) => isTypeOnly(kind)).map(({ name }) => name));
  return (read.exports ?? []).filter(({ type, local }) => !type && (local === undefined || !types.has(local)));
}

/**
 * The dialect `readModule` reads `file` in, as `parseSync`'s options take it:
 * JSX on for `.js`, `.mjs` and `.cjs`, where oxc's extension default reads it
 * as an error. Nothing for a file it does not claim.
 */
export function dialectOf(file: string): Pick<ParserOptions, 'lang' | 'sourceType'> {
  const addon = native();
  if (addon?.parseDialect === undefined) {
    throw new Error(`sense: parsing ${file} needs the native addon's dialect: ${nativeRefusal() ?? 'build the scanner again'}`);
  }
  return addon.parseDialect(file) ?? {};
}

/**
 * A stylesheet value no repository file can be behind. `url(#gradient)` is a
 * fragment; a module's `#polyfill` is a subpath import ([`requestOf`](./specifier.ts)).
 */
export function isExternal(value: string): boolean {
  return ['data:', 'http:', 'https:', '//', '#'].some((prefix) => value.startsWith(prefix));
}
