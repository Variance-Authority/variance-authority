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

import { append, include } from '@variance-authority/core/append';
import {
  drainExecution,
  driveJourneys,
  enteredModules,
  enterModules,
  joinObservations,
  listenForPreconditions,
  modulesEntered,
  preconditionOf,
  recordExecution,
  stageExecution,
  stagingDirectory,
  type EnteredModules,
  type ObservedAttempt,
  type ObservedCase,
  type ObservedEyes,
  type ObservedSubject,
  type PreconditionStanding,
} from '@variance-authority/sense/journal';
import { instrumentationId } from '@variance-authority/sense/instrument';
import { timedSubjects } from './file-timing.js';
import { addressable } from './journey-origin.js';
import { stitchJourneys } from '@variance-authority/sense/journey';
import { askedForStories, pageStories, storyPageSource, type StoryCase } from '@variance-authority/sense/story';
import { saidAcross } from '@variance-authority/sense/case-said';
import { limitAcross } from '@variance-authority/sense/execution';
import { recordFileFor } from '@variance-authority/sense/record-location';
import { repositoryRoot } from '@variance-authority/sense/cache-root';
import type { CoveragePrecondition } from '@variance-authority/sense/coverage';
import type { Wire } from '@variance-authority/wire/listen';
import { resolve } from 'node:path';
import type { ExecutionRecorder, Landing } from './execution-recorder.js';
import type { ExecutionRecording } from './execution-recording.js';
import { doubtOf } from './journey-verdict.js';
import { quietly } from './quiet.js';
import { reachedLines } from './reached-lines.js';
import { besideTheFixture, type StartedBySpec } from './started.js';
import { attemptKey, caseKey, ownerOf, type ObservedTest } from './test-coordinate.js';
import { visitedPaths } from './visited-paths.js';
import { askedEndpoints } from './asked-endpoints.js';

/**
 * Collect one worker's crossings.
 *
 * Workers are processes, and each one writes the shared index at teardown under
 * the lock `recordExecution` takes. Accumulating first is what keeps that
 * to one contended write per worker instead of one per assertion. `landing`
 * decides what that write may retire. Without `startedIn` it leaves to
 * the worker's fixture which programs a spec started.
 */
export function createExecutionRecorder(
  recording: ExecutionRecording,
  landing: Landing,
  wire?: Wire,
  standing?: () => PreconditionStanding,
  startedIn?: (root: string) => StartedBySpec,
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
  const owners = new Map<string, EnteredModules>();
  // Kept beside the owners rather than derived from them: a case is a window
  // inside a file's window, and both are wanted whole. The key carries all
  // three coordinates because a test retried in the same worker drains twice
  // and is one case.
  const cases = new Map<string, { readonly of: Omit<ObservedCase, 'journal'>; readonly hits: EnteredModules }>();
  // The line that first reached each region of a case, by the key `cases` uses.
  const reached = reachedLines();
  const visited = visitedPaths();
  const asked = askedEndpoints();
  const heads = recording.heads ?? [];
  const minted = new Map<string, string>();
  // The journeys minted for no spec: what ran between two tests.
  const ownerless = new Set<string>();
  // The case each journey was minted for, where the run records cases: a head
  // knows only the journey, so this is the one place its crossings meet a test.
  const mintedFor = new Map<string, { readonly owner: string; readonly subject: ObservedTest }>();
  const failed = new Set<string>();
  // How each case settled, by the key `cases` uses. A retry in the same worker
  // settles the case again, and one attempt that finished is a whole journey.
  const stopped = new Map<string, boolean>();
  const declared = new Map<string, number>(); // how many tests each owner's text declares
  const attempts = new Set<string>(); // the attempts this process holds evidence of
  // What the runner counted, per owner and per case key, summed over attempts.
  const spent = new Map<string, number>();
  // The longest limit an attempt of each case ran under, by the key `cases` uses.
  const limits = new Map<string, number>();
  // Each case's Eyes journals, one per attempt that handed one over.
  const looked = new Map<string, ObservedEyes[]>();
  // How each attempt of each case ended, one per attempt this worker ran.
  const tried = new Map<string, ObservedAttempt[]>();
  // When the runner started each owner's earliest attempt, in epoch milliseconds.
  const began = new Map<string, number>();
  const laned = new Map<string, number>(); // the lane of the attempt `began` holds
  const started = startedIn?.(root);
  const add = (key: string, duration: number): void => void spent.set(key, (spent.get(key) ?? 0) + duration);
  // The medium is opened on the first execution that could use it, and only when
  // a head was named: a suite with one realm has nothing to reach it from
  // another process, and a listener nobody can find is a port for nothing.
  const journeys = driveJourneys(wire);
  const reports = journeys.reports;
  // The one place a spec's verdict is kept: it can be given before the page
  // has reported anything, or where no page ever does.
  const retire = (owner: string): void => void failed.add(owner);
  // Why a spec may have reached a service without its journey, and why, under no owner, every
  // spec the worker runs may have: those are retired as it closes, one not declared yet too.
  const doubts = new Map<string | undefined, Set<string>>();
  const doubt: ExecutionRecorder['doubt'] = (owner, why) => {
    if (owner !== undefined) retire(owner);
    include(doubts, owner, why);
  };
  let saidUnaddressable = false;
  // The cases whose story is missing a document, until it is written.
  const lostCases = new Set<string>();
  let seen = false;
  let instrumentation: string | undefined;

  return {
    root,
    heads,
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
    eyes: (owner, subject, attempt, journal) => {
      caseOf(owner, subject);
      const key = caseKey(owner, subject.id);
      if (journal !== undefined) append(looked, key, { attempt, journal });
      else if (!looked.has(key)) looked.set(key, []);
    },
    ended: (owner, subject, attempt) => {
      caseOf(owner, subject);
      const key = caseKey(owner, subject.id);
      append(tried, key, attempt);
    },
    follow: (context, owner, subject) => {
      const key = caseKey(owner, subject.id);
      const stops = [visited.follow(key, context), asked.follow(key, context)];
      return () => { for (const stop of stops) stop(); };
    },
    note: async (page, owner, subject, line, hook, opens) => {
      const answered = subject === undefined ? undefined : visited.draining(caseKey(owner, subject.id), page);
      const journal = await quietly(page, () => drainExecution(page, opens));
      answered?.(journal);
      if (journal === undefined) {
        if (subject !== undefined) unheard.add(caseKey(owner, subject.id));
        return 0;
      }
      seen = true;
      instrumentation = journal.instrumentation;
      const accumulated = owners.get(owner) ?? enteredModules();
      enterModules(accumulated, journal.modules);
      owners.set(owner, accumulated);
      if (journal.read !== undefined) listener?.laid(subject && caseKey(owner, subject.id), journal.read);
      if (subject !== undefined) {
        const held = caseOf(owner, subject);
        if (line !== undefined) reached.charge(caseKey(owner, subject.id), held, journal.modules, line, hook === true);
        enterModules(held, journal.modules);
        // The frame stays one object across its documents, so the story can say which frame each part ran in.
        if (journal.story !== undefined) stories?.add(storyCase(owner, subject), journal.story, page);
      }
      return journal.replaced ?? 0;
    },

    join: async (owner, origin, subject) => {
      if (heads.length === 0) return undefined;
      const given = recording.origin ?? origin;
      const url = addressable(given);
      if (url === undefined) {
        // No head hears of the journey, and another worker may have had an address: the row
        // this leaves stops that one's from speaking for the spec.
        if (owner === undefined) doubt(undefined, 'its worker opened a page for no test, with no address to scope a journey to');
        else retire(owner);
        // The sentence is here because this failure has a fix the generic one does
        // not name. Every attempt asks, and one answer serves the worker.
        if (saidUnaddressable) return undefined;
        saidUnaddressable = true;
        process.stderr.write(
          'variance-authority: journey recording scopes its cookie to an address that starts with http:// or https://, and ' +
            `was given ${given === undefined ? 'none' : JSON.stringify(given)}; set the project's \`baseURL\`, or \`origin\` in ` +
            '`varianceEvents` or `varianceExecution`. Heads will report nothing and this run will not narrow the next one\n',
        );
        return undefined;
      }
      const joined = await journeys.mint(url);
      if (owner === undefined) {
        ownerless.add(joined.journey);
        return joined;
      }
      minted.set(joined.journey, owner);
      if (subject !== undefined) mintedFor.set(joined.journey, { owner, subject });
      return joined;
    },

    doubt,

    declares: (testInfo, tests) => {
      const owner = ownerOf(root, testInfo);
      declared.set(owner, Math.max(tests, declared.get(owner) ?? 0));
      attempts.add(attemptKey(testInfo.testId, testInfo.retry));
      started?.reach(owner);
    },

    mark: (owner, complete, subject, duration, limit, start, lane) => {
      started?.reach(owner);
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
      if (!complete) retire(owner);
    },

    close: async () => {
      try {
        listener?.close();
        await journeys.settled();
        const own = new Set(minted.values());
        for (const owner of declared.keys()) {
          const why = doubtOf({ of: 'worker page', opened: ownerless.size > 0, own: own.has(owner) });
          if (doubts.has(undefined)) retire(owner);
          else if (why !== undefined) doubt(owner, why);
        }
        for (const [owner, whys] of doubts) {
          const more = whys.size > 1 ? ` (and ${whys.size - 1} more)` : '';
          process.stderr.write(`variance-authority: ${owner ?? 'every spec of this worker'} is recorded as incomplete and runs next time: ${[...whys][0]}${more}\n`);
        }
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
  function journalOf(accumulated: EnteredModules) {
    return {
      // No page may have reported: a spec can be retired without one.
      instrumentation: instrumentation ?? instrumentationId(recording.mode),
      modules: modulesEntered(accumulated),
    };
  }

  /** One case's accumulation, made on first sight from whichever half saw it first. */
  function caseOf(owner: string, subject: ObservedTest): EnteredModules {
    const key = `${owner}\u0000${subject.id}`;
    const held = cases.get(key) ?? {
      of: { file: owner, name: subject.name, id: subject.id, ...(subject.project === undefined ? {} : { project: subject.project }) },
      hits: enteredModules(),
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
      const listened = listener === undefined ? undefined : (heard.get(key) ?? listener.nothing);
      const said = listened !== undefined && unheard.has(key) ? withoutEmptyReads(listened) : listened;
      const lines = reached.of(key);
      const visits = visited.of(key);
      const endpoints = asked.of(key);
      return {
        ...held.of,
        ...(said === undefined ? {} : { said }),
        ...(settled === undefined ? {} : { stopped: settled }),
        ...(duration === undefined ? {} : { duration }),
        ...(limit === undefined ? {} : { limit }),
        ...(eyes === undefined ? {} : { eyes }),
        ...(attempts === undefined ? {} : { attempts }),
        ...(lines === undefined ? {} : { lines }),
        ...(visits === undefined ? {} : { visits }),
        ...(endpoints === undefined ? {} : { endpoints }),
        journal: journalOf(held.hits),
      };
    });
  }

  async function contribute(): Promise<void> {
    const staging = stagingDirectory();
    // A worker that entered nothing says so, or its tests read as lost with it.
    const stage = async (subjects: readonly ObservedSubject[], held: readonly ObservedCase[]): Promise<void> => {
      if (staging === undefined) return;
      await stageExecution(staging, {
        subjects,
        ...(held.length === 0 ? {} : { cases: held }),
        declared: Object.fromEntries(declared),
        attempts: [...attempts],
      });
    };
    if (!seen && heads.length === 0) {
      process.stderr.write(
        'variance-authority: execution recording is on and the page under test has no ' +
          'collector — build the application with `testSelectionProbes()` from ' +
          '`@variance-authority/sense/journal`, or the next `--since` will run ' +
          'every spec\n',
      );
      return stage([], []);
    }

    // Every spec this worker ran, whether or not the page had anything to
    // drain: a suite may instrument only its services, and the spec files are
    // still the owners those services report against.
    const everyOwner = new Set([...owners.keys(), ...minted.values(), ...failed]);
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
      ownerless,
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
      for (const subjects of stitchJourneys({ reports, heads, owners: keys, ownerless }).heads.values()) {
        for (const { owner: key, journal } of subjects) {
          const { owner, subject } = byKey.get(key)!;
          instrumentation ??= journal.instrumentation;
          enterModules(caseOf(owner, subject), journal.modules);
        }
      }
    }

    const subjects: ObservedSubject[] = [];
    // A retired spec has a row with nothing in it too, and so has one whose journey no head
    // can be believed on: another worker's row would speak for the whole file.
    for (const owner of new Set([...owners.keys(), ...failed, ...(stitched.complete ? [] : minted.values())])) {
      subjects.push({
        owner,
        complete: !failed.has(owner) && stitched.complete,
        ...(spent.has(owner) ? { duration: spent.get(owner)! } : {}),
        ...(began.has(owner) ? { start: began.get(owner)! } : {}),
        ...(laned.has(owner) ? { lane: laned.get(owner)! } : {}),
        journal: journalOf(owners.get(owner) ?? enteredModules()),
        ...(preconditions.has(owner) ? { preconditions: preconditions.get(owner)! } : {}),
      });
    }

    // One record per run. The page's crossings and every head's describe the
    // same executions of the same subjects, so a second call naming those
    // subjects reads to the merge as a second run and retires what the first
    // wrote. They are joined here and written once, against every inventory
    // the run drove.
    const timed = timedSubjects(joinObservations([subjects, ...stitched.heads.values()]), spent, began, laned);
    const joined = started?.on(timed) ?? besideTheFixture(timed);
    if (joined.length === 0) return stage([], []);

    // A merge retires what earlier runs recorded for every spec whose row says
    // it finished, and no worker sees whether another ran part of the same spec:
    // `fullyParallel`, a second project, a retry that landed elsewhere. So a run
    // with the reporter stages here, and the process that saw all of it folds.
    if (staging !== undefined) return stage(joined, observedCases());
    const held = observedCases();
    const record = await recordExecution({
      root,
      ...landing({ root, subjects: joined, cases: held, declared: Object.fromEntries(declared) }),
      ...(recording.cacheRoot === undefined ? {} : { cacheRoot: recording.cacheRoot }),
      ...(recording.coverageFile === undefined ? {} : { coverageFile: resolve(start, recording.coverageFile) }),
      ...(recording.suite === undefined ? {} : { suite: recording.suite }),
      ...(recording.mode === undefined ? {} : { mode: recording.mode }),
      ...(recording.preconditions === undefined
        ? {}
        : { preconditions: recording.preconditions }),
      ...(held.length === 0 ? {} : { cases: held }),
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
