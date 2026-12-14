/**
 * The readings of each attempt of the cases a driver saw settle in more than
 * one source, as the record's readings section lays them. A Playwright retry
 * runs in a fresh worker, and the stage joins the workers' cases into one: the
 * case index keeps that union, and the attempts are read apart here.
 */

import { native, nativeRefusal } from '../addon.js';
import type { ModuleId } from '../instrument/index.js';
import { ownedExecutionIndexFrom } from './cases.js';
import { encodeAsSetExecutionIndex } from './execution-set-format.js';
import type { CapturedModule } from './instrumented-modules.js';
import { caseJournals, type ObservedCase } from './observed.js';

/** Between a case's name and its attempt's number, where no name has it. */
const TRY = '\u0000';

/**
 * The readings section of every attempt of each case in `observed` that holds
 * its {@link ObservedCase.tries}, the last attempt first; absent when none
 * does. Each attempt is folded as a case of its own over `modules`, from its
 * own journal alone: the file's ambient work is in neither side, so it tells
 * no attempt from another.
 */
export function retriedReadings(observed: readonly ObservedCase[], modules: ReadonlyMap<ModuleId, CapturedModule>): Buffer | undefined {
  const attempts: ObservedCase[] = observed.flatMap((one) => (one.tries ?? []).map((attempt, at): ObservedCase => ({
    file: one.file,
    name: `${one.name}${TRY}${at + 1}`,
    id: `${one.id}${TRY}${at + 1}`,
    ...(one.project === undefined ? {} : { project: one.project }),
    ...(attempt.stopped === undefined ? {} : { stopped: attempt.stopped }),
    ...(attempt.lines === undefined ? {} : { lines: attempt.lines }),
    journal: attempt.journal,
  })));
  if (attempts.length === 0) return undefined;
  const lay = native()?.attemptReadings;
  if (lay === undefined) throw new Error(`reading a retried case's attempts requires the Sense native addon: ${nativeRefusal() ?? 'the loaded addon has no `attemptReadings`'}`);
  const owned = ownedExecutionIndexFrom(caseJournals(attempts), modules);
  const cases = new Map<string, { readonly id: string; readonly at: number }[]>();
  for (const { id } of owned.index.tests) {
    const cut = id.lastIndexOf(TRY);
    const of = id.slice(0, cut);
    cases.set(of, [...(cases.get(of) ?? []), { id, at: Number(id.slice(cut + 1)) }]);
  }
  return lay(
    encodeAsSetExecutionIndex(owned.index, owned.owners, owned.lines),
    [...cases].map(([id, tried]) => ({ id, attempts: tried.sort((left, right) => left.at - right.at).map((attempt) => attempt.id) })),
  );
}
