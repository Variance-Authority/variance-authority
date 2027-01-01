/**
 * Names a file declares and does not export, answered rather than refused.
 *
 * Every export list stops at what a file hands out, and a file keeps most of
 * what it declares to itself: the helper a function calls, the constant beside
 * it. A caller who typed such a name exactly is not wrong about the name, and
 * `git grep` would find it at once. The source index harvested every top-level
 * declaration of every file it parsed, and every function a function's body
 * declares, so the declaration is read from there.
 */

// compass: variance-authority.report.agent-surface

import { aliasesOf, declaredOf, type DeclaredName } from '@variance-authority/sense/names';
import type { Said } from './held-sentence.js';
import type { AliasMatch, DeclaredMatch, DeclaredRead, HeldMatch, Matches, MatchingFiles } from './search-matches.js';
import { boundOf, SLOT } from './declaration-key.js';
import { isUnnamedContainer } from './members.js';

/** How many declarations of one name `symbol` writes out before it counts the rest. */
export const DECLARED_CAP = 5;

/** What the source index says about declarations, or why it says nothing. */
type Declarations =
  | { readonly names: readonly DeclaredName[]; readonly unread: readonly string[] }
  | { readonly refused: string };

/** Source before tests before stories, then where they were written. */
const KIND_ORDER = { source: 0, test: 1, story: 2 } as const;

/**
 * The declarations `query` names — exactly, or held in the name given
 * `containing` — in `files` when they are named, read off the source index of
 * `root`, source first.
 */
export function declarations(
  root: string | undefined,
  query: string,
  options: { readonly containing?: boolean; readonly files?: Iterable<string> } = {},
): Declarations {
  if (root === undefined) return { refused: 'this host named no checkout to read the source index of' };
  let read: ReturnType<typeof declaredOf>;
  try {
    read = declaredOf(root, query, options);
  } catch (error) {
    return { refused: `${error instanceof Error ? error.message : String(error)}; run \`variance index\`` };
  }
  if (read === undefined) return { refused: 'no source index is published; run `variance index`' };
  // Stable, so the index's file-then-line order holds within a kind.
  // `default` is no binding a file can keep: the index reads a default export's declaration by it, and that is exported. A member may be called it.
  const names = read.names.filter((one) => one.name !== SLOT || isMember(one)).sort((left, right) => KIND_ORDER[left.fileKind] - KIND_ORDER[right.fileKind]);
  return { names, unread: read.unread };
}

/** One declaration, as a `search` line writes it. */
export function declaredLine(held: DeclaredMatch): string {
  const said = held.summary === undefined ? '' : ` — ${held.summary}`;
  return `${held.name} [${held.kind}] — ${held.package ?? 'the repository'} · ${held.at}:${held.line}${said}`;
}

/** One member or function inside a function, as a `search` line writes it, under what holds it. */
export function heldLine(held: HeldMatch): string {
  const where = `— ${held.package ?? 'the repository'} · ${held.at}:${held.line}`;
  if (held.on === undefined) return `${held.name} [${held.kind}] inside ${held.holder === undefined ? `the function written at ${held.at}:${held.holderLine}` : `\`${held.holder}\``} ${where}`;
  return isUnnamedContainer(held.on) ? `${held.name} [${held.kind}] on ${held.on} ${where}` : `${held.on}.${held.name} [${held.kind}] ${where}`;
}

/** One import that binds the name, as a `search` line writes it. */
export function aliasLine(alias: AliasMatch): string {
  return importLine(alias, alias.imported, alias.local);
}

/** One import, saying the export as `named`, with its own spelling when that differs. */
function importLine(alias: Pick<AliasMatch, 'at' | 'line' | 'imported' | 'specifier' | 'type'>, named: string, local: string): string {
  return `${alias.at}:${alias.line} imports \`${named}\`${named === alias.imported ? '' : ` (its \`${alias.imported}\`)`} as \`${local}\` from '${alias.specifier}'${alias.type ? ' (type only)' : ''}`;
}

/** How many files `unreadLine` names before it counts the rest. */
const UNREAD_NAMED = 3;

/** The first files of `files`, then how many more there are. */
const firstNamed = (files: readonly string[]): string => {
  const more = files.length - UNREAD_NAMED;
  return `${files.slice(0, UNREAD_NAMED).join(', ')}${more > 0 ? ` and ${more} more` : ''}`;
};

/**
 * The sentence that says some files' declarations were not read, and which,
 * or nothing when every file's were. Absent means no source index was read.
 * Indexing again reads none of them: a file
 * is declined by its size or its bytes, or its reader did not harvest it.
 */
export function unreadLine(unread: readonly string[] | undefined): readonly string[] {
  if (unread === undefined) return ['no source index was read, so a name no file exports is not known'];
  if (unread.length === 0) return [];
  const files = unread.length === 1 ? '1 file' : `${unread.length} files`;
  return [`The declarations of ${files} were not read into the source index, so a name declared there is not known: ${firstNamed(unread)}.`];
}

/** Whether a function's body declares it, rather than its file's top level. */
const isNested = (one: Pick<DeclaredName, 'holderLine'>): boolean => one.holderLine !== undefined && one.holderLine !== null;

/**
 * The declarations whose names hold `query`, as the `search` section lists
 * them: the first `cap`, source first, in `files` when an area named them;
 * nothing when no checkout was named or its index could not be read. A name
 * that is the query as written comes first, the same name in another case
 * second, every name only holding it after them, and a doc alone saying it last. Members and functions
 * inside a function are `held`, every one, ordered the same way, and `exact`
 * counts the ones at its head that are the question. `file` receives each
 * top-level match's coordinates before the display cap.
 */
export function declaredMatches(
  root: string | undefined,
  query: string,
  files: Iterable<string> | undefined,
  cap: number,
  told: (one: DeclaredRead) => DeclaredMatch,
  filesOf?: MatchingFiles,
): { readonly declared: Matches<DeclaredMatch> & { readonly unread: readonly string[] }; readonly held: readonly HeldMatch[]; readonly exact: number } | undefined {
  const read = declarations(root, query, files === undefined ? { containing: true } : { containing: true, files });
  if ('refused' in read) return undefined;
  // Stable, so the index's order holds within each.
  const spelled = (one: DeclaredName): string => (isMember(one) ? `${one.on}.${one.name}` : one.name);
  const lowered = query.toLowerCase();
  const written = (one: DeclaredName): number => exactness(one.name, query) ?? exactness(spelled(one), query) ?? (spelled(one).toLowerCase().includes(lowered) ? 2 : 3);
  const names = [...read.names].sort((left, right) => written(left) - written(right));
  const top = names.filter((one) => !isNested(one) && !isMember(one));
  const held = names.filter((one) => isNested(one) || isMember(one));
  filesOf?.((file) => { for (const one of top) file(one.at, one.line); });
  return {
    declared: { total: top.length, shown: top.slice(0, cap).map(declaredMatch).map(told), unread: read.unread },
    held: held.map(heldMatch),
    exact: held.filter((one) => written(one) < 2).length,
  };
}

/**
 * The imports in `files`, when an area named them, that bind `query` as written
 * to an export of another name, and a declaration of another name too: a default
 * import that says its declaration's own name renames nothing. Nothing when the
 * index does not read.
 */
export function aliasMatches(root: string | undefined, query: string, files: ReadonlySet<string> | undefined): readonly AliasMatch[] | undefined {
  if (root === undefined) return undefined;
  try {
    return aliasesOf(root, query)
      ?.filter((alias) => (files === undefined || files.has(alias.at)) && (alias.to == null || boundOf(root, { at: alias.to, name: alias.imported })?.name !== query))
      .map((alias) => ({
        source: 'alias',
        local: query,
        imported: alias.imported,
        specifier: alias.specifier,
        ...(alias.by === '' ? {} : { package: alias.by }),
        at: alias.at,
        line: alias.line,
        type: alias.type,
      }));
  } catch {
    // An index that does not read answers nothing here; `declared` says so for the search.
    return undefined;
  }
}

/**
 * How exactly a name is the question, as every `search` list ranks it: 0 as
 * written, 1 the same name in another case, nothing when it only holds it.
 */
export function exactness(written: string, question: string): 0 | 1 | undefined {
  if (written === question) return 0;
  return written.toLowerCase() === question.toLowerCase() ? 1 : undefined;
}

/** Whether it is a member of a container. */
const isMember = (one: Pick<DeclaredName, 'on'>): boolean => one.on !== undefined && one.on !== null;

/** One member or function inside a function, as a `search` section holds it. */
const heldMatch = (one: DeclaredName): HeldMatch => ({
  source: 'held',
  name: one.name,
  kind: one.kind,
  ...(isMember(one) ? { on: one.on! } : {}),
  ...(one.holder === undefined || one.holder === null ? {} : { holder: one.holder }),
  ...(isNested(one) ? { holderLine: one.holderLine! } : {}),
  ...(one.by === '' ? {} : { package: one.by }),
  at: one.at,
  line: one.line,
});

/** One declaration, as a `search` section holds it. */
export const declaredMatch = (one: DeclaredName): DeclaredRead => ({
  source: 'declared',
  name: one.name,
  kind: one.kind,
  ...(one.by === '' ? {} : { package: one.by }),
  at: one.at,
  line: one.line,
  ...(one.doc === undefined || one.doc === null ? {} : { doc: one.doc }),
});

/** A declaration a row prints: what `said` makes of the doc the index recorded; nothing when it recorded none. */
export function declaredTold(said: Said): (one: DeclaredRead) => DeclaredMatch {
  return ({ doc, ...match }) => {
    const summary = doc === undefined ? undefined : said(doc);
    return summary === undefined ? match : { ...match, summary };
  };
}
