/**
 * The tests a change reaches through a Node program they started.
 *
 * The record holds which module started which program and nothing of what the
 * program loaded. The source index holds what it imports. A changed file the
 * program loads, at any depth, is then a reason to run every test that started
 * it, as it is for the declarers of a `/// <depends>` (`declared.ts`).
 */

// compass: variance-authority.reach.selection

import { append } from '@variance-authority/core/append';
import { idOf, type NodeId, type Relations } from '@variance-authority/core/relate';
import { loadedBy } from './declared.js';
import type { TestCoverageView } from './format-view.js';
import { startedAt } from './started-programs.js';
import { startsIn } from './unfollowed.js';

/** A test row that started a program behind a changed file. */
export interface StartedBehind {
  readonly test: number;
  /** The changed file, the program and the module that started it, each named once. */
  readonly trail: readonly string[];
}

/**
 * Asks which recorded tests started a program that is the changed file or loads
 * it. A program the index does not hold, or any program where the suite has no
 * graph, answers for its own file only.
 */
export function startedBehind(coverage: TestCoverageView, relations: Relations | undefined, root: string | undefined): (file: string) => readonly StartedBehind[] {
  const starters = new Map<string, { readonly test: number; readonly caller: string }[]>();
  const startsOf = startsIn(root);
  for (let test = 0; coverage.testStarted !== undefined && test < coverage.testPath.length; test += 1) {
    const { startedPrograms: started } = startedAt(coverage.testStarted, (id) => coverage.string(id), test);
    if (typeof started !== 'object') continue;
    for (const { caller, program } of startsOf(started)) if (program !== null) append(starters, program, { test, caller });
  }
  const nodeOf = (file: string): NodeId | undefined => (relations === undefined ? undefined : idOf(relations, 'file', file));
  const held = [...starters.keys()].map(nodeOf).filter((id): id is NodeId => id !== undefined);
  const behind = relations === undefined ? new Map<NodeId, readonly NodeId[]>() : loadedBy(relations, held);

  return (file) => {
    const id = nodeOf(file);
    const programs = id === undefined ? [] : (behind.get(id) ?? []).map((program) => relations!.names[program]!);
    return (programs.length === 0 ? [file] : programs).flatMap((program) =>
      (starters.get(program) ?? []).map(({ test, caller }) => ({
        test,
        trail: [file, program, caller].filter((name, at, trail) => name !== trail[at - 1]),
      })),
    );
  };
}
