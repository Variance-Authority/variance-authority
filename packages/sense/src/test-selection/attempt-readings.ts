/**
 * The readings of each attempt of the cases a driver saw settle in more than
 * one source, as the record's readings section lays them. A Playwright retry
 * runs in a fresh worker, and the stage joins the workers' cases into one: the
 * case index keeps that union, and the attempts are read apart here.
 */

import { append } from '@variance-authority/core/append';
import { native, nativeRefusal } from '../addon.js';
import type { ModuleId } from '../instrument/index.js';
import { AMBIENT, caseIds, caseKey, ownedExecutionIndexFrom } from './cases.js';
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
  // The case index numbers the run's cases by these coordinates, so a copy
  // that shares its name with another is named here as it is there.
  const parents = caseIds(observed.filter((one) => one.name !== AMBIENT || one.id !== AMBIENT));
  // Each attempt's case and number, by the attempt's coordinate: never read
  // back from the id the index gives it, which numbers copies of one name.
  const of = new Map<string, { readonly parent: string; readonly at: number }>();
  const attempts: ObservedCase[] = observed.flatMap((one) => (one.tries ?? []).map((attempt, at): ObservedCase => {
    const tried: ObservedCase = {
    file: one.file,
    name: `${one.name}${TRY}${at + 1}`,
    id: `${one.id}${TRY}${at + 1}`,
    ...(one.project === undefined ? {} : { project: one.project }),
    ...(attempt.stopped === undefined ? {} : { stopped: attempt.stopped }),
    ...(attempt.lines === undefined ? {} : { lines: attempt.lines }),
    journal: attempt.journal,
    };
    of.set(caseKey(tried), { parent: parents.get(caseKey(one))!, at: at + 1 });
    return tried;
  }));
  if (attempts.length === 0) return undefined;
  const lay = native()?.attemptReadings;
  if (lay === undefined) throw new Error(`reading a retried case's attempts requires the Sense native addon: ${nativeRefusal() ?? 'the loaded addon has no `attemptReadings`'}`);
  const owned = ownedExecutionIndexFrom(caseJournals(attempts), modules);
  const ids = caseIds(attempts);
  const cases = new Map<string, { readonly id: string; readonly at: number }[]>();
  for (const attempt of attempts) {
    const { parent, at } = of.get(caseKey(attempt))!;
    append(cases, parent, { id: ids.get(caseKey(attempt))!, at });
  }
  return lay(
    encodeAsSetExecutionIndex(owned.index, owned.owners, owned),
    [...cases].map(([id, tried]) => ({ id, attempts: tried.sort((left, right) => left.at - right.at).map((attempt) => attempt.id) })),
  );
}
