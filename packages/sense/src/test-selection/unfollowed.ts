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
 * Inline code, an installed command, a script nothing parses: the graph reads
 * no closure there. A declaration of something other than the test's programs
 * is its author's word for what that one loads, reported as such, and no word
 * answers for a program the change itself touches.
 */

// compass: variance-authority.reach

import { extname, relative, resolve, sep } from 'node:path';
import { EDGE_KINDS, idOf, type Relations } from '@variance-authority/core/relate';
import { emittedFrom, isFile } from '../emitted.js';
import { CODE_EXTENSIONS } from '../language.js';
import type { StartedProgram, StartedPrograms } from './started-programs.js';

const DEPENDS = EDGE_KINDS.indexOf('depends');
const CODE: ReadonlySet<string> = new Set(CODE_EXTENSIONS);

/** One started program nothing answers for, built output read as its source. */
export interface UnfollowedProgram extends StartedProgram {
  /**
   * `undeclared`: a source file no declaration names. `unread`: the graph reads
   * no closure for it and nothing says what it loads. `changed`: the same, and
   * the change touches the program, which no declaration answers for.
   */
  readonly why: 'undeclared' | 'unread' | 'changed';
}

/** What keeps a whole row from ruling its test out: the programs nothing answers for, or that nobody watched. */
export type UnfollowedStarts = readonly UnfollowedProgram[] | 'unwatched';

/** One recorded test its row cannot rule out, and why. */
export interface UnfollowedTest {
  readonly test: string;
  readonly started: UnfollowedStarts;
}

/** One recorded test ruled out on its author's word for what these programs load. */
export interface VouchedTest {
  readonly test: string;
  readonly started: readonly StartedProgram[];
}

/** One test's starts, read: what is open, and what rests on a declaration nothing can check. */
export interface StartsRead {
  readonly open: UnfollowedStarts;
  readonly vouched: readonly StartedProgram[];
}

/** Reads the starts of any number of tests against one tree's declarations and the files a change touches. */
export function unfollowedIn(
  relations: Relations | undefined,
  root: string | undefined,
  changing: Iterable<string>,
): (test: string, started: StartedPrograms | undefined) => StartsRead {
  const changed = new Set(changing);
  // A source the change removed is still what its output was built from.
  const gone = new Set(root === undefined ? [] : [...changed].map((file) => resolve(root, file)));
  const emitted = root === undefined ? undefined : emittedFrom((path) => gone.has(path) || isFile(path));
  const sourceOf = (file: string): string => {
    const source = root === undefined ? undefined : emitted?.(resolve(root, file));
    return typeof source === 'string' ? relative(root!, source).split(sep).join('/') : file;
  };
  const follows = (file: string): boolean =>
    CODE.has(extname(file)) && relations !== undefined && idOf(relations, 'file', file) !== undefined;

  return (test, started) => {
    if (started === undefined) return { open: 'unwatched', vouched: [] };
    const starts = started === 'unwatchable' ? [] : startsIn(started, sourceOf);
    const programs = new Set(starts.map(({ program }) => program));
    const open: UnfollowedProgram[] = [];
    const vouched: StartedProgram[] = [];
    for (const start of starts) {
      const { caller, program } = start;
      const declared = new Set([test, caller].flatMap((file) => declaredBy(relations, file)));
      if (program !== null && follows(program)) {
        if (!declared.has(program)) open.push({ ...start, why: 'undeclared' });
      } else if (program !== null && changed.has(program)) open.push({ ...start, why: 'changed' });
      else if ([...declared].some((file) => !programs.has(file))) vouched.push(start);
      else open.push({ ...start, why: 'unread' });
    }
    return { open, vouched };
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
function declaredBy(relations: Relations | undefined, file: string): readonly string[] {
  const id = relations === undefined ? undefined : idOf(relations, 'file', file);
  if (relations === undefined || id === undefined) return [];
  const { offset, target, kind } = relations.depends;
  const named: string[] = [];
  for (let edge = offset[id]!; edge < offset[id + 1]!; edge += 1) {
    if (kind[edge] === DEPENDS) named.push(relations.names[target[edge]!]!);
  }
  return named;
}
