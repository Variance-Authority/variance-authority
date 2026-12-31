// compass: variance-authority.reach.crossings
/**
 * The join: what a driver observed, turned into the coverage index every other
 * consumer reads. [`journal.ts`](./journal.ts) is the entry it is published by.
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
import { heldToLeftOut, laidProbes } from './commit-runs.js';
import { landRun } from './landing.js';
import { markCheckout } from './cache-layers.js';
import { repositoryRoot } from './repository-root.js';
import { busyIndex, withIndexLock } from './index-lock.js';
import {
  isMissing,
  projectPath,
} from './instrumented-modules.js';
import { deriveModules } from './captured-modules.js';
import { coverageModule, rowed } from './coverage-rows.js';
import { recordFileFor } from './record-location.js';
import { prepareRecord } from './replaced-record.js';
import { readMachine } from './machine-read.js';
import { withStarted } from './started-run.js';
import type { StartedPrograms } from './started-programs.js';
import type { RunCoverage } from './format.js';
import type { CoveragePrecondition, CoverageTest } from './coverage.js';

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
  /** The projects the run left out of a file, by the file; its row lands incomplete while the record may hold it in one (`left-out.ts`). */
  readonly leftOut?: ReadonlyMap<string, readonly string[]>;
  /**
   * The run left test files of the suite out, as the runner knew it: a shard or
   * a selection that skipped files. A name filter leaves no file out. Absent where the runner does not know (`CommitRuns.part`).
   * A story or page run never says it: its rows name subjects and its cases the
   * files that declare them, so `covering` could not tell which the run answered.
   */
  readonly part?: true;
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
  /** What the process of each file started, by the file's path (`startedByPath`). A file with no entry is one nobody watched. */
  readonly started?: ReadonlyMap<string, StartedPrograms>;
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
  // One row per owner: a subject whose first read was not trusted is read again and
  // reaches here twice, and the encoder refuses two rows for one owner. Folded here
  // so that no collector has to.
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
  const opaque = new Map<string, Map<string, CoveragePrecondition>>();

  for (const subject of subjects) {
    for (const module of subject.journal.modules) {
      const known = byId.get(module.id);
      if (known === undefined) continue;
      const evaluating = new Set(module.shared);
      if (!known.instrumented) {
        // The file has moved on since its probes were placed, so its ordinals mean nothing
        // now, or the module is its text as a string. The subject still depends on its text, whole; left unsaid, the file would be
        // one no record holds, which retires the skip list of the entire run.
        const dependents = module.hits.some((ordinal) => evaluating.has(ordinal))
          ? everyOwner
          : [subject.owner];
        for (const owner of dependents) {
          const held = opaque.get(owner) ?? new Map<string, CoveragePrecondition>();
          held.set(`${known.file}@${known.sourceDigest}`, { name: known.file, digest: known.sourceDigest });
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

  const tests: readonly CoverageTest[] = withStarted(subjects
    .map((subject): CoverageTest => {
      // A module no store holds a record of is dropped: its ordinals name regions nobody
      // can point at. The subject did enter it, so its row is incomplete: a complete one
      // would read as never having been there, and be skipped.
      const whole =
        (subject.complete ?? true) &&
        subject.journal.modules.every((module) => byId.has(module.id));
      // What the driver handed over, and the files above that no row can speak for. A
      // module the subject entered is left out: its own row answers for it by region, and
      // held here too, one edited branch would reach every subject that loaded it.
      const held = new Map<string, string>(
        [...declared, ...(subject.preconditions ?? [])].map((precondition) => [
          precondition.name,
          precondition.digest,
        ]),
      );
      // The driver's own declaration wins: it names the text the driver
      // resolved, where this one names the text a store was cut from.
      // A subject shown two texts of one file depends on both.
      const seen = [...(opaque.get(subject.owner)?.values() ?? [])].filter(({ name }) => !held.has(name));
      return {
        file: subject.owner,
        complete: whole,
        preconditions: [...[...held].map(([name, digest]) => ({ name, digest })), ...seen],
        ...(subject.duration === undefined ? {} : { duration: subject.duration }),
        ...(subject.phases === undefined ? {} : { phases: subject.phases }),
        ...(subject.start === undefined ? {} : { start: subject.start }),
        ...(subject.lane === undefined ? {} : { lane: subject.lane }),
      };
    })
    .sort((left, right) => codeUnitOrder(left.file, right.file)), options.started ?? new Map());

  const commit = options.commit ?? (await commitOf(root));
  const { rows, ...texts } = rowed(byId);
  const current: RunCoverage = {
    version: 3,
    instrumentation,
    ...(commit === undefined ? {} : { commit }),
    ...(options.part === undefined ? {} : { part: options.part }),
    tests,
    modules: rows
      .map(([id, module]) =>
        coverageModule(
          module,
          (block) => [...(crossings.get(id)?.get(block.ordinal) ?? [])],
          (block) => (loaded.get(id)?.has(block.ordinal) === true ? [...everyOwner] : []),
        ),
      )
      .sort((left, right) => codeUnitOrder(left.file, right.file)),
    ...texts,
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
    const laid = await heldToLeftOut(coverageFile, current, cases, options.leftOut);
    await landRun(coverageFile, laid.current, root, laid.cases, options.checks === undefined ? undefined : landedChecks(options.checks, commit));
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
