/**
 * `@variance-authority/sense/journal` — the same instrument, over a wire.
 *
 * The hosts in [the execution record](https://variance-authority.dev/docs/execution-record#what-each-host-records) write
 * the same structures, by the rule this file follows: *a browser needs a different transport, not a different
 * instrument.* A browser is the case that exists, and not the boundary this
 * draws. What the Vitest seam has and this does not is a recorder that ran the
 * instrumentation itself: there, the transform, the counters and the runner's
 * task tree are one process, so the block names are in memory and the runner
 * says who was executing. Here the evidence is **reported** — the names live in
 * whichever process ran the bundler, the counters live wherever the code ran,
 * and a driver joins them. That realm is usually a page. Nothing below requires
 * it to be: a journal is a probe recipe and a list of ordinals, and the one
 * thing asked of a driver is that it can evaluate.
 *
 * Three parts, and each is somebody's:
 *
 * 1. **The plugin** ({@link testSelectionProbes}, next door in `probes.ts` with
 *    the rest of the build half) belongs in the adopter's own build — an
 *    application's `vite.config.ts` or dev server; a Storybook takes it through
 *    the `@variance-authority/storybook-collector` addon. It instruments
 *    product source and hoists a collector in front of it. Its probes report the
 *    file and the digest of the text they were placed on, and nothing else is
 *    written down.
 * 2. **The collector** is a string, evaluated in the instrumented realm. No Node
 *    built-ins, no imports, no bundler assumptions — the same constraint that
 *    made the emitted runtime portable in the first place.
 * 3. **The join** ({@link recordExecution}) runs in the driver, once a subject
 *    has been observed, and turns *ordinals somebody else reported* into the
 *    coverage index every other consumer already reads.
 *
 * ## What a subject owns, and what it cannot
 *
 * A module's own initialization runs once per realm, for whichever subject
 * happened to be first. Attributing it to that subject would be a lie the shape
 * of a skipped test: edit a top-level constant and the three hundred stories
 * that also read it are not selected. So every region entered while a module
 * was evaluating — its root, a helper the top level called — is attributed to
 * **every subject the run drained**, over-including in the direction
 * [`selecting.md`](https://variance-authority.dev/docs/selecting) already argues for. The page
 * marks those regions itself ([`instrument`](../instrument/index.ts)); the
 * join only reads the mark.
 */

import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { codeUnitOrder } from '@variance-authority/core/segment';
import { digestString } from '../digest.js';
import { instrumentationId, type InstrumentMode, type ModuleId } from '../instrument/index.js';
import { ownedExecutionIndexFrom } from './cases.js';
import { attemptsOfCases } from './attempts-record.js';
import { retriedReadings } from './attempt-readings.js';
import { landedChecks, type ChecksSection } from './checks-record.js';
import { eyesOfCases } from './eyes-record.js';
import { encodeAsSetExecutionIndex } from './execution-set-format.js';
import {
  caseJournals,
  joinObservations,
  type ObservedCase,
  type ObservedSubject,
} from './observed.js';
import { commitOf } from './commit.js';
import { noteAnEmptyRecord } from './finished-files.js';
import { heldProjects, laidProbes, landRun } from './commit-runs.js';
import type { HeldProjects } from './left-out.js';
import { markCheckout } from './cache-layers.js';
import { repositoryRoot } from './repository-root.js';
import { busyIndex, withIndexLock } from './index-lock.js';
import {
  isMissing,
  projectPath,
} from './instrumented-modules.js';
import { deriveModules } from './captured-modules.js';
import { coverageModule } from './coverage-rows.js';
import { recordFileFor } from './record-location.js';
import { prepareRecord } from './replaced-record.js';
import { readMachine } from './machine-read.js';
import type { RunCoverage } from './format.js';
import type { CoveragePrecondition, CoverageTest } from './coverage.js';

export { unlessLeftOut, type HeldProjects } from './left-out.js';
export { EXECUTION_GLOBAL } from './execution-global.js';
export {
  executionCollectorSource,
  testSelectionProbes,
  type ExecutedModule,
  type ExecutionCollector,
  type ExecutionJournal,
  type InstrumentingPlugin,
  type TestSelectionProbeOptions,
} from './probes.js';
export {
  testSelectionRule,
  type ProbesLoaderOptions,
  type TestSelectionRule,
  type TestSelectionRuleOptions,
} from './probes-rule.js';

export { moduleId } from './captured-modules.js';

/** Replacing one hook of a resolved Vite plugin, keeping its `order` and `filter`. */
export { afterHook, type AfterHook, type HookedPlugin } from './plugin-hooks.js';

/** Where the probes go: after the project's transforms, or ahead of them. */
export type { ProbePlacement } from './instrumented-modules.js';

// What a driver observed, and how a run recorded by several processes is
// joined: both are the journal seam's surface, and neither is this file's
// subject, which is the one call that turns a journal into the index.
export {
  enterModules,
  enteredModules,
  joinObservations,
  modulesEntered,
  type EnteredModules,
  type ObservedCase,
  type ObservedSubject,
} from './observed.js';
export type { ObservedEyes } from './eyes-record.js';
export type { ObservedAttempt } from './attempts-record.js';
export type { CheckedAttempt, ChecksScope } from './checks-record.js';
export { listenForPreconditions, type PreconditionListener, type PreconditionStanding } from './precondition-listener.js';
export {
  STAGE_VARIABLE,
  closeStage,
  foldStage,
  openStage,
  stageExecution,
  stagingDirectory,
  type StagedExecution,
} from './stage.js';
export { claimPageSource, drainExecution, type EvaluatingPage } from './drain.js';
// The driver's half of a journey. It opens a socket, so it is here, beside the
// recorders, and not on the bundle-safe `journey` entry a Worker imports.
export {
  SETTLING_MS,
  driveJourneys,
  type JourneyCookie,
  type JourneyDriver,
  type MintedJourney,
} from './journey-driver.js';
// One row per subject a visual run drove, page and heads joined: the recorder
// a story run and a page run share.
export {
  createSubjectRecorder,
  type SubjectNote,
  type SubjectRecorder,
  type SubjectRecording,
  type SubjectSurface,
} from './subject-recorder.js';

/** What a finished recording lands: the subjects it saw, and where their rows go. */
export interface RecordExecutionOptions {
  /** Repository root the paths in the inventory are relative to. */
  readonly root: string;
  readonly subjects: readonly ObservedSubject[];
  /**
   * Where the coverage layers live. Defaults to the repository's cache,
   * `cacheRootFor(root)`, and is worth setting only to keep one run's layers
   * out of the cache another run reads.
   */
  readonly cacheRoot?: string;
  /** Persisted coverage index. Defaults to the repository's cache. */
  readonly coverageFile?: string;
  /**
   * The suite this run is, as the root `variance.config.json` declares it under
   * `suites`. Required once several are declared, the only one when one is,
   * and refused beside `coverageFile`.
   */
  readonly suite?: string;
  /**
   * Where this recording stands. Defaults to the checkout's `HEAD`, which is the
   * answer in every case except a caller that already knows better.
   */
  readonly commit?: string;
  /**
   * The probe recipe the build placed, matching {@link testSelectionProbes}'s
   * `mode`. `presence` when absent, as it is there.
   *
   * A journal cut by another recipe is refused rather than joined, and the
   * snapshot is stamped with this one: a driver that records `entries` into an
   * index a `presence` seam also writes would otherwise have each run retire
   * the other's evidence.
   */
  readonly mode?: InstrumentMode;
  /**
   * Additional files whose contents are preconditions of every subject here.
   *
   * The seam's own configuration is what this is for — a Storybook `preview`
   * file, a Playwright `globalSetup` — since nothing *enters* them and so no
   * module row answers for them. Repository-relative or absolute; a file that
   * cannot be read is left out rather than failing the recording.
   */
  readonly preconditions?: readonly string[];
  /**
   * The individual cases the run could tell apart, for the execution index.
   *
   * Empty is the default and stays the default. The index answers *which cases
   * entered this line*, which is worth writing for a suite of a few hundred
   * subjects a person reads about and not for a hundred thousand unit tests
   * nobody will ever ask that of. A driver that can distinguish cases is not
   * thereby obliged to record them, and every seam that can leaves the choice
   * with whoever pays for the file.
   */
  readonly cases?: readonly ObservedCase[];
  /** The rows to land, by what the record holds of some projects (`left-out.ts`); absent, the run's own. */
  readonly rowsOf?: (rows: readonly CoverageTest[], cases: Iterable<{ readonly file: string }>, heldOf: (projects: ReadonlySet<string>) => HeldProjects | undefined) => readonly CoverageTest[];
  /**
   * Which declared checks the run's cases entered, and the scope it ran in
   * (`checks-record.ts`). It replaces the record's whole; absent, the record
   * keeps none, because a run that declared no check names none missing.
   */
  readonly checks?: ChecksSection;
  /**
   * The workers the runner ran its subjects in, which the machine the runs
   * record names for this run carries. Absent where the runner did not say.
   * TODO: Storybook's recorder does not say them yet.
   */
  readonly workers?: number;
}

/** What a run learned, or why it learned nothing. */
export interface ExecutionRecord {
  readonly recorded: boolean;
  /** Present when nothing was recorded, in the words a report can print. */
  readonly because?: string;
  readonly coverageFile: string;
  readonly subjects: number;
  /** How many cases the run laid into the record, for a run that was asked for them. */
  readonly cases?: number;
}

export { recordChecks } from './checks-landing.js';

/**
 * Join drained journals to the modules they name and merge them into the index.
 *
 * A journal reports ids, and the id is what the join is: every module the page
 * entered names its file and the text its probes were placed on, so the driver
 * cuts that text again from the checkout, and only those. No build has to have
 * ended, and nothing the build learned is kept for the run.
 *
 * It refuses in one direction only. A run none of whose modules is in the checkout, a
 * record from another probe recipe, a journal from a page whose collector
 * predates this driver — each records nothing and says so, which costs the next
 * run its full suite. The opposite failure, half a journal written as though it
 * were whole, is what would silently skip a subject.
 */
export async function recordExecution(
  options: RecordExecutionOptions,
): Promise<ExecutionRecord> {
  const root = resolve(options.root);
  // One row per owner before anything reads them. A subject is read again
  // whenever the first read was not trusted — `again` before `alone` — so a
  // changed or unstable subject reaches here twice, and `tests` is keyed by
  // owner: two rows for one owner is the duplicate the encoder refuses to
  // intern. `joinObservations` is the fold that already exists for joining a
  // page to its heads, it is idempotent, and doing it here rather than in each
  // collector is what makes the invariant hold for collectors not yet written.
  const subjects = joinObservations([options.subjects]);
  const instrumentation = instrumentationId(options.mode);
  const coverageFile = recordFileFor(root, root, options);

  const foreign = subjects.find(
    (subject) => subject.journal.instrumentation !== instrumentation,
  );
  if (foreign !== undefined) {
    return {
      recorded: false,
      coverageFile,
      subjects: 0,
      because:
        `the page reported probe recipe ${foreign.journal.instrumentation} and this driver ` +
        `records ${instrumentation}: the build and the driver are different versions, or they ` +
        'were given different `mode` values',
    };
  }

  // Only the modules the journals name. A module nothing entered this run keeps
  // whatever the index already says about it, which is the merge's job and not
  // this call's.
  const ids = new Set(
    subjects.flatMap((subject) => subject.journal.modules.map((module) => module.id)),
  );
  const byId = await deriveModules(root, ids, options.mode);
  if (ids.size > 0 && byId.size === 0) {
    return {
      recorded: false,
      coverageFile,
      subjects: 0,
      because:
        `none of the ${ids.size} modules the run reported is a file under ${root}: the build ` +
        `this run drives was made from another checkout, or with another version of ` +
        `\`testSelectionProbes()\``,
    };
  }

  const owners = subjects.map((subject) => subject.owner);

  // What a module entered while evaluating — once per page, in whichever
  // subject's window it was first needed — is every subject's.
  const everyOwner = new Set<string>(owners);
  const crossings = new Map<ModuleId, Map<number, Set<string>>>();
  // The subset of those crossings that happened while a module was evaluating.
  // Every subject is credited with them and none of them ran a subject: that
  // is what `loadedBy` says on a block, and saying it is what lets a reader
  // tell a region a story walked from one it merely imported.
  const loaded = new Map<ModuleId, Set<number>>();
  // What the instrument could not see inside, by the subject that depends on it.
  const opaque = new Map<string, Map<string, string>>();

  for (const subject of subjects) {
    for (const module of subject.journal.modules) {
      const known = byId.get(module.id);
      if (known === undefined) continue;
      const evaluating = new Set(module.shared);
      if (!known.instrumented) {
        // The file has moved on since the build placed these probes, so no
        // ordinal in it means what it meant then.
        // One thing can still be said about it honestly, and it is the thing
        // `jest-reporter.ts` already says for a module its transformer never
        // instrumented: this subject depends on that file's text, whole.
        // Unsaid, the file is a changed path nothing recorded holds — `unread`
        // — which retires the skip list of the entire run rather than of the
        // subjects that entered it.
        const dependents = module.hits.some((ordinal) => evaluating.has(ordinal))
          ? everyOwner
          : [subject.owner];
        for (const owner of dependents) {
          const held = opaque.get(owner) ?? new Map<string, string>();
          held.set(known.file, known.sourceDigest);
          opaque.set(owner, held);
        }
        continue;
      }
      const byOrdinal = crossings.get(module.id) ?? new Map<number, Set<string>>();
      for (const ordinal of module.hits) {
        const holders = byOrdinal.get(ordinal) ?? new Set<string>();
        if (evaluating.has(ordinal)) {
          for (const owner of everyOwner) holders.add(owner);
          const early = loaded.get(module.id) ?? new Set<number>();
          early.add(ordinal);
          loaded.set(module.id, early);
        } else holders.add(subject.owner);
        byOrdinal.set(ordinal, holders);
      }
      crossings.set(module.id, byOrdinal);
    }
  }

  // Declared once for the whole recording, digested once, and written onto
  // every row: the seam's own configuration is a precondition of everything it
  // observed, and a file that has gone missing is left out rather than losing
  // the run the snapshot it just earned.
  const declared = (
    await Promise.all((options.preconditions ?? []).map((file) => preconditionOf(root, file)))
  ).filter((precondition): precondition is CoveragePrecondition => precondition !== undefined);

  const tests: readonly CoverageTest[] = subjects
    .map((subject): CoverageTest => {
      // A module whose record no store holds is evidence this driver cannot
      // read: its ordinals name regions nobody can point at, so they are
      // dropped. What may not be dropped is that the subject entered
      // *something* unaccounted for — recorded as complete, it would be a
      // subject with no crossings there, which is the shape of a skip. It is
      // recorded incomplete instead, and a later run reads it again.
      const whole =
        (subject.complete ?? true) &&
        subject.journal.modules.every((module) => byId.has(module.id));
      // What the driver handed over, and the files above that no row of this
      // recording can speak for. A module this subject *entered* is not among
      // them: it is instrumented, so its text is already a digest on its own
      // row and a change to it is caught by re-cutting that row's regions.
      // Written here as well it would be the same fact once per
      // subject-and-module — the largest thing in a snapshot at scale
      // (`finished-files.ts` counts it), and a second, coarser answer to a
      // question the row answers precisely: read beside the row it would hand
      // a one-branch edit to every subject that ever loaded the module.
      const held = new Map<string, string>(
        [...declared, ...(subject.preconditions ?? [])].map((precondition) => [
          precondition.name,
          precondition.digest,
        ]),
      );
      // The driver's own declaration wins: it names the text the driver
      // resolved, where this one names the text a store was cut from.
      for (const [name, digest] of opaque.get(subject.owner) ?? []) {
        if (!held.has(name)) held.set(name, digest);
      }
      return {
        file: subject.owner,
        complete: whole,
        preconditions: [...held].map(([name, digest]) => ({ name, digest })),
        ...(subject.duration === undefined ? {} : { duration: subject.duration }),
        ...(subject.phases === undefined ? {} : { phases: subject.phases }),
        ...(subject.start === undefined ? {} : { start: subject.start }),
        ...(subject.lane === undefined ? {} : { lane: subject.lane }),
      };
    })
    .sort((left, right) => codeUnitOrder(left.file, right.file));

  const commit = options.commit ?? (await commitOf(root));
  const current: RunCoverage = {
    version: 3,
    instrumentation,
    ...(commit === undefined ? {} : { commit }),
    tests,
    modules: [...byId]
      .map(([id, module]) =>
        coverageModule(
          module,
          (block) => [...(crossings.get(id)?.get(block.ordinal) ?? [])],
          (block) => (loaded.get(id)?.has(block.ordinal) === true ? [...everyOwner] : []),
        ),
      )
      .sort((left, right) => codeUnitOrder(left.file, right.file)),
    machine: readMachine(options.workers),
  };

  // In the record, never beside it, and only for a driver that asked. A file the
  // coverage says ran to the end has its cases replaced, and the rest of the
  // suite's cases stay. A Storybook row is a story, not a file, so its cases are
  // laid over by id and never replaced by file.
  const observed = options.cases ?? [];
  const eyes = eyesOfCases(observed);
  const attempts = attemptsOfCases(observed, root);
  const journals = caseJournals(observed);
  const owned = observed.length === 0 ? undefined : ownedExecutionIndexFrom(journals, byId);
  const retried = owned === undefined ? undefined : retriedReadings(observed, byId);
  const cases =
    owned === undefined
      ? undefined
      : {
          fresh: encodeAsSetExecutionIndex(owned.index, owned.owners, owned),
          run: { tests, ...(commit === undefined ? {} : { commit }), ...(attempts === undefined ? {} : { attempts }), ...(retried === undefined ? {} : { retried }) },
          ...(eyes === undefined ? {} : { eyes }),
        };
  // Read-modify-write, and more than one process does it. A Playwright suite
  // runs its workers as separate processes over one index, so the exclusion is
  // between processes or it is nothing: two unlocked workers would each merge
  // against the index they read at the start and the later rename would drop the
  // earlier worker's whole contribution — silently, and in the unsafe direction.
  const merged = await withIndexLock(coverageFile, async (lock) => {
    // A worktree layers onto the repository's months of recording rather than
    // onto nothing. A no-op here and after the first run.
    await prepareRecord(lock, root, laidProbes(current), { cacheRoot: options.cacheRoot });
    // Read here, because the record this lands on is certain only once it is prepared.
    const rows = options.rowsOf?.(tests, journals, (projects) => heldProjects(coverageFile, projects)) ?? tests;
    // A run that laid no module lands its cases alone and retires no row.
    const laid = laidProbes(current) === undefined ? current : { ...current, tests: rows };
    await landRun(coverageFile, laid, root, options.cacheRoot, cases && { ...cases, run: { ...cases.run, tests: rows } }, options.checks === undefined ? undefined : landedChecks(options.checks, commit));
    markCheckout(repositoryRoot(root), options.cacheRoot);
  });
  if (!merged.held) {
    return {
      recorded: false,
      coverageFile,
      subjects: 0,
      because: busyIndex(coverageFile),
    };
  }

  // A run that observed subjects and placed no module at all is a seam that
  // never engaged — a plugin the configuration dropped, an `include` that
  // matched nothing — and the snapshot it just wrote says every one of those
  // subjects reaches no source. Said once, where the recording ends, as the
  // Vitest and Jest seams say it.
  noteAnEmptyRecord(subjects.length, byId.size);

  return {
    recorded: true,
    coverageFile,
    subjects: subjects.length,
    ...(cases === undefined ? {} : { cases: observed.length }),
  };
}

/**
 * Read the file digest of one precondition, repository-relative.
 *
 * A story file and a spec file are the two this exists for: nothing *enters*
 * them, so no module row answers for them, and without a precondition a commit
 * that edits one selects nothing at all.
 */
export async function preconditionOf(
  root: string,
  file: string,
): Promise<CoveragePrecondition | undefined> {
  try {
    return {
      name: projectPath(resolve(root), resolve(root, file)),
      digest: digestString(await readFile(resolve(root, file), 'utf8')),
    };
  } catch (error) {
    if (isMissing(error)) return undefined;
    throw error;
  }
}


