/**
 * Where a member is declared and used, which no import names.
 *
 * A method or property of an interface, a type literal or a class is reached
 * through a value, never imported, so the module graph lists nobody who
 * declares or calls one. Its declarations are a fact of the parse: the scan
 * records every member each file declares, on the container that holds it,
 * and this reads the ones by one name off the source index.
 *
 * So are its uses where the line writes the value's type: a binding annotated
 * as the container, a cast to it, an object literal written as one, a pattern
 * destructuring one. The scan records the type's name as each file writes it,
 * and the index joins that name to the declaration through the import that
 * binds it, so each use is listed under the one declaration it belongs to,
 * whatever other container shares the member's name.
 *
 * A value whose type the line does not write — inferred from a call, a
 * generic, a subtype, a JSX attribute, a utility type — has the type a type
 * checker gives it, and none runs here. Type resolution is the checker's of the
 * declaration's language, TypeScript's for JavaScript and TypeScript, so the
 * answer says where its own reading stops and names the declaration to ask
 * that checker's find-references about, rather than copying a type rule or
 * passing a text search off as the uses.
 */

// compass: variance-authority.report.agent-surface

import type { Use } from '@variance-authority/package/help';
import {
  LANGUAGES,
  type LanguageId,
  languageOf,
  memberDeclarationsOf,
  membersReadOf,
} from '@variance-authority/sense/names';

/** The declarations of a member by one name. */
export interface Members {
  /** The member asked for, without the container a dotted name puts it on. */
  readonly member: string;
  /** The container a dotted name puts the member on, as written. */
  readonly on?: string;
  /** Each declaration, `by` the container it is on. */
  readonly declared: readonly Use[];
  /**
   * Each declaration on a named container, in `declared`'s order, with every
   * line that uses the member through a value written as that container, `by`
   * the package and how it uses it.
   */
  readonly used: readonly { readonly declared: Use; readonly uses: readonly (Use & { readonly how: string })[] }[];
  /** Why the declarations were not read, when they were not. */
  readonly unread?: string;
  /**
   * The languages of the files the source index holds whose members the scan
   * does not record, by name; absent when the declarations were not read.
   */
  readonly elsewhere?: readonly string[];
}

/** Whether a container is told by what it is, having no name to write. */
export const isUnnamedContainer = (by: string): boolean => /^a (?:type literal|class)$/u.test(by);

/** Identifiers joined by dots: the only names that write a container's member. */
const MEMBER_PATH = /^[\p{ID_Start}$_][\p{ID_Continue}$\u200C\u200D]*(?:\.[\p{ID_Start}$_][\p{ID_Continue}$\u200C\u200D]*)+$/u;


/**
 * The member a name asks for and the container it is on: `Tree.chainsTo` is
 * `chainsTo` on `Tree`, read off the last dot as written, never resolved. A
 * name that is no path of identifiers, `src/tax.ts` or `@acme/kit`, asks for
 * itself.
 */
export function memberName(name: string): { readonly member: string; readonly on?: string } {
  if (!MEMBER_PATH.test(name)) return { member: name };
  const dot = name.lastIndexOf('.');
  return { member: name.slice(dot + 1), on: name.slice(0, dot) };
}

/**
 * What each language whose members the scan does not record, or records only
 * in part, is called in a sentence. A stylesheet declares no members, so it
 * has no name here, and a component's scripts are read whole; Java's members are read from its top-level and member
 * types, and not from a local or an anonymous class.
 */
const UNREAD_MEMBERS: Readonly<Record<Exclude<LanguageId, 'module' | 'style' | 'component'>, string>> = {
  python: 'Python files',
  rust: 'Rust files',
  java: 'Java local and anonymous classes',
  kotlin: 'Kotlin files',
  swift: 'Swift files',
};

/**
 * What of the files by these `extensions` the scan does not record members
 * of, by name, in the order a reader is looked for.
 */
function unreadMemberLanguages(extensions: readonly string[]): readonly string[] {
  const held = new Set(extensions.map(languageOf));
  return LANGUAGES.filter((id): id is keyof typeof UNREAD_MEMBERS => held.has(id) && id in UNREAD_MEMBERS).map((id) => UNREAD_MEMBERS[id]);
}

/** The languages whose members were not read, within `files` when given; none when the source index does not read. */
export function membersUnreadOf(root: string, name: string, files?: ReadonlySet<string>): readonly string[] {
  try {
    const found = memberDeclarationsOf(root, name);
    return unreadMemberLanguages(found === undefined ? [] : files === undefined ? found.extensions : [...files]);
  } catch {
    // A question's other readings say why the index does not read.
    return [];
  }
}

/**
 * Where a reading of the member asked for stops, given the languages `elsewhere`
 * names: members are read from JavaScript and TypeScript files and Java top-level
 * and member types only, so a member of the rest is their language server's to find, beside any
 * declaration the answer lists. Nothing when there are none, or the
 * declarations were not read.
 */
export function membersStop(members: Members): string | undefined {
  const languages = members.elsewhere ?? [];
  if (languages.length === 0) return undefined;
  const there = members.declared.length === 0 ? 'there' : 'there too';
  return `${unread(languages)}: if \`${members.member}\` is a member ${there}, ask their language server's workspace symbols for it, then its find-references on the declaration.`;
}

/** Existing member coverage qualifications for a canonical file-set answer. */
export function membersUnread(members: Members): readonly string[] {
  const stop = membersStop(members);
  return [
    ...(members.unread === undefined ? [] : [`member declarations: ${members.unread}`]),
    ...(stop === undefined ? [] : [stop]),
  ];
}

/** Where a search for words stops, given the same languages: its question may be a phrase, so it names no member. */
export function unreadStop(languages: readonly string[]): string | undefined {
  return languages.length === 0 ? undefined : `${unread(languages)}: a member there is for their language server's workspace symbols to find.`;
}

const unread = (languages: readonly string[]): string => {
  const named = languages.length === 1 ? languages[0]! : `${languages.slice(0, -1).join(', ')} and ${languages.at(-1)!}`;
  return `Members are read from ${READ_FROM} only, and this workspace's ${named} were not read for them`;
};

/** What the scan records members of, as a sentence names it. */
export const READ_FROM = 'JavaScript and TypeScript files and Java top-level and member types';

/**
 * How much of `file`'s members the scan records: all of them, those of its
 * types but not of a class declared in a method body or written as an
 * anonymous one, or none. A stylesheet, and a file in no language the scan
 * reads, declares no member, so none of its is missing.
 */
export function membersReadIn(file: string): 'all' | 'types' | 'none' {
  const language = languageOf(file);
  return language === undefined || language === 'style' ? 'all' : membersReadOf(language);
}

/** The kinds the index stores for a declaration that may hold members: a type, a class or a module. */
const HOLDERS = new Set(['actor', 'annotation', 'class', 'enum', 'extension', 'interface', 'module', 'namespace', 'object', 'protocol', 'record', 'struct', 'trait', 'union']);

/** Whether a declaration of `kind` may hold members, which a language whose members the scan does not read leaves out. */
export function holdsMembers(kind: string): boolean {
  return HOLDERS.has(kind);
}

/**
 * Why a member of `file` may be missing from its list, when the scan records
 * none of its members; nothing when it records those of its types, as the
 * list holds no class declared in code, whose members alone go unread.
 */
export function membersNotReadIn(file: string): string | undefined {
  return membersReadIn(file) === 'none' ? `the index reads members from ${READ_FROM} only, so none of this file's is listed` : undefined;
}

/** `N places`, in words a sentence takes. */
export function places(count: number): string {
  return `${count} ${count === 1 ? 'place' : 'places'}`;
}
