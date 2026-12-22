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
 * Playwright offers no moment to take a cookie off before it is read. What the
 * service ran for it comes home with the next journey the service serves, so
 * the recorder is told of the call, and believes the spec whole only if one was.
 *
 * A fixture the worker shares is the worker's while a test runs too: the first
 * test to need it has it set up, and the next one finds it made.
 */

import { chromium, test, type BrowserContext, type TestInfo } from '@playwright/test';
import { attemptJourney, ofWorker, type Asker, type AttemptJourney } from './attempt-journey.js';
import type { ExecutionRecorder } from './execution-recorder.js';
import { runsForWorker } from './preconditions.js';

interface WorkerListener {
  readonly runAfterCreateBrowserContext: (context: BrowserContext) => Promise<void>;
  readonly runBeforeCloseBrowserContext?: (context: BrowserContext) => Promise<void>;
  readonly runAfterCreateRequestContext: (context: object) => Promise<void>;
  readonly runBeforeCloseRequestContext?: (context: object) => Promise<void>;
  readonly onApiCallBegin?: (call: object, channel: { readonly type?: string; readonly method: string }) => void;
  readonly onApiCallEnd?: (call: object) => void;
}

/** Playwright's client instrumentation, which hears of every context its worker makes. */
interface Instrumented {
  readonly _instrumentation?: {
    readonly addListener: (listener: WorkerListener) => void;
    readonly removeListener: (listener: WorkerListener) => void;
  };
}

/** What a recorder's worker carries: its journey while no test runs, and its latest one, for what it asks while one does. */
interface Worker {
  between?: AttemptJourney;
  latest?: AttemptJourney;
}

/** The clients heard since this module loaded, and what tells whether one opened a context. */
const heard = new WeakMap<object, () => boolean>();

/**
 * Hear, until the worker starts, whether `playwright` opens a context: a worker
 * fixture set up before ours may ask for something then, and again once ours is
 * torn down, and neither can be recorded.
 */
export function hearWorker(playwright: object): void {
  const { _instrumentation: instrumentation } = playwright as Instrumented;
  if (instrumentation === undefined) return;
  let opened = false;
  const open = async (): Promise<void> => void (opened = true);
  const listener: WorkerListener = { runAfterCreateBrowserContext: open, runAfterCreateRequestContext: open };
  instrumentation.addListener(listener);
  heard.set(instrumentation, () => {
    instrumentation.removeListener(listener);
    return opened;
  });
}

// A spec loads its fixtures before the runner sets up any, and every browser
// type shares one client with the runner's `playwright`.
hearWorker(chromium);

/** The spec whose test or hook opened a context. */
const openedBy = new WeakMap<BrowserContext, string>();

const workers = new WeakMap<ExecutionRecorder, Worker>();

function workerOf(recorder: ExecutionRecorder): Worker {
  let worker = workers.get(recorder);
  if (worker === undefined) workers.set(recorder, (worker = {}));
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

/** No spec of the worker is whole: a call never answered, which no journey served since can bring home. */
function loseWorker(recorder: ExecutionRecorder): void {
  recorder.uncarried();
}

/** The worker, as it asks for something while the test of `testInfo` runs. */
export function workerDuring(recorder: ExecutionRecorder, testInfo: TestInfo): Asker {
  return {
    asks: () => runsForWorker(testInfo),
    mint: async () => workerOf(recorder).latest?.mint(),
    held: () => workerOf(recorder).latest?.held(),
    lose: () => loseWorker(recorder),
  };
}

/** Mint `recorder`'s journey for no test, once and only for a context to carry. */
function betweenTests(recorder: ExecutionRecorder, minting: () => ReturnType<ExecutionRecorder['join']>): AttemptJourney {
  const between = attemptJourney(minting, () => loseWorker(recorder));
  return Object.assign(workerOf(recorder), { between, latest: between }).between;
}

/** Carry the worker's journey, and hear what cannot, until the function returned is called. */
export function startWorker(recorder: ExecutionRecorder, playwright: object, origin: string | undefined): () => Promise<void> {
  const { _instrumentation: instrumentation } = playwright as Instrumented;
  const bare = new Set<object>();
  const calls = new Map<object, () => void>();
  const listener: WorkerListener = {
    // Heard before the test's own listener, which carries it by what this says.
    runAfterCreateBrowserContext: async (context) => {
      const owner = ownerNow(recorder);
      if (owner === undefined) ofWorker.add(context);
      else openedBy.set(context, owner);
      await workerOf(recorder).between?.carry(context);
    },
    runBeforeCloseBrowserContext: async (context) => void (await workerOf(recorder).between?.leave(context)),
    runAfterCreateRequestContext: async (context) => void bare.add(context),
    runBeforeCloseRequestContext: async (context) => void bare.delete(context),
    onApiCallBegin: (call, { type, method }) => {
      // `context.request` makes the same call and is not told apart: with none
      // of the other kind open it is the only one there is.
      if (type !== 'APIRequestContext' || method !== 'fetch' || bare.size === 0) return;
      calls.set(call, recorder.uncarried(ownerNow(recorder)));
    },
    onApiCallEnd: (call) => {
      calls.get(call)?.();
      calls.delete(call);
    },
  };
  betweenTests(recorder, () => recorder.join(undefined, origin));
  if (instrumentation !== undefined && heard.get(instrumentation)?.() === true) loseWorker(recorder);
  instrumentation?.addListener(listener);
  return async () => {
    await endBetweenTests(recorder);
    instrumentation?.removeListener(listener);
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
 * done: what runs from here is not between two tests. A page another spec left
 * open shows what that spec asked for, and nothing says whether this one reads
 * it, so this one is not whole.
 */
export async function endBetweenTests(recorder: ExecutionRecorder, next?: AttemptJourney['mint'], owner?: string): Promise<void> {
  const worker = workerOf(recorder);
  const { between } = worker;
  delete worker.between;
  const others = between?.carried().some((context) => openedBy.has(context) && openedBy.get(context) !== owner);
  if (owner !== undefined && others === true) recorder.mark(owner, false);
  await between?.end(next);
}
