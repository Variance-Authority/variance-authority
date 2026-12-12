/**
 * The members the source index records, read from the addon: every
 * declaration of a member by its name, the lines that use each, and the
 * members one container declares.
 */

// compass: variance-authority.report.agent-surface

import { entry, onIndex } from './help-reading.js';
import { sourceIndexPath } from './source-index.js';

/** One declaration of a member, `on` the interface, type alias or class that holds it. */
export interface MemberSite {
  readonly at: string;
  readonly line: number;
  /** The package of the file, or empty when no package holds it. */
  readonly by: string;
  readonly kind: 'source' | 'story' | 'test';
  /** The container's name, or `a type literal` or `a class` when it has none. */
  readonly on: string;
  /** The declared line, trimmed; absent when the record kept none. */
  readonly text?: string;
  /** The doc comment above the declaration, cut to its words; absent when it has none. */
  readonly doc?: string;
  /**
   * Every line that uses the member through a value whose type is written as
   * the container, by file in code units, then by line; absent for a
   * container with no name, which no line can write.
   */
  readonly uses?: readonly MemberUseSite[];
  /** The files that import its container and whose use lines are not read, in code units; empty when every importer's are. */
  readonly unread: readonly string[];
}

/** The declarations of a member by one name, and the extensions of the files the index holds. */
export interface MemberDeclarations {
  readonly sites: readonly MemberSite[];
  readonly extensions: readonly string[];
}

/** One member a container declares: its name, its line, and that line's text. */
export interface ContainerMember {
  readonly name: string;
  readonly line: number;
  /** The line as the read the index recorded saw it, its line end dropped; absent when the index kept none. */
  readonly text?: string | null;
}

/** One line that uses a member, and how. */
export interface MemberUseSite {
  readonly at: string;
  readonly line: number;
  /** The package of the file, or empty when no package holds it. */
  readonly by: string;
  readonly kind: 'source' | 'story' | 'test';
  readonly how: 'destructure' | 'implement' | 'read' | 'write';
}

/**
 * Every declaration of a member named `name` the index at `index` records: a
 * property or method signature, a class method, property or accessor, or a
 * constructor parameter property, each on its interface, type alias or class.
 * The scan records them with each file's parse, for the languages
 * `readsMembers` names, so beside them are the distinct extensions of the
 * files the index holds, dot included, in code units, which `languageOf`
 * names. Ordered by file in code units, then by line; `undefined` when no
 * index was published. Throws when the index does not read.
 */
export function memberDeclarationsOf(root: string, name: string, index: string = sourceIndexPath(root)): MemberDeclarations | undefined {
  return onIndex(index, (opened) => entry('memberDeclarationsOf')(root, opened, name)) ?? undefined;
}

/**
 * Every member the interface, type alias or class named `on` declares in
 * `file`, repo-relative, by line, as the newest parse the index at `index`
 * holds of the file records them: a property or method signature, a class
 * method, property or accessor, or a constructor parameter property. A member
 * of a type literal inside the container is the literal's. `undefined` when no
 * index was published; throws when the index does not read.
 */
export function membersOn(root: string, file: string, on: string, index: string = sourceIndexPath(root)): readonly ContainerMember[] | undefined {
  return onIndex(index, (opened) => entry('membersOnOf')(opened, file, on)) ?? undefined;
}
