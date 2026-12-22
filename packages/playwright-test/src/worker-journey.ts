// compass: variance-authority.reach.journey
/**
 * What a worker asks the service for while no test runs.
 *
 * A hook and a worker's own fixture send requests too, some before the first
 * test and some after the last, and a line they ran that nobody hears of is a
 * line the next selection skips a spec over. So from the worker's start to its
 * end a context carries a journey: its test's while one runs, and otherwise one
 * no test owns, which every spec of the worker is kept for.
 *
 * A `request` context carries none: its jar is the suite's to save, and
 * Playwright offers no moment to take a cookie off before it is read. The
 * service never says when it is done with such a call, so no spec that made one
 * is believed whole, whichever service the call was for.
 *
 * A fixture the worker shares is the worker's while a test runs too: the first
 * test to need it has it set up, and the next one finds it made.
 */

import { chromium, test, type BrowserContext, type TestInfo } from '@playwright/test';
import { attemptJourney, type Asker, type AttemptJourney } from './attempt-journey.js';
import type { ExecutionRecorder } from './execution-recorder.js';
import { clientOf, hear, type Client, type ClientListener } from './playwright-client.js';
import { runsForWorker } from './preconditions.js';

/** What a recorder's worker carries: its journey while no test runs, and its latest one, for what it asks while one does. */
interface Worker {
  between?: AttemptJourney;
  latest?: AttemptJourney;
  /** The spec whose test or hook opened a context, or none where the worker's own fixture did. */
  readonly openedBy: WeakMap<BrowserContext, string | undefined>;
  /** Tell the recorder of a request that left without the worker's journey. */
  readonly lose: () => void;
}

/** The clients heard since this module loaded, and what tells whether one opened a context. */
const heard = new WeakMap<Client, () => boolean>();

/**
 * Hear, until the worker starts, whether `playwright` opens a context: a worker
 * fixture set up before ours may ask for something then, and again once ours is
 * torn down, and neither can be recorded.
 */
export function hearWorker(playwright: object): void {
  const client = clientOf(playwright);
  if (client === undefined) return;
  let opened = false;
  const open = async (): Promise<void> => void (opened = true);
  const stop = hear(client, { runAfterCreateBrowserContext: open, runAfterCreateRequestContext: open });
  heard.set(client, () => {
    stop();
    return opened;
  });
}

// A spec loads its fixtures before the runner sets up any, and every browser
// type shares one client with the runner's `playwright`.
hearWorker(chromium);

const workers = new WeakMap<ExecutionRecorder, Worker>();

function workerOf(recorder: ExecutionRecorder): Worker {
  let worker = workers.get(recorder);
  if (worker === undefined) workers.set(recorder, (worker = { openedBy: new WeakMap(), lose: () => recorder.uncarried() }));
  return worker;
}

/** The file whose test or hook runs now, or none while it is the worker's own fixture that does. */
function ownerNow(recorder: ExecutionRecorder): string | undefined {
  let testInfo: TestInfo;
  try {
    testInfo = test.info();
  } catch {
    return undefined;
  }
  return runsForWorker(testInfo) ? undefined : recorder.owner(testInfo);
}

/**
 * A page another spec left open shows what that spec asked for, and nothing
 * says whether the one that runs now reads it, so this one is not whole.
 */
function loseToOpenPages(recorder: ExecutionRecorder, between: AttemptJourney | undefined, now: (recorder: ExecutionRecorder) => string | undefined): void {
  const { openedBy } = workerOf(recorder);
  const openers = (between?.carried() ?? []).flatMap((context) => openedBy.get(context) ?? []);
  const owner = openers.length === 0 ? undefined : now(recorder);
  if (owner !== undefined && openers.some((opener) => opener !== owner)) recorder.mark(owner, false);
}

/** The worker of `recorder`, which asks for something when `asks` says so. */
function workerAsking(recorder: ExecutionRecorder, asks: Asker['asks']): Asker {
  const worker = workerOf(recorder);
  const { openedBy, lose } = worker;
  return {
    asks,
    owns: (context) => openedBy.has(context) && openedBy.get(context) === undefined,
    mint: async () => worker.latest?.mint(),
    held: () => worker.latest?.held(),
    lose,
  };
}

/** The worker, as it asks for something while the test of `testInfo` runs. */
export function workerDuring(recorder: ExecutionRecorder, testInfo: TestInfo): Asker {
  return workerAsking(recorder, () => runsForWorker(testInfo));
}

/** Mint `recorder`'s journey for no test, once and only for a context to carry. */
function betweenTests(recorder: ExecutionRecorder, minting: () => ReturnType<ExecutionRecorder['join']>): AttemptJourney {
  const worker = workerOf(recorder);
  // What the worker opened stays the worker's when a test's journey takes over the rest.
  const between = attemptJourney(minting, worker.lose, workerAsking(recorder, () => false));
  return Object.assign(worker, { between, latest: between }).between;
}

/** Carry the worker's journey, and hear what cannot, until the function returned is called; nothing in a run that records nothing or names no heads. */
export function startWorker(recorder: ExecutionRecorder | undefined, playwright: object, origin: string | undefined): () => Promise<void> {
  const client = clientOf(playwright);
  // Asked whatever the run records: the answer is what stops that listener.
  const opened = client !== undefined && heard.get(client)?.() === true;
  if (recorder === undefined || recorder.heads.length === 0) return async () => {};
  const { openedBy } = workerOf(recorder);
  const bare = new Set<object>();
  const listener: ClientListener = {
    // Heard before the test's own listener, which carries it by what this says.
    runAfterCreateBrowserContext: async (context) => {
      openedBy.set(context, ownerNow(recorder));
      await workerOf(recorder).between?.carry(context);
    },
    runBeforeCloseBrowserContext: async (context) => void (await workerOf(recorder).between?.leave(context)),
    runAfterCreateRequestContext: async (context) => void bare.add(context),
    runBeforeCloseRequestContext: async (context) => void bare.delete(context),
    onApiCallBegin: (_, { type, method }) => {
      // A hook may read a page another spec left open and close it before a test begins.
      loseToOpenPages(recorder, workerOf(recorder).between, ownerNow);
      // `context.request` makes the same call and is not told apart: with none
      // of the other kind open it is the only one there is.
      if (type === 'APIRequestContext' && method === 'fetch' && bare.size > 0) {
        const owner = ownerNow(recorder);
        if (owner === undefined) recorder.uncarried();
        else recorder.mark(owner, false);
      }
    },
  };
  betweenTests(recorder, () => recorder.join(undefined, origin));
  if (opened) recorder.uncarried();
  const unhear = hear(client, listener);
  return async () => {
    await endBetweenTests(recorder);
    unhear();
  };
}

/** End `attempt`, and give the contexts it left open the worker's journey until {@link endBetweenTests}. */
export async function endAttempt(attempt: AttemptJourney, recorder: ExecutionRecorder, origin: string | undefined): Promise<void> {
  let minted: ReturnType<ExecutionRecorder['join']> | undefined;
  const minting = () => (minted ??= recorder.join(undefined, origin));
  const left = await attempt.end(minting);
  const journey = betweenTests(recorder, minting);
  await Promise.all(left.map((context) => journey.carry(context)));
}

/**
 * A test of the spec `owner` begins, whose journey is `next`, or the worker is
 * done: what runs from here is not between two tests.
 */
export async function endBetweenTests(recorder: ExecutionRecorder, next?: AttemptJourney['mint'], owner?: string): Promise<void> {
  const worker = workerOf(recorder);
  const { between } = worker;
  delete worker.between;
  loseToOpenPages(recorder, between, () => owner);
  await between?.end(next);
}
