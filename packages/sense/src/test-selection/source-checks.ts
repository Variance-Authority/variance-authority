/**
 * A run's checks section, with what each case declares read from its test
 * file. The read is the addon's; the judging is `checksOf`'s.
 */

// compass: variance-authority.reach

import { native } from '../addon.js';
import { checksOf, type RanCase } from './case-checks.js';
import type { ChecksSection } from './checks-record.js';
import type { ObservedCase } from './observed.js';

/**
 * The checks section of a run that ran `cases` under `root`, or `undefined`
 * where `checksOf` keeps none or the addon that reads the declarations is not
 * loaded: such a run kept no checks, which is not a run that missed none.
 *
 * A test file is read as the journeys walk reads it: one checked out as a
 * git-LFS pointer, or that the system will not read, throws with its reason.
 */
export function checksOfSource(root: string, cases: readonly RanCase[]): ChecksSection | undefined {
  const declared = native()?.declaredChecks?.(root, cases.map(({ file, name }) => ({ file, name })));
  return declared === undefined ? undefined : checksOf(cases, declared);
}

/**
 * The checks section of the cases a driver observed, or `undefined` for none
 * and for the share of a run one process holds (`partial`): the last share to
 * land would replace what the others' cases entered.
 */
export function checksOfObserved(root: string, observed: readonly ObservedCase[], partial?: true): ChecksSection | undefined {
  if (observed.length === 0 || partial === true) return undefined;
  return checksOfSource(root, observed.map((one) => ({
    file: one.file,
    name: one.name,
    ...(one.project === undefined ? {} : { project: one.project }),
    attempts: one.attempts,
    entered: one.checks ?? [],
  })));
}
