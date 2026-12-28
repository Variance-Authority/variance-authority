// compass: variance-authority.reach
/**
 * What the last run of each test over uncommitted edits adds to a selection
 * made against the commits' record, and what it answers there.
 *
 * A test that failed, or did not finish, runs again whatever the change says.
 * One that passed over everything it rests on, as the disk holds it now, was
 * already run for this change, so it is left out. Which tests a pass discharges
 * is the native addon's answer, for this selector and the native one alike.
 */

import { codeUnitOrder } from '@variance-authority/core/segment';
import type { Obligation } from '@variance-authority/sense/commit-runs';
import type { ExecutionNarrowing } from '@variance-authority/sense/narrowing';
import { ownRecord } from './suite-record.js';
import type { SelectGround, SelectInput } from './select.js';
import type { SuiteRequest } from './select-suite.js';

type Read = Extract<SelectGround, { kind: 'read' }>;

/** The local record a selection reads: this checkout's own, or the one beside a record it was given. */
export async function localRecordFor(request: SuiteRequest): Promise<string> {
  const { localRecordOf } = await import('@variance-authority/sense/commit-runs');
  return localRecordOf(request.record ?? request.execution ?? (await ownRecord(request.root, request.suite)));
}

/** `input`, with each test in `failed` run whatever the change says. */
export function withFailures(input: SelectInput, failed: readonly string[]): SelectInput {
  if (failed.length === 0 || input.ground.kind === 'before') return input;
  const { fell, ground } = input;
  if (fell !== undefined) return { ...input, fell: { ...fell, tests: [...merged(fell.tests, failed)], partial: [...merged(fell.partial, failed)] } };
  if (ground.kind !== 'read') return input;
  const apart = new Set(failed);
  const rest = (tests: readonly string[]) => tests.filter((test) => !apart.has(test));
  const { narrowing, mainline, unrecorded, unheld } = ground;
  return {
    ...input,
    ground: {
      ...ground,
      ...(unrecorded === undefined ? {} : { unrecorded: rest(unrecorded) }),
      ...(unheld === undefined ? {} : { unheld: rest(unheld) }),
      ...(mainline === undefined ? {} : { mainline: { ...mainline, tests: rest(mainline.tests) } }),
      narrowing: { ...narrowing, whole: rest(narrowing.whole), entered: rest(narrowing.entered), incomplete: merged(narrowing.incomplete, failed) },
    },
  };
}

/** The tests `ground` selects, as `localEntries` is asked about them: which of them a pass discharges is its answer. */
export function obligations({ narrowing, unheld = [] }: Read): readonly Obligation[] {
  const incomplete = new Set(narrowing.incomplete);
  const unrowed = new Set(unheld);
  const reasons = new Map<string, string[]>();
  // A reason reached by nothing is listed as a kind of its own.
  for (const { test, via } of narrowing.because ?? []) {
    reasons.set(test, [...(reasons.get(test) ?? []), ...(via.length === 0 ? [''] : via.map(({ kind }) => kind))]);
  }
  return [...new Set([...narrowing.entered, ...unheld])].map((test) => ({
    test,
    kinds: reasons.get(test) ?? [],
    incomplete: incomplete.has(test),
    unheld: unrowed.has(test),
  }));
}

/** `ground` without the tests in `held`, which passed over this change already. */
export function withoutHeld(ground: Read, held: readonly string[]): Read {
  if (held.length === 0) return ground;
  const passed = new Set(held);
  const rest = (tests: readonly string[]) => tests.filter((test) => !passed.has(test));
  const { narrowing, distances, unheld = [], unrecorded = [] } = ground;
  const unheldPassed = new Set(unheld.filter((test) => passed.has(test)));
  const left: ExecutionNarrowing = {
    ...narrowing,
    entered: rest(narrowing.entered),
    whole: merged(narrowing.whole, narrowing.entered.filter((test) => passed.has(test))),
    // Only a test the commits' record lacks: one it holds as unfinished there runs, whatever passed here.
    ...(narrowing.incomplete === undefined ? {} : { incomplete: narrowing.incomplete.filter((test) => !unheldPassed.has(test)) }),
    ...(narrowing.because === undefined ? {} : { because: narrowing.because.filter(({ test }) => !passed.has(test)) }),
  };
  return {
    ...ground,
    narrowing: left,
    ...(distances === undefined ? {} : { distances: distances.filter(({ test }) => !passed.has(test)) }),
    unheld: rest(unheld),
    unrecorded: merged(unrecorded, [...unheldPassed]),
  };
}

function merged(tests: readonly string[] | undefined, more: readonly string[]): readonly string[] {
  return [...new Set([...(tests ?? []), ...more])].sort(codeUnitOrder);
}
