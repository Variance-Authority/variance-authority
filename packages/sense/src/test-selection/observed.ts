/**
 * What a driver observed, and how two of them are one observation.
 *
 * Here rather than in `journal.ts` because the fold has more than one caller:
 * a run that records through one process joins a page to its heads, and a run
 * recorded by several joins the processes as well. Both are the same question
 * — two rows for one owner is a duplicate the encoder refuses to intern — and
 * an answer that lived beside either caller would be reimplemented beside the
 * other.
 */

import { codeUnitOrder } from '@variance-authority/core/segment';
import { INSTRUMENTATION_ID, type ModuleId } from '../instrument/index.js';
import { AMBIENT, type CaseJournal } from './cases.js';
import type { ObservedAttempt } from './attempts-record.js';
import type { ObservedEyes } from './eyes-record.js';
import type { CoveragePrecondition } from './coverage.js';
import type { ExecutedModule, ExecutionJournal } from './probes.js';
import { joinedStarts, type SaidStarts } from './started-programs.js';
import { summedPhases, type FilePhases } from './reported-time.js';

/** One subject's window in the page, as the driver observed it. */
export interface ObservedSubject {
  /**
   * Who the crossings belong to: a subject id for a story, a test file for a
   * Playwright page.
   *
   * Spec 0028 divides these on purpose. Storybook is an execution surface this
   * tool owns, so a story may be selected individually; a Playwright page
   * crossing joins the test file the runner would have to execute anyway.
   */
  readonly owner: string;
  readonly journal: ExecutionJournal;
  /**
   * Inputs whose identity this observation depended on: the story file, the
   * spec file, a fixture. A changed precondition retires the observation rather
   * than aging it, and a changed file that no module answers for selects every
   * observation it governs.
   */
  readonly preconditions?: readonly CoveragePrecondition[];
  /**
   * False when the subject did not finish — a story that never rendered, a test
   * that failed. An incomplete observation contributes crossings and may never
   * justify an exclusion.
   */
  readonly complete?: boolean;
  /**
   * Milliseconds the runner reported for this owner's tests in this source,
   * never a clock of the driver's. Absent from a source that timed nothing —
   * a head reports crossings, not time — so a join sums what its sources carry.
   */
  readonly duration?: number;
  /**
   * Where that time went, as the source timed it: for a story, the preview's
   * load, the story file's and the render. Absent from a source that timed
   * none, as `duration` is, and summed across sources as it is.
   */
  readonly phases?: FilePhases;
  /**
   * When the runner started this owner's tests, in milliseconds since the
   * epoch, by the runner's own clock. A join keeps the earliest one its
   * sources carry.
   */
  readonly start?: number;
  /**
   * The worker lane that ran this owner's tests, counted from 0: the lane of
   * its earliest attempt. A join keeps the lane of the source with the earliest
   * start, and the first lane given where none carries a start.
   */
  readonly lane?: number;
  /**
   * The Node programs this owner's tests started, as `CoverageTest` holds them,
   * or `unwatched` from a process that ran them and was not watched. Absent from
   * a source with nothing to say: a head, or a session beside a watching fixture.
   */
  readonly startedPrograms?: SaidStarts;
}

/**
 * One individual case's window, where the driver can tell them apart.
 *
 * A story is one of these for free — the driver shows it on its own — and a
 * Playwright test is one whenever the fixture drains at its teardown. The
 * module half is the same journal an {@link ObservedSubject} carries; what is
 * added is the coordinate, because the index names a case by where it is
 * declared and not by the runner's position for it.
 *
 * This is beside the snapshot and never inside it. The snapshot answers *which
 * files must run*, and a case is finer than anything a runner can be asked to
 * execute. It is also never free: a suite of a hundred thousand small cases
 * writes a hundred thousand rows nobody will ask about, which is why every seam
 * that can write one asks first.
 */
export interface ObservedCase {
  /** The file that declares the case, repository-relative. */
  readonly file: string;
  /** The declaration path inside that file. Never empty — empty is the ambient bucket. */
  readonly name: string;
  /** Unique within the run. Two drains under one id are one case read twice. */
  readonly id: string;
  /** {@link CaseCoordinate.project}: absent when the run names none. */
  readonly project?: string;
  /** {@link ExecutionTest.stopped}: absent when the driver cannot say how the case settled. */
  readonly stopped?: boolean;
  /** {@link ExecutionTest.duration}: the runner's milliseconds, summed over the attempts this source saw. */
  readonly duration?: number;
  /** {@link ExecutionTest.limit}: the runner's milliseconds, the longest of the attempts this source saw. */
  readonly limit?: number;
  /**
   * What the case said it arranged, as {@link CaseJournal.said}: sites named
   * from the checkout, absent where the driver never listened.
   */
  readonly said?: CaseJournal['said'];
  readonly journal: ExecutionJournal;
  /**
   * The test line that first reached each region of `journal`, as
   * {@link CaseJournal.lines}: absent where the driver did not cut the test
   * file.
   */
  readonly lines?: CaseJournal['lines'];
  /**
   * The paths the case's pages visited and what it called on each, as
   * {@link CaseJournal.visits}: absent where the driver kept none.
   */
  readonly visits?: CaseJournal['visits'];
  /** The endpoints the case's pages asked, as {@link CaseJournal.endpoints}: absent where the driver kept none. */
  readonly endpoints?: CaseJournal['endpoints'];
  /**
   * The Eyes journals the case handed over, one per attempt this source saw.
   * Absent when the case composed no Eyes, which is not the same as a journal
   * that recorded nothing.
   */
  readonly eyes?: readonly ObservedEyes[];
  /**
   * How each attempt this source saw ended, as its runner said it. Absent when
   * the driver does not hear attempts end, which is not a case that ran once.
   */
  readonly attempts?: readonly ObservedAttempt[];
  /**
   * Each attempt's own journal, in the order they ran, where more than one
   * source settled the case: a retry in a fresh worker. Absent where one
   * source did, whose `journal` is then all its attempts.
   */
  readonly tries?: readonly ObservedTry[];
}

/** One attempt of a case, as the source that ran it saw it. */
export interface ObservedTry {
  readonly stopped?: boolean;
  readonly journal: ExecutionJournal;
  readonly lines?: CaseJournal['lines'];
}

/**
 * What one owner entered, gathered across every window that fed it, kept apart
 * by the way each region was entered.
 *
 * Two windows of one owner are joined per way, never per list. A region one
 * window entered only while its module evaluated and another entered while
 * none did is a region the owner entered both ways, the same as one window
 * that entered it both ways ({@link ExecutedModule.again}). Joining `hits` and
 * `shared` alone reads it as entered while evaluating, and the owner loses the
 * call it made.
 */
export interface EnteredModules {
  readonly hits: Map<ModuleId, Set<number>>;
  /** Of `hits`, entered while a module was evaluating. */
  readonly shared: Map<ModuleId, Set<number>>;
  /** Of `hits`, entered while no module was evaluating. */
  readonly plain: Map<ModuleId, Set<number>>;
}

/** Nothing entered yet. */
export function enteredModules(): EnteredModules {
  return { hits: new Map(), shared: new Map(), plain: new Map() };
}

/** Fold one window's modules into what its owner entered. */
export function enterModules(entered: EnteredModules, modules: readonly ExecutedModule[]): void {
  const into = (held: Map<ModuleId, Set<number>>, id: ModuleId): Set<number> => {
    let ordinals = held.get(id);
    if (ordinals === undefined) held.set(id, (ordinals = new Set()));
    return ordinals;
  };
  for (const module of modules) {
    const hits = into(entered.hits, module.id);
    const shared = into(entered.shared, module.id);
    const plain = into(entered.plain, module.id);
    const evaluating = new Set(module.shared);
    for (const ordinal of module.hits) {
      hits.add(ordinal);
      if (!evaluating.has(ordinal)) plain.add(ordinal);
    }
    for (const ordinal of module.shared) shared.add(ordinal);
    for (const ordinal of module.again ?? []) plain.add(ordinal);
  }
}

/** What an owner entered as one window's modules, by id and by ordinal. */
export function modulesEntered(entered: EnteredModules): ExecutedModule[] {
  const sorted = (ordinals: Iterable<number>): number[] => [...ordinals].sort((a, b) => a - b);
  return [...entered.hits]
    .map(([id, ordinals]): ExecutedModule => {
      const shared = sorted(entered.shared.get(id) ?? []);
      const plain = entered.plain.get(id);
      const again = shared.filter((ordinal) => plain?.has(ordinal) === true);
      return { id, hits: sorted(ordinals), shared, ...(again.length === 0 ? {} : { again }) };
    })
    .sort((left, right) => codeUnitOrder(left.id, right.id));
}

/**
 * One row per owner, whatever realm saw it.
 *
 * A run records once. Two calls describing the same subject are two runs as far
 * as the merge is concerned, and the second retires the first — so a page's
 * crossings and every head's are one observation before anything is written.
 */
export function joinObservations(
  sources: readonly (readonly ObservedSubject[])[],
): readonly ObservedSubject[] {
  interface Held {
    readonly modules: EnteredModules;
    readonly preconditions: Map<string, CoveragePrecondition>;
    complete: boolean;
    instrumentation: string;
    duration?: number;
    phases?: FilePhases;
    start?: number;
    lane?: number;
    startedPrograms?: SaidStarts;
  }
  const byOwner = new Map<string, Held>();

  for (const subjects of sources) {
    for (const subject of subjects) {
      const held = byOwner.get(subject.owner) ?? {
        modules: enteredModules(),
        preconditions: new Map<string, CoveragePrecondition>(),
        complete: true,
        instrumentation: INSTRUMENTATION_ID,
      };
      enterModules(held.modules, subject.journal.modules);
      for (const precondition of subject.preconditions ?? []) {
        held.preconditions.set(precondition.name, precondition);
      }
      if (subject.complete === false) held.complete = false;
      if (subject.duration !== undefined) held.duration = (held.duration ?? 0) + subject.duration;
      if (subject.start !== undefined && (held.start === undefined || subject.start < held.start)) {
        held.start = subject.start;
        // The lane travels with the start it was read beside.
        if (subject.lane !== undefined) held.lane = subject.lane;
      } else if (subject.lane !== undefined && held.lane === undefined) held.lane = subject.lane;
      // The addon writes each start once.
      if (subject.startedPrograms !== undefined) {
        held.startedPrograms = held.startedPrograms === undefined ? subject.startedPrograms : joinedStarts(held.startedPrograms, subject.startedPrograms);
      }
      // Summed like the duration where two sources timed the owner; a source
      // that timed nothing — a head — leaves the other's phases standing.
      if (subject.phases !== undefined) {
        const phases = held.phases === undefined ? subject.phases : summedPhases(held.phases, subject.phases).phases;
        if (phases === undefined) delete held.phases;
        else held.phases = phases;
      }
      // A recipe that does not match this driver's has to survive the fold, or
      // the refusal it exists to trigger is folded away with it.
      if (subject.journal.instrumentation !== INSTRUMENTATION_ID) {
        held.instrumentation = subject.journal.instrumentation;
      }
      byOwner.set(subject.owner, held);
    }
  }

  return [...byOwner]
    .sort(([left], [right]) => codeUnitOrder(left, right))
    .map(([owner, held]) => ({
      owner,
      complete: held.complete,
      ...(held.duration === undefined ? {} : { duration: held.duration }),
      ...(held.phases === undefined ? {} : { phases: held.phases }),
      ...(held.start === undefined ? {} : { start: held.start }),
      ...(held.lane === undefined ? {} : { lane: held.lane }),
      ...(held.startedPrograms === undefined ? {} : { startedPrograms: held.startedPrograms }),
      journal: {
        instrumentation: held.instrumentation,
        modules: modulesEntered(held.modules),
      },
      ...(held.preconditions.size === 0
        ? {}
        : { preconditions: [...held.preconditions.values()] }),
    }));
}


/**
 * Cases as the index reads them, with module evaluation put back.
 *
 * One difference between the two folds has to be closed here or the index
 * under-credits, which is the one direction selection may not go.
 * {@link recordExecution} gives every region a module entered *while
 * evaluating* to every subject of the run, because a module evaluates once per
 * realm and whichever subject was first did not earn it.
 * {@link executionIndexFrom} does no such spreading — it reads `shared` only to
 * mark a crossing as loaded rather than entered — so handing it the raw
 * per-case journals would credit each module's root to the one case that
 * happened to need it first and to none of the rest.
 *
 * The bucket that belongs to no case is exactly what the ambient journal is
 * for, and the index folds a file's ambient bucket into every case of that
 * file. So the run's evaluation goes into one ambient journal per file, and
 * each case is credited with it.
 */
export function caseJournals(cases: readonly ObservedCase[]): readonly CaseJournal[] {
  const evaluated = new Map<ModuleId, Set<number>>();
  for (const observed of cases) {
    for (const module of observed.journal.modules) {
      const evaluating = new Set(module.shared);
      const held = evaluated.get(module.id) ?? new Set<number>();
      for (const ordinal of module.hits) if (evaluating.has(ordinal)) held.add(ordinal);
      evaluated.set(module.id, held);
    }
  }
  const shared = [...evaluated]
    .filter(([, ordinals]) => ordinals.size > 0)
    .map(([id, ordinals]) => ({ id, hits: [...ordinals], shared: [...ordinals] }));

  // A case with no name is the ambient bucket as far as the index is concerned,
  // so a driver that could not name one is dropped rather than folded into a
  // bucket that would then be given to every case of its file.
  const named = cases.filter((observed) => observed.name !== AMBIENT && observed.id !== AMBIENT);
  const files = [...new Set(named.map((observed) => observed.file))];
  return [
    ...named.map((observed) => ({
      file: observed.file,
      name: observed.name,
      id: observed.id,
      ...(observed.project === undefined ? {} : { project: observed.project }),
      ...(observed.stopped === undefined ? {} : { stopped: observed.stopped }),
      ...(observed.duration === undefined ? {} : { duration: observed.duration }),
      ...(observed.limit === undefined ? {} : { limit: observed.limit }),
      ...(observed.said === undefined ? {} : { said: observed.said }),
      ...(observed.lines === undefined ? {} : { lines: observed.lines }),
      ...(observed.visits === undefined ? {} : { visits: observed.visits }),
      ...(observed.endpoints === undefined ? {} : { endpoints: observed.endpoints }),
      modules: [
        ...observed.journal.modules,
        // Entered both ways: once as the module evaluated, which the ambient
        // journal gives the file, and once as the case's own, written as a
        // second row with nothing shared, as a case frame writes it.
        ...observed.journal.modules
          .filter((module) => (module.again?.length ?? 0) > 0)
          .map((module) => ({ id: module.id, hits: module.again!, shared: [] })),
      ],
    })),
    ...files.map((file) => ({ file, name: AMBIENT, id: AMBIENT, modules: shared })),
  ];
}

