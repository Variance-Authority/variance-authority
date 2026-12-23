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
 * A program the graph holds no file for has no name to check: inline code, an
 * installed command, a file the test writes. A declaration of something other
 * than the test's other programs is then its author's word for it.
 */

// compass: variance-authority.reach

import { relative, resolve, sep } from 'node:path';
import { EDGE_KINDS, idOf, type Relations } from '@variance-authority/core/relate';
import { emittedFrom } from '../emitted.js';
import type { TestCoverageView } from './format-view.js';
import { startedAt, type StartedPrograms } from './started-programs.js';

const DEPENDS = EDGE_KINDS.indexOf('depends');

/** One program a test started that no declaration names, both paths read as their source. */
export interface UnfollowedProgram {
  readonly caller: string;
  /** Null where the program is no file the graph holds. */
  readonly program: string | null;
}

/** What keeps a whole row from ruling its test out: the programs nobody declared, or that nobody watched. */
export type UnfollowedStarts = readonly UnfollowedProgram[] | 'unwatched';

/** One recorded test its row cannot rule out, and why. */
export interface UnfollowedTest {
  readonly test: string;
  readonly started: UnfollowedStarts;
}

/** What a snapshot says one test started, or that its runner cannot be watched. */
export function startsOf(coverage: TestCoverageView, test: number): StartedPrograms | undefined {
  // The JVM agent writes the layout that holds no durations, and starts no Node process anybody could watch.
  if (coverage.testDuration === undefined) return 'unwatchable';
  return startedAt(coverage.testStarted, (id) => coverage.string(id), test).startedPrograms;
}

/** Reads the starts of any number of tests against one tree's declarations. */
export function unfollowedIn(relations: Relations | undefined, root: string | undefined): (test: string, started: StartedPrograms | undefined) => UnfollowedStarts {
  const emitted = root === undefined ? undefined : emittedFrom();
  const sourceOf = (file: string): string => {
    const source = root === undefined ? undefined : emitted?.(resolve(root, file));
    return typeof source === 'string' ? relative(root!, source).split(sep).join('/') : file;
  };
  const held = (file: string): string | null => {
    const source = sourceOf(file);
    return relations !== undefined && idOf(relations, 'file', source) !== undefined ? source : null;
  };

  return (test, started) => {
    if (started === undefined) return 'unwatched';
    if (started === 'unwatchable' || started.length === 0) return [];
    const starts = started.map(({ caller, program }) => ({ caller: sourceOf(caller), program: program === null ? null : held(program) }));
    const programs = new Set(starts.map(({ program }) => program));
    const own = declaredBy(relations, test);
    const seen = new Set<string>();
    return starts.filter(({ caller, program }) => {
      const declared = [...own, ...(caller === test ? [] : declaredBy(relations, caller))];
      if (program === null ? declared.some((file) => !programs.has(file)) : declared.includes(program)) return false;
      const key = `${caller}\0${program ?? ''}`;
      return !seen.has(key) && seen.add(key) !== undefined;
    });
  };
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
