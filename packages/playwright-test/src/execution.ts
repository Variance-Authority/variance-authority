/**
 * What a Playwright run executed, recorded for the next run's selection.
 *
 * The instrument is the one `@variance-authority/sense` already uses; only the
 * transport differs, so this host writes the structures every host writes
 * ([the execution record](https://variance-authority.dev/docs/execution-record#what-each-host-records)). The adopter's
 * application build carries `testSelectionProbes()`, the page counts block
 * crossings, and this drains those counters around each observation.
 *
 * ## Why the owner is a file
 *
 * A story is a subject this tool shows one at a time, so it may be selected on
 * its own. A Playwright test is not: the runner's unit of execution is the spec
 * file, so attributing crossings to a title would record a distinction no
 * `--since` could spend. Every observation in one file joins that file, and the
 * file is what gets selected.
 */

import type { Page, TestInfo } from '@playwright/test';
import {
  drainExecution,
  driveJourneys,
  joinObservations,
  listenForPreconditions,
  modulesEntered,
  preconditionOf,
  recordExecution,
  saidAcross,
  stageExecution,
  stagingDirectory,
  type CasePrecondition,
  type EnteredCheck,
  type EvaluatingPage,
  type ObservedAttempt,
  type ObservedCase,
  type ObservedEyes,
  type ObservedSubject,
  type PreconditionStanding,
} from '@variance-authority/sense/journal';
import { timedSubjects } from './file-timing.js';
import { stitchJourneys } from '@variance-authority/sense/journey';
import { askedForStories, pageStories, storyPageSource, type StoryCase } from '@variance-authority/sense/story';
import { limitAcross, recordFileFor, repositoryRoot, type CoveragePrecondition } from '@variance-authority/sense/test-selection';
import type { Wire } from '@variance-authority/wire/listen';
import { resolve } from 'node:path';
import { absorb, accumulation, type Accumulated } from './accumulated.js';
import type { ExecutionRecording } from './execution-recording.js';
import { quietly } from './quiet.js';
import { reachedLines } from './reached-lines.js';
import { caseKey, ownerOf, type ObservedTest } from './test-coordinate.js';


/** One worker's accumulation, drained per observation and written once. */
export interface ExecutionRecorder {
  /**
   * Take everything one document has entered since the last drain — a page's,
   * or any frame's. `subject` names the test it belongs to, for a run recording
   * cases; without it the crossings join the file only. `line` is the test line
   * whose statement ran since the drain before: each region the case has not
   * reached under an earlier line is charged to it. A region drained before
   * the first line, or under a `hook` line, is ambient. `opens` says whether the
   * statement next is a test line, whose page changes the story notes. Resolves
   * to how many documents the frame replaced whose journals the drain carried.
   */
  readonly note: (page: EvaluatingPage, owner: string, subject?: ObservedTest, line?: number, hook?: boolean, opens?: boolean) => Promise<number>;
  /**
   * The script that makes a page tape the case's story, where the run asked
   * for stories under `VARIANCE_AUTHORITY_STORY`: put on a context before its
   * pages load. Absent where it did not.
   */
  readonly storyPage?: string;
  /**
   * Say that what the case's pages do next is the statement at test line
   * `line`, a hook's where `hook` says so; present beside {@link storyPage}.
   */
  readonly cut?: (owner: string, subject: ObservedTest, line: number, hook: boolean) => void;
  /** Say what the case printed in the runner's own process, where the case is now; present beside {@link storyPage}. */
  readonly say?: (owner: string, subject: ObservedTest, text: string) => void;
  /**
   * Say that a document the case ran in was gone before what it ran there was
   * drained, so the case's story is missing it; present beside {@link storyPage}.
   */
  readonly lose?: (owner: string, subject: ObservedTest) => void;
  /**
   * Mint this execution's journey and put it on the page's context.
   *
   * One opaque id per attempt, not per subject: a flake and its retry are two
   * executions and the heads must be able to tell them apart. The browser
   * attaches it to every same-origin request — navigations, subresources,
   * `fetch` a library made with no `credentials` option, `sendBeacon`, a form
   * POST — so nothing in the application is touched to carry it.
   *
   * Returns the journey, so anything else that needs this execution named — the
   * `events` fixture, most of all — uses the one that is already on the context
   * rather than minting a second and overwriting the first.
   */
  readonly join: (
    page: Page,
    owner: string,
    origin?: string,
    subject?: ObservedTest,
  ) => Promise<string | undefined>;
  /**
   * The owner key for one test, against the root this recorder was given.
   *
   * Every half of the seam has to spell a file the same way or it is two
   * owners: one the crossings went to, one the verdict retired, and neither
   * complete. The root is the recorder's because the recorder is what writes,
   * and a configuration that set `root` meant it for the paths that land in
   * the index — not only for the ones the closing fold happens to compute.
   */
  readonly owner: (testInfo: TestInfo) => string;
  /**
   * Say whether this owner's tests finished; an incomplete owner never excludes.
   * With the test, the case carries it too, as whether its journey stopped.
   *
   * `duration` is the milliseconds Playwright counted for the attempt, as
   * `testInfo.duration` holds them when the test's fixtures tear down. The file
   * and the case each sum their attempts; nothing here reads a clock. `limit`
   * is `testInfo.timeout` at the same moment, after any `test.setTimeout`, and
   * the case keeps its longest attempt's. `start` is `testInfo.startTime` in
   * milliseconds since the epoch, and `lane` is `parallelIndex`; the file keeps the earliest attempt's.
   */
  readonly mark: (
    owner: string,
    complete: boolean,
    subject?: ObservedTest,
    duration?: number,
    limit?: number,
    start?: number,
    lane?: number,
  ) => void;
  /**
   * Keep one attempt's Eyes journal for its case, counted from 1, or without
   * one, that the attempt opened a journal. The record joins it to the case by
   * the id the index gives the case; see `case-scope.ts`.
   */
  readonly eyes: (owner: string, subject: ObservedTest, attempt: number, journal?: Readonly<Record<string, unknown>>) => void;
  /** Keep that one attempt of a case entered the check `check`, as `checked` tells the case scope; see `case-scope.ts`. */
  readonly checked: (owner: string, subject: ObservedTest, attempt: number, check: string) => void;
  /** Keep how one attempt of a case ended, as the runner said it when the attempt's fixtures tore down. */
  readonly ended: (owner: string, subject: ObservedTest, attempt: ObservedAttempt) => void;
  /** What the case has said so far, or nothing where no listener runs; see `arranged.ts`. */
  readonly arranged: (owner: string, subject: ObservedTest) => readonly CasePrecondition[] | undefined;
  /** The checkout every path this recorder writes is named against. */
  readonly root: string;
  /** Merge this worker's contribution into the index, or explain the silence. */
  readonly close: () => Promise<void>;
}


/**
 * Collect one worker's crossings.
 *
 * Workers are processes, and each one writes the shared index at teardown under
 * the lock `recordExecution` takes. Accumulating first is what keeps that
 * to one contended write per worker instead of one per assertion.
 */
export function createExecutionRecorder(
  recording: ExecutionRecording = {},
  wire?: Wire,
  standing?: () => PreconditionStanding,
): ExecutionRecorder {
  const start = resolve(recording.root ?? process.cwd());
  const root = repositoryRoot(start);
  // What each case said it arranged, where a runner says where a call stands:
  // taken when the case is marked, which is after its `afterEach` ran.
  const listener = standing === undefined ? undefined : listenForPreconditions(root, standing);
  const stories = storiesFor(start, root, recording);
  const storyCase = (owner: string, subject: ObservedTest): StoryCase => ({ file: owner, ...subject });
  const heard = new Map<string, NonNullable<ObservedCase['said']>>();
  // Cases that drove a page carrying no execution collector: what that page
  // read went unheard, so an empty facet would claim it read nothing.
  const unheard = new Set<string>();
  const owners = new Map<string, Accumulated>();
  // Kept beside the owners rather than derived from them: a case is a window
  // inside a file's window, and both are wanted whole. The key carries all
  // three coordinates because a test retried in the same worker drains twice
  // and is one case.
  const cases = new Map<string, { readonly of: Omit<ObservedCase, 'journal'>; readonly hits: Accumulated }>();
  // The line that first reached each region of a case, by the key `cases` uses.
  const reached = reachedLines();
  const heads = recording.heads ?? [];
  const minted = new Map<string, string>();
  // The case each journey was minted for, where the run records cases: a head
  // knows only the journey, so this is the one place its crossings meet a test.
  const mintedFor = new Map<string, { readonly owner: string; readonly subject: ObservedTest }>();
  const failed = new Set<string>();
  // How each case settled, by the key `cases` uses. A retry in the same worker
  // settles the case again, and one attempt that finished is a whole journey.
  const stopped = new Map<string, boolean>();
  // What the runner counted, per owner and per case key, summed over attempts.
  const spent = new Map<string, number>();
  // The longest limit an attempt of each case ran under, by the key `cases` uses.
  const limits = new Map<string, number>();
  // Each case's Eyes journals, one per attempt that handed one over.
  const looked = new Map<string, ObservedEyes[]>();
  // How each attempt of each case ended, one per attempt this worker ran.
  const tried = new Map<string, ObservedAttempt[]>();
  // The checks each attempt of each case entered, in the order it entered them.
  const entered = new Map<string, EnteredCheck[]>();
  // When the runner started each owner's earliest attempt, in epoch milliseconds.
  const began = new Map<string, number>();
  const laned = new Map<string, number>(); // the lane of the attempt `began` holds
  const add = (key: string, duration: number): void => void spent.set(key, (spent.get(key) ?? 0) + duration);
  // Appends what a case's attempt handed over to the case's list in `map`, making the case on first sight.
  const keep = <Value>(map: Map<string, Value[]>, owner: string, subject: ObservedTest, ...values: Value[]): void => {
    caseOf(owner, subject);
    const key = caseKey(owner, subject.id);
    map.set(key, [...(map.get(key) ?? []), ...values]);
  };
  // The medium is opened on the first execution that could use it, and only when
  // a head was named: a suite with one realm has nothing to reach it from
  // another process, and a listener nobody can find is a port for nothing.
  const journeys = driveJourneys(wire);
  const reports = journeys.reports;
  // The cases whose story is missing a document, until it is written.
  const lostCases = new Set<string>();
  let seen = false;
  let announced = false;
  let instrumentation: string | undefined;

  return {
    root,
    ...(stories === undefined
      ? {}
      : {
          storyPage: storyPageSource(),
          cut: (owner: string, subject: ObservedTest, line: number, hook: boolean) => stories.line(storyCase(owner, subject), line, hook),
          say: (owner: string, subject: ObservedTest, text: string) => stories.note(storyCase(owner, subject), text),
          lose: (owner: string, subject: ObservedTest) => void lostCases.add(caseKey(owner, subject.id)),
        }),
    owner: (testInfo) => ownerOf(root, testInfo),
    arranged: (owner, subject) => listener?.held(caseKey(owner, subject.id)),
    eyes: (owner, subject, attempt, journal) => keep(looked, owner, subject, ...(journal === undefined ? [] : [{ attempt, journal }])),
    checked: (owner, subject, attempt, check) => keep(entered, owner, subject, { attempt, check }),
    ended: (owner, subject, attempt) => keep(tried, owner, subject, attempt),
    note: async (page, owner, subject, line, hook, opens) => {
      const journal = await quietly(page, () => drainExecution(page, opens));
      if (journal === undefined) {
        if (subject !== undefined) unheard.add(caseKey(owner, subject.id));
        return 0;
      }
      seen = true;
      instrumentation = journal.instrumentation;
      const accumulated = owners.get(owner) ?? accumulation();
      absorb(accumulated, journal);
      owners.set(owner, accumulated);
      if (journal.read !== undefined) listener?.laid(subject && caseKey(owner, subject.id), journal.read);
      if (subject !== undefined) {
        const held = caseOf(owner, subject);
        if (line !== undefined) reached.charge(caseKey(owner, subject.id), held, journal.modules, line, hook === true);
        absorb(held, journal);
        // The frame stays one object across its documents, so the story can say which frame each part ran in.
        if (journal.story !== undefined) stories?.add(storyCase(owner, subject), journal.story, page);
      }
      return journal.replaced ?? 0;
    },

    join: async (page, owner, origin, subject) => {
      if (heads.length === 0) return undefined;
      const url = recording.origin ?? origin;
      if (url === undefined) {
        // Nothing is set, so every head stays silent and `close` declines. The
        // sentence is here because this failure has a fix the generic one does
        // not name.
        process.stderr.write(
          'variance-authority: journey recording needs an origin to scope its cookie to and ' +
            'this project has no `baseURL`; heads will report nothing and this run will not ' +
            'narrow the next one\n',
        );
        return undefined;
      }
      const { journey, cookies } = await journeys.mint(url);
      minted.set(journey, owner);
      if (subject !== undefined) mintedFor.set(journey, { owner, subject });
      await page.context().addCookies([...cookies]);
      return journey;
    },

    mark: (owner, complete, subject, duration, limit, start, lane) => {
      if (duration !== undefined) add(owner, duration);
      if (start !== undefined && Number.isFinite(start)) {
        if (lane !== undefined && start < (began.get(owner) ?? Infinity)) laned.set(owner, lane);
        began.set(owner, Math.min(began.get(owner) ?? start, start));
      }
      if (subject !== undefined) {
        const key = caseKey(owner, subject.id);
        // A case the page had nothing to drain for is still a case: it stopped,
        // said something, or drove no page and spent its time all the same.
        caseOf(owner, subject);
        if (duration !== undefined) add(key, duration);
        if (limit !== undefined) limits.set(key, limitAcross(limit, limits.get(key)).limit!);
        const said = listener?.take(key);
        if (said !== undefined) heard.set(key, saidAcross(heard.get(key), said).said!);
        stopped.set(key, stopped.get(key) === false ? false : !complete);
        // One reading per attempt: a retry is a second run of the case.
        stories?.write(storyCase(owner, subject), !complete, lostCases.delete(key));
      }
      // Conservative on purpose: one failed test in a file retires the whole
      // file's claim, because the crossings it did not reach are unknowable and
      // an exclusion built on them would be a skip nobody asked for.
      //
      // Held apart from the accumulation rather than on it, because a head-only
      // run has no page journal to hang the verdict from and the verdict is the
      // same fact either way.
      if (complete) return;
      failed.add(owner);
      const accumulated = owners.get(owner);
      if (accumulated !== undefined) accumulated.complete = false;
    },

    close: async () => {
      try {
        listener?.close();
        await journeys.settled();
        await contribute();
      } finally {
        // Only a listener this recorder opened for itself: one it was handed
        // belongs to the worker, and closing somebody else's channel would take
        // the announcements down with the accounts.
        await journeys.close();
      }
    },
  };

  /** An accumulation as a journal again, which is what both records are made of. */
  function journalOf(accumulated: Accumulated) {
    return {
      instrumentation: instrumentation!,
      modules: modulesEntered(accumulated),
    };
  }

  /** One case's accumulation, made on first sight from whichever half saw it first. */
  function caseOf(owner: string, subject: ObservedTest): Accumulated {
    const key = `${owner}\u0000${subject.id}`;
    const held = cases.get(key) ?? {
      of: { file: owner, name: subject.name, id: subject.id, ...(subject.project === undefined ? {} : { project: subject.project }) },
      hits: accumulation(),
    };
    cases.set(key, held);
    return held.hits;
  }

  /** Every case this worker could name, as the index reads them. */
  function observedCases(): readonly ObservedCase[] {
    return [...cases].map(([key, held]) => {
      const settled = stopped.get(key);
      const duration = spent.get(key);
      const limit = limits.get(key);
      const eyes = looked.get(key);
      const attempts = tried.get(key);
      const checks = entered.get(key);
      const listened = listener === undefined ? undefined : (heard.get(key) ?? listener.nothing);
      const said = listened !== undefined && unheard.has(key) ? withoutEmptyReads(listened) : listened;
      const lines = reached.of(key);
      return {
        ...held.of,
        ...(said === undefined ? {} : { said }),
        ...(settled === undefined ? {} : { stopped: settled }),
        ...(duration === undefined ? {} : { duration }),
        ...(limit === undefined ? {} : { limit }),
        ...(eyes === undefined ? {} : { eyes }),
        ...(attempts === undefined ? {} : { attempts }),
        ...(checks === undefined ? {} : { checks }),
        ...(lines === undefined ? {} : { lines }),
        journal: journalOf(held.hits),
      };
    });
  }

  async function contribute(): Promise<void> {
    if (!seen && heads.length === 0) {
      process.stderr.write(
        'variance-authority: execution recording is on and the page under test has no ' +
          'collector — build the application with `testSelectionProbes()` from ' +
          '`@variance-authority/sense/journal`, or the next `--since` will run ' +
          'every spec\n',
      );
      // Its cases still say how each attempt ended and which checks it entered,
      // and a retry lands in a fresh worker that may drive no page at all: they
      // are staged for the fold, which records them beside the other workers' pages.
      const staging = stagingDirectory();
      if (staging !== undefined && cases.size > 0) await stageExecution(staging, { subjects: [], cases: observedCases() });
      return;
    }

    // Every spec this worker ran, whether or not the page had anything to
    // drain: a suite may instrument only its services, and the spec files are
    // still the owners those services report against.
    const everyOwner = new Set([...owners.keys(), ...minted.values()]);
    const preconditions = new Map<string, readonly CoveragePrecondition[]>();
    const incomplete = new Set<string>(failed);
    for (const owner of everyOwner) {
      const precondition = await preconditionOf(root, owner);
      if (precondition !== undefined) preconditions.set(owner, [precondition]);
    }

    // Every head first: what they add up to decides whether the page's own
    // observations may be believed whole, so it cannot be settled afterwards.
    const stitched = stitchJourneys({
      reports,
      heads,
      owners: minted,
      preconditions,
      incomplete,
    });
    if (!stitched.complete) {
      process.stderr.write(`variance-authority: ${stitched.because}\n`);
    }
    // The same accounts joined a test finer, for the case index. What every
    // subject shares comes with each case, as the stitch folds it into each file.
    if (mintedFor.size > 0) {
      const keys = new Map([...mintedFor].map(([journey, { owner, subject }]) => [journey, `${owner}\u0000${subject.id}`]));
      const byKey = new Map([...mintedFor.values()].map((minted) => [`${minted.owner}\u0000${minted.subject.id}`, minted]));
      for (const subjects of stitchJourneys({ reports, heads, owners: keys }).heads.values()) {
        for (const { owner: key, journal } of subjects) {
          const { owner, subject } = byKey.get(key)!;
          instrumentation ??= journal.instrumentation;
          absorb(caseOf(owner, subject), journal);
        }
      }
    }

    const subjects: ObservedSubject[] = [];
    for (const [owner, accumulated] of owners) {
      subjects.push({
        owner,
        complete: accumulated.complete && stitched.complete,
        ...(spent.has(owner) ? { duration: spent.get(owner)! } : {}),
        ...(began.has(owner) ? { start: began.get(owner)! } : {}),
        ...(laned.has(owner) ? { lane: laned.get(owner)! } : {}),
        journal: journalOf(accumulated),
        ...(preconditions.has(owner) ? { preconditions: preconditions.get(owner)! } : {}),
      });
    }

    // One record per run. The page's crossings and every head's describe the
    // same executions of the same subjects, so a second call naming those
    // subjects reads to the merge as a second run and retires what the first
    // wrote. They are joined here and written once, against every inventory
    // the run drove.
    const joined = timedSubjects(joinObservations([subjects, ...stitched.heads.values()]), spent, began, laned);
    if (joined.length === 0) return;

    // A worker is one process of several and the index is one file, so a worker
    // that merged for itself would be writing a whole-run answer from a
    // fragment. The merge retires the previous crossings of every file whose
    // incoming row says it finished; two workers that each ran part of one spec
    // — `fullyParallel`, a second project, a shard, a retry that landed
    // elsewhere — would each write a finished-looking row and the later one
    // would drop the earlier one's regions. The spec is then recorded as fully
    // observed with half of what it walked, and the next `--since` skips it
    // over a line the other worker was in. So a run with the reporter installed
    // stages here and is folded once, by the process that saw all of it.
    const staging = stagingDirectory();
    if (staging !== undefined) {
      await stageExecution(staging, {
        subjects: joined,
        ...(cases.size === 0 ? {} : { cases: observedCases() }),
      });
      return;
    }
    // Said once, and only from inside a worker, which is the case the reporter
    // exists for: a process running by itself sees the whole run and merging
    // for itself is exactly right. Playwright names its workers in the
    // environment, so the difference is readable without asking the runner.
    // Without the reporter each worker merges the index on its own, and a spec
    // two of them shared keeps only the later half of what it walked.
    if (!announced && process.env.TEST_WORKER_INDEX !== undefined) {
      announced = true;
      process.stderr.write(
        'variance-authority: execution recording is on without its reporter; add ' +
          '`@variance-authority/playwright-test/reporter` to `reporter`, or a spec two workers ' +
          'shared keeps only the later worker\'s half.\n',
      );
    }
    const record = await recordExecution({
      root,
      subjects: joined,
      ...(recording.cacheRoot === undefined ? {} : { cacheRoot: recording.cacheRoot }),
      ...(recording.coverageFile === undefined ? {} : { coverageFile: resolve(start, recording.coverageFile) }),
      ...(recording.suite === undefined ? {} : { suite: recording.suite }),
      ...(recording.mode === undefined ? {} : { mode: recording.mode }),
      ...(recording.preconditions === undefined
        ? {}
        : { preconditions: recording.preconditions }),
      ...(cases.size === 0 ? {} : { cases: observedCases() }),
      ...(process.env.TEST_WORKER_INDEX === undefined ? {} : { partial: true as const }),
    });
    if (!record.recorded) {
      process.stderr.write(`variance-authority: recorded no test execution — ${record.because}\n`);
    }
  }
}

/** A case's said with its empty `read` and `misused` dropped: a page it drove was not listened to. */
function withoutEmptyReads(said: NonNullable<ObservedCase['said']>): NonNullable<ObservedCase['said']> {
  const facets = JSON.parse(said) as Record<string, readonly unknown[]>;
  for (const facet of ['read', 'misused']) if (facets[facet]?.length === 0) delete facets[facet];
  return JSON.stringify(facets);
}

/**
 * Where this worker writes its cases' stories: beside the record it writes,
 * when the run asked for them.
 */
function storiesFor(start: string, root: string, recording: ExecutionRecording) {
  const directory = askedForStories(() => recordFileFor(root, start, recording));
  return directory === undefined ? undefined : pageStories(directory);
}
