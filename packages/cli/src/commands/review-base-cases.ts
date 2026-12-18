// compass: variance-authority/runtime/attention
/**
 * The cases a review compares the change with, and the case names a test file
 * gained or lost against them.
 */

import type { ExecutionTest } from '@variance-authority/sense/test-selection';
import { OperatorError } from '../exit.js';
import { readExecutionTests, replacedCases } from './execution-input.js';
import type { MainlineRecord } from './mainline-base.js';
import type { ReviewFile } from './review.js';

/**
 * The case names, by test file, the change is compared with: those of the
 * index `--against` names or the mainline published, or the ones the latest
 * run replaced. Absent when none was named and the run replaced none. Only the
 * cases are read: a name is all a case is compared by, and a large index's
 * regions hold every crossing.
 */
export async function baseCases(
  against: string | undefined,
  from: string,
  mainline: MainlineRecord | undefined,
): Promise<ReadonlyMap<string, ReadonlySet<string>> | undefined> {
  if (against === undefined) {
    const replaced = replacedCases(from);
    return replaced === undefined ? undefined : namesByFile(replaced);
  }
  try {
    return namesByFile(await readExecutionTests(against));
  } catch (error) {
    const named = mainline === undefined
      ? `\`--against ${against}\``
      : `the cases mainline ${mainline.mainline} published with its record of "${mainline.suite}", kept at ${against},`;
    throw new OperatorError(`${named} could not be read (${error instanceof Error ? error.message : String(error)}).`);
  }
}

/** The case names of each test file, read once for every file a review compares. */
export function namesByFile(tests: readonly ExecutionTest[]): ReadonlyMap<string, ReadonlySet<string>> {
  const names = new Map<string, Set<string>>();
  for (const test of tests) {
    const held = names.get(test.file);
    if (held === undefined) names.set(test.file, new Set([test.name]));
    else held.add(test.name);
  }
  return names;
}

/**
 * Case names a test file declares now and did not before, and the reverse.
 *
 * Only for a file the base holds cases for, or a file the change created. A
 * file the base never ran is not a file whose every case is new.
 */
export function casesMoved(
  file: string,
  held: ReadonlyMap<string, ReadonlySet<string>> | undefined,
  now: ReadonlyMap<string, ReadonlySet<string>>,
  created: boolean,
): ReviewFile['cases'] | undefined {
  const after = now.get(file) ?? new Set<string>();
  const before = held?.get(file) ?? new Set<string>();
  if (before.size === 0 && !created) return undefined;
  if (before.size === 0 && after.size === 0) return undefined;
  return {
    added: [...after].filter((name) => !before.has(name)).sort(),
    removed: [...before].filter((name) => !after.has(name)).sort(),
  };
}
