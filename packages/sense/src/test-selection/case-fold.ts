import type { FreshCases, LaidRun } from './case-landing.js';
import type { ModuleId } from '../instrument/index.js';
import { native } from '../addon.js';
import type { CapturedModule } from './instrumented-modules.js';
import { caseKey, type CaseCoordinate } from './cases.js';
import type { RecordedAttempt } from './attempts-record.js';
import { triedAttempts, type CaseAttempts } from './case-attempts.js';
import { UNLIMITED, UNTIMED, type CaseDurations, type CaseLimits } from './case-durations.js';
import type { EyesSection } from './eyes-record.js';
import { foldModules, whyAbsent } from './native-modules.js';
import type { Reading } from './readings.js';

/** A run's case journals, folded into the case index's bytes. */
export interface CaseFold {
  readonly bytes: Buffer;
  /** The number of times every journal was replayed: one per module slice. */
  readonly passes: number;
  /** Logical test-to-region pairs represented by the compact sets. */
  readonly crossings: number;
  /** How many cases the index names. */
  readonly cases: number;
  /** The cases that opened Eyes journals and what they handed over; absent when none did. */
  readonly eyes?: EyesSection;
  /** How each attempt of each case ended, one row for a case run once; absent when the runner's report counted no attempts. */
  readonly attempts?: readonly RecordedAttempt[];
  /** The readings of each attempt of every case the journals say settled more than once; absent when none did. */
  readonly retried?: Buffer;
}

/** What the runner reported beside the journals, and how much of the relation one slice holds. */
export interface CaseFoldOptions {
  /** Each case's duration as the runner reported it; absent, no case is timed. */
  readonly durations?: CaseDurations | undefined;
  /** Each case's limit, where the runner reports it only outside the case. */
  readonly limits?: CaseLimits | undefined;
  /** Each case's attempts as the runner reported them; absent, the run keeps none. */
  readonly tried?: CaseAttempts | undefined;
  /** Readings of files other than their own, joined into that file's record. */
  readonly readings?: ReadonlyMap<ModuleId, Reading>;
  /** Bytes of the test-by-region relation one module slice may hold. */
  readonly budget?: number;
}

/**
 * Fold the case journals in `directory` over `modules` into the case index's
 * bytes. The addon reads and replays the journals a module slice at a time
 * (`native/src/case_run.rs`); what only the runner knows — durations, limits,
 * attempts — is asked of the caller by each case it names. The fold itself runs
 * off the JavaScript thread, so a caller that starts it early overlaps it with
 * its own work and awaits it when the bytes are due.
 *
 * Materializing every case's crossings as objects first cost the reporter 8.6
 * times the time and 20 times the heap on a 200-case run over a thousand
 * ambient modules.
 */
export async function foldCases(
  directory: string,
  root: string,
  modules: ReadonlyMap<ModuleId, CapturedModule>,
  options: CaseFoldOptions = {},
): Promise<CaseFold> {
  const open = native()?.openCaseJournals;
  if (open === undefined) throw new Error(`the case fold requires the Sense native addon: ${whyAbsent('openCaseJournals')}`);
  const journals = open(directory, root);
  const cases = journals.cases();
  const durations = options.durations ?? UNTIMED;
  const limits = options.limits ?? UNLIMITED;
  const readings = [...(options.readings ?? new Map<ModuleId, Reading>())].map(([id, reading]) => ({
    id,
    target: reading.id,
    // `lands` is sparse, and `map` keeps a hole a hole: `Array.from` visits it.
    lands: Array.from(reading.lands, (land) => land ?? 0xFFFF_FFFF),
  }));
  const folding = journals.fold(
    foldModules(modules),
    readings,
    cases.map((held) => durations(held.file, held.name, held.runner) ?? Number.NaN),
    cases.map((held) => limits(held.file, held.name) ?? Number.NaN),
    options.budget,
  );
  const coordinates = cases.map((held): CaseCoordinate => ({
    file: held.file,
    name: held.name,
    id: held.runner,
    ...(held.project == null ? {} : { project: held.project }),
  }));
  const ids = new Map(coordinates.map((coordinate, at) => [caseKey(coordinate), cases[at]!.id]));
  const attempts = triedAttempts(coordinates, ids, options.tried, root);
  const looked = journals.eyes();
  const eyes: EyesSection | undefined = looked === null ? undefined : {
    watched: looked.watched,
    journals: looked.journals.map((row) => ({ case: row.case, attempt: row.attempt, journal: JSON.parse(row.journal) })),
  };
  const folded = await folding;
  return {
    bytes: folded.bytes,
    passes: folded.passes,
    crossings: folded.crossings,
    cases: cases.length,
    ...(eyes === undefined ? {} : { eyes }),
    ...(attempts === undefined ? {} : { attempts }),
    ...(folded.attempts == null ? {} : { retried: folded.attempts }),
  };
}

/**
 * A run's case journals, folded a slice at a time by {@link foldCases}, as the
 * case index a reporter lays into its record; `undefined` when the run learned
 * nothing of its cases, which leaves the record's as they were.
 *
 * An index naming no case says no case walks any line, so a run without cases
 * lays one only when it knows that: its every test was skipped, as `allSkipped`
 * says its runner reported, or a file of it finished. Only a finished file's
 * earlier cases are retired; a file whose hooks were skipped too is not `complete`
 * and keeps them.
 */
export async function freshCases(folding: Promise<CaseFold>, run: LaidRun, allSkipped: boolean): Promise<FreshCases | undefined> {
  const folded = await folding;
  // Projects that loaded none of this seam's modules wrote no journal: laid
  // anyway, their run would seem to have replaced the cases of its files.
  if (folded.cases === 0 && !allSkipped && !run.tests.some((test) => test.complete)) return undefined;
  return {
    fresh: folded.bytes,
    run: {
      tests: run.tests,
      ...(run.commit === undefined ? {} : { commit: run.commit }),
      ...(folded.attempts === undefined ? {} : { attempts: folded.attempts }),
      ...(folded.retried === undefined ? {} : { retried: folded.retried }),
    },
    ...(folded.eyes === undefined ? {} : { eyes: folded.eyes }),
  };
}
