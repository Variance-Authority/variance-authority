/**
 * The tests a change cannot be ruled out of, because each started a Node
 * program and nothing says what that program loads.
 *
 * A program runs in a process the record never enters, so a test's row is
 * silent about its modules. A `/// <depends path>` naming the program, in the
 * module that starts it or in the test, answers for it: selection then reads
 * the program's own closure (`declared.ts`). The declaration is read from the
 * tree the question is asked of, since it may have come or gone since the run.
 *
 * Inline code, an installed command, a script nothing parses, one that loads by
 * a name built at run time: the graph reads no whole closure there, and a declaration of another file does not say that the
 * file is all the program loads. Such a program stays open.
 */

// compass: variance-authority.reach

import { extname } from 'node:path';
import { EDGE_KINDS, idOf, type Relations } from '@variance-authority/core/relate';
import { CODE_EXTENSIONS } from '../language.js';
import { sourceNamed } from './built-names.js';
import type { StartedProgram, StartedPrograms } from './started-programs.js';

const DEPENDS = EDGE_KINDS.indexOf('depends');
const CODE: ReadonlySet<string> = new Set(CODE_EXTENSIONS);

/** One started program nothing answers for, built output read as its source. */
export interface UnfollowedProgram extends StartedProgram {
  /**
   * `undeclared`: a source file no declaration names. `unread`: the graph reads
   * no whole closure for it, so no declaration can answer for it.
   */
  readonly why: 'undeclared' | 'unread';
}

/** What keeps a whole row from ruling its test out: the programs nothing answers for, or that nobody watched. */
export type UnfollowedStarts = readonly UnfollowedProgram[] | 'unwatched';

/** One recorded test its row cannot rule out, and why. */
export interface UnfollowedTest {
  readonly test: string;
  readonly started: UnfollowedStarts;
}

/** Reads the starts of any number of tests against one tree's declarations. */
export function unfollowedIn(
  relations: Relations | undefined,
  root: string | undefined,
): (test: string, started: StartedPrograms | undefined) => UnfollowedStarts {
  const built = root === undefined ? undefined : sourceNamed(root);
  const sourceOf = (file: string): string => built?.(file) ?? file;
  const follows = (graph: Relations, file: string): boolean => {
    const id = CODE.has(extname(file)) ? idOf(graph, 'file', file) : undefined;
    return id !== undefined && graph.unknown[id] !== 1;
  };

  return (test, started) => {
    if (started === undefined) return 'unwatched';
    if (started === 'unwatchable') return [];
    return startsIn(started, sourceOf).flatMap((start): readonly UnfollowedProgram[] => {
      const { caller, program } = start;
      if (program === null || relations === undefined || !follows(relations, program)) return [{ ...start, why: 'unread' }];
      return [test, caller].some((file) => declaredBy(relations, file).includes(program)) ? [] : [{ ...start, why: 'undeclared' }];
    });
  };
}

/** Each start once, both its paths read as their source. */
function startsIn(started: readonly StartedProgram[], sourceOf: (file: string) => string): readonly StartedProgram[] {
  const held = new Map<string, StartedProgram>();
  for (const { caller, program } of started) {
    const start = { caller: sourceOf(caller), program: program === null ? null : sourceOf(program) };
    held.set(`${start.caller}\0${start.program ?? ''}`, start);
  }
  return [...held.values()];
}

/** The files `file` names with a `/// <depends>`. */
function declaredBy(relations: Relations, file: string): readonly string[] {
  const id = idOf(relations, 'file', file);
  if (id === undefined) return [];
  const { offset, target, kind } = relations.depends;
  const named: string[] = [];
  for (let edge = offset[id]!; edge < offset[id + 1]!; edge += 1) {
    if (kind[edge] === DEPENDS) named.push(relations.names[target[edge]!]!);
  }
  return named;
}
