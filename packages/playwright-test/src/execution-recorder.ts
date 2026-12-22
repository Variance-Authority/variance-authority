// compass: variance-authority.reach.crossings
/** What a worker's recorder offers the fixtures that drive it; `execution.ts` makes one. */

import type { BrowserContext, TestInfo } from '@playwright/test';
import type { CasePrecondition } from '@variance-authority/sense/case-said';
import type { EvaluatingPage, MintedJourney, ObservedAttempt, ObservedCase, ObservedSubject, RecordExecutionOptions } from '@variance-authority/sense/journal';
import type { ObservedTest } from './test-coordinate.js';

/** What a run saw: nothing in it is judged, and `complete` says only that no test of the spec failed. */
export interface SeenRun {
  readonly root: string;
  readonly subjects: readonly ObservedSubject[];
  readonly cases: readonly ObservedCase[];
  /** How many tests each owner's text declares, for the owners that could be counted. */
  readonly declared: Readonly<Record<string, number>>;
}

/** What of a run the record takes, and what of the record it may not retire. */
export type Landed = Pick<RecordExecutionOptions, 'subjects' | 'leftOut'>;

/** Decides how a run that no reporter folds lands. */
export type Landing = (run: SeenRun) => Landed;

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
   * Hear where the pages of `context` go and what they ask, for the paths the
   * case visited and the endpoints it asked, until the function returned is called. Called before the context's first page, and
   * stopped after its last drain.
   */
  readonly follow: (context: BrowserContext, owner: string, subject: ObservedTest) => () => void;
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
   * Mint this execution's journey, or nothing in a run that names no heads.
   *
   * One opaque id per attempt, not per subject: a flake and its retry are two
   * executions and the heads must be able to tell them apart. The caller puts
   * the cookies on every context the attempt drives, and the browser attaches
   * them to every request to the service's host that sends cookies: navigations,
   * subresources, a plain `fetch` from a page on the same port, `sendBeacon`, a
   * form POST. Nothing in the application is touched to carry it.
   *
   * Asked once an attempt: a second mint is a second execution, and its cookies
   * would overwrite the first's.
   */
  readonly join: (owner: string | undefined, origin?: string, subject?: ObservedTest) => Promise<MintedJourney | undefined>;
  /**
   * Say that something may have reached a service without the journey of `owner`,
   * so the spec is incomplete whatever {@link mark} says: no head says when it is
   * done with such a call. With no owner it was the worker's, and every spec it
   * runs is, one it has not begun too. Closing prints the first `why` of each.
   */
  readonly doubt: (owner: string | undefined, why: string) => void;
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
   * Say that this attempt is recorded here, and how many tests its spec's text
   * declares, so a run that reached fewer is not taken for the whole spec.
   */
  readonly declares: (testInfo: TestInfo, tests: number) => void;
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
  /** Keep how one attempt of a case ended, as the runner said it when the attempt's fixtures tore down. */
  readonly ended: (owner: string, subject: ObservedTest, attempt: ObservedAttempt) => void;
  /** What the case has said so far, or nothing where no listener runs; see `arranged.ts`. */
  readonly arranged: (owner: string, subject: ObservedTest) => readonly CasePrecondition[] | undefined;
  /** The checkout every path this recorder writes is named against. */
  readonly root: string;
  /** The services this run records under a journey; with none, nothing carries one. */
  readonly heads: readonly string[];
  /** Merge this worker's contribution into the index, or explain the silence. */
  readonly close: () => Promise<void>;
}
