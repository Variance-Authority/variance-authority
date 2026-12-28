// compass: variance-authority.reach
/**
 * What the last run of each test over uncommitted edits adds to a selection
 * made against the commits' record, and what it answers there.
 *
 * A test that failed, or did not finish, runs again whatever the change says.
 * One that passed over everything it rests on, as the disk holds it now, was
 * already run for this change, so it is left out, but only where each reason it
 * was named for is one its pass compared: `COMPARED` lists those, and a reason
 * added later keeps its tests. The native selector applies the same two rules
 * (`select_record.rs`).
 */

import { codeUnitOrder } from '@variance-authority/core/segment';
import type { ExecutionNarrowing, SelectionReason } from '@variance-authority/sense/narrowing';
import { ownRecord } from './suite-record.js';
import type { SelectGround, SelectInput } from './select.js';
import type { SuiteRequest } from './select-suite.js';

/** The reasons a pass compares: its regions, what it loads before them, the install, and what an import resolves to. */
const COMPARED: ReadonlySet<SelectionReason['kind']> = new Set(['region', 'precondition', 'reader', 'importer']);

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

/** The tests `ground` selects only for reasons a pass compares. */
export function comparedTests({ narrowing, unheld = [] }: Read): readonly string[] {
  // One the commits' record holds as unfinished runs again, whatever passed over an edit.
  const unfinished = new Set((narrowing.incomplete ?? []).filter((test) => !unheld.includes(test)));
  const reasons = new Map<string, boolean>();
  for (const { test, via } of narrowing.because ?? []) {
    reasons.set(test, reasons.get(test) !== false && via.length > 0 && via.every(({ kind }) => COMPARED.has(kind)));
  }
  return [...new Set([...narrowing.entered, ...unheld])].filter((test) => reasons.get(test) === true && !unfinished.has(test));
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
