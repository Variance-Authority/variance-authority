/**
 * The Node programs a test started whose imports selection cannot all read.
 *
 * A program runs in a process the record never enters, so a test's row is
 * silent about its modules. Where the source index reads the program whole, a
 * change to one of them runs the test (`started-behind.ts`). Inline code, an
 * installed command, and a program that is or loads, at any depth, a script
 * nothing parses or a module that loads by a name built at run time have no
 * whole closure to read. Such a gap is the same for every change, so it is no
 * reason to run the test for this one: it is named, and a `/// <depends>` on
 * the source the program loads connects the two.
 */

// compass: variance-authority.reach

import { extname } from 'node:path';
import { EDGE_KINDS, RUNTIME_EDGES, dependentsOf, idOf, type NodeId, type Relations } from '@variance-authority/core/relate';
import { CODE_EXTENSIONS } from '../language.js';
import { sourceNamed } from './built-names.js';
import type { StartedProgram, StartedPrograms } from './started-programs.js';

const CODE: ReadonlySet<string> = new Set(CODE_EXTENSIONS);
const ASSET = EDGE_KINDS.indexOf('asset');
const DEPENDS = EDGE_KINDS.indexOf('depends');

/**
 * A program selection cannot read whole. `declared` where the test, the module
 * that starts it or the program carries a `/// <depends>`: a change to what that
 * names is followed, and nothing says it names all the program loads.
 */
export interface UnfollowedProgram extends StartedProgram {
  readonly declared?: true;
}

/** The programs of one test selection cannot read, or that nobody watched for them, which one run answers. */
export type UnfollowedStarts = readonly UnfollowedProgram[] | 'unwatched';

/** One recorded test that started what selection cannot follow. */
export interface UnfollowedTest {
  readonly test: string;
  readonly started: UnfollowedStarts;
}

/** Reads the starts of any number of tests against one tree's source. */
export function unfollowedIn(
  relations: Relations | undefined,
  root: string | undefined,
): (started: StartedPrograms | undefined, test: string) => UnfollowedStarts {
  const startsOf = startsIn(root);
  let open: Uint8Array | undefined;
  const follows = (file: string): boolean => {
    const id = relations !== undefined && CODE.has(extname(file)) ? idOf(relations, 'file', file) : undefined;
    return id !== undefined && (open ??= loadingUnread(relations!))[id] !== 1;
  };
  const declares = (file: string | null): boolean => {
    const id = relations === undefined || file === null ? undefined : idOf(relations, 'file', file);
    if (id === undefined) return false;
    const { offset, kind } = relations!.depends;
    return kind.subarray(offset[id]!, offset[id + 1]!).includes(DEPENDS);
  };

  return (started, test) => {
    if (started === undefined) return 'unwatched';
    if (started === 'unwatchable') return [];
    return startsOf(started)
      .filter(({ program }) => program === null || !follows(program))
      .map((start) => ([test, start.caller, start.program].some(declares) ? { ...start, declared: true } : start));
  };
}

/**
 * Marks every file whose run loads one the index could not read whole, itself
 * included: one with an import it could not read (`Relations.unknown`), or a
 * script without an extension, which Node runs and no reader opens. A module
 * loads any other file no reader opens as data, and data imports nothing.
 */
function loadingUnread(relations: Relations): Uint8Array {
  const { offset, kind } = relations.dependents;
  const unread: NodeId[] = [];
  for (let id: NodeId = 0; id < relations.names.length; id += 1) {
    const script = extname(relations.names[id]!) === '' && kind.subarray(offset[id]!, offset[id + 1]!).includes(ASSET);
    if (relations.unknown[id] === 1 || script) unread.push(id);
  }
  return dependentsOf(relations, unread, { through: RUNTIME_EDGES }).mask;
}

/** Reads each start of a list once, built output named as its source. */
export function startsIn(root: string | undefined): (started: readonly StartedProgram[]) => readonly StartedProgram[] {
  const built = root === undefined ? undefined : sourceNamed(root);
  const sources = new Map<string, string>();
  const sourceOf = (file: string): string => {
    let source = sources.get(file);
    if (source === undefined) sources.set(file, (source = built?.(file) ?? file));
    return source;
  };
  return (started) => {
    const held = new Map<string, StartedProgram>();
    for (const { caller, program } of started) {
      const start = { caller: sourceOf(caller), program: program === null ? null : sourceOf(program) };
      held.set(`${start.caller}\0${start.program ?? ''}`, start);
    }
    return [...held.values()];
  };
}
