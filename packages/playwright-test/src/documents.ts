/**
 * Every document a test's browser contexts held, drained when the test is done
 * with them.
 *
 * A Playwright spec over a probed application names nothing from this package,
 * yet its crossings are in the page; a recorder that drains only through
 * `variance` writes it as having entered nothing, and the next `--since` skips
 * it over the very line it walked. So every context the test makes is drained —
 * the runner's `context`, and one the spec opens with `browser.newContext()` —
 * and every frame of every page, because the application is not always in the
 * top one: Storybook runs it in `#storybook-preview-iframe`.
 *
 * A document the test replaced hands what it entered to the next document of
 * its origin in the same frame, which the next drain reads. One that went away
 * before the end, or that no later document took over, took its undrained
 * crossings with it. The owner is marked incomplete instead, so the next
 * selection runs the spec rather than skipping it on crossings lost.
 */

import type {
  BrowserContext,
  Fixtures,
  Frame,
  Page,
  PlaywrightTestArgs,
  PlaywrightWorkerArgs,
  Request,
  TestInfo,
} from '@playwright/test';
import { format } from 'node:util';
import { claimPageSource } from '@variance-authority/sense/journal';
import { attemptJourney, journeyOrigin, type AttemptJourney } from './attempt-journey.js';
import type { RecorderFixture } from './completed.js';
import type { VarianceEventWorkerFixtures } from './events.js';
import { heardRequests } from './requests.js';
import { testOf } from './test-coordinate.js';
import { endAttempt, endBetweenTests, workerDuring } from './worker-journey.js';

export interface VarianceDocumentFixtures {
  /**
   * Nothing a test reads. It is here to adopt every context the test makes,
   * and to drain them when the test is done.
   */
  readonly varianceDocuments: void;
}

let warned = false;
function unheard(): void {
  if (warned) return;
  warned = true;
  console.warn(
    'variance-authority: this Playwright client has no context instrumentation; ' +
      'a context a spec makes itself is not recorded, only the runner\'s `context`.',
  );
}

/**
 * Put this test's journey on `context` if it is not there yet, and name it;
 * nothing where no head is recorded.
 */
export async function carriedJourney(context: BrowserContext, testInfo: TestInfo): Promise<string | undefined> {
  return byTest.get(testInfo)?.journey.carry(context);
}

/** One test's documents, by the test, for the `context` fixture to hand its context to. */
const byTest = new WeakMap<TestInfo, TestDocuments>();

/**
 * Playwright's client instrumentation: what its own trace recorder hears every
 * context created and closed through. The public `browser.on('context')` is
 * not enough: `newContext` resolves without waiting for it, so the tape script
 * races the context's first page, and nothing is heard before a context
 * closes. A client without it says so, and only the runner's `context` is
 * adopted.
 */
interface Instrumented {
  readonly _instrumentation?: {
    readonly addListener: (listener: ContextListener) => void;
    readonly removeListener: (listener: ContextListener) => void;
  };
  /** The contexts open now, which its trace recorder starts each test with. */
  readonly _allContexts?: () => readonly BrowserContext[];
}

interface ContextListener {
  readonly runAfterCreateBrowserContext: (context: BrowserContext) => Promise<void>;
  readonly runBeforeCloseBrowserContext: (context: BrowserContext) => Promise<void>;
}

/**
 * `varianceDocuments`, automatic because a spec that opens its own context may
 * ask for no fixture: it hears every context made after it, and drains the
 * ones still open before `varianceCompleted` writes the story. The `context`
 * wrap adopts the runner's context, reused or not, and drains it after every
 * `afterEach` while it is still open — the last moment its crossings are
 * readable and the first they are all there.
 */
export const varianceDocumentFixtures: Fixtures<
  VarianceDocumentFixtures,
  RecorderFixture & Pick<VarianceEventWorkerFixtures, 'varianceEvents'>,
  PlaywrightTestArgs,
  PlaywrightWorkerArgs
> = {
  varianceDocuments: [
    async ({ playwright, varianceRecorder, varianceEvents }, use, testInfo) => {
      if (varianceRecorder === undefined) {
        await use();
        return;
      }
      const client = playwright as unknown as Instrumented;
      const instrumentation = client._instrumentation;
      // Before the test's prints are heard: the warning is ours, not the spec's.
      if (instrumentation === undefined) unheard();
      const origin = journeyOrigin(varianceEvents, testInfo);
      const documents = testDocuments(varianceRecorder, testInfo, origin);
      const listener: ContextListener = {
        runAfterCreateBrowserContext: (context) => documents.adopt(context),
        runBeforeCloseBrowserContext: async (context) => {
          await documents.settle(context);
          await documents.journey.leave(context);
        },
      };
      await endBetweenTests(varianceRecorder, documents.journey.mint, varianceRecorder.owner(testInfo));
      instrumentation?.addListener(listener);
      byTest.set(testInfo, documents);
      try {
        // One the worker or a `beforeAll` opened, which this test may drive.
        await Promise.all((client._allContexts?.() ?? []).map((context) => documents.journey.carry(context)));
        await use();
      } finally {
        instrumentation?.removeListener(listener);
        byTest.delete(testInfo);
        await documents.close().finally(() => endAttempt(documents.journey, varianceRecorder, origin));
      }
    },
    { auto: true },
  ],

  // Asking for `varianceDocuments` sets it up first and tears it down after.
  context: async ({ context, varianceDocuments }, use, testInfo) => {
    void varianceDocuments;
    const documents = byTest.get(testInfo);
    if (documents === undefined) {
      await use(context);
      return;
    }
    await documents.adopt(context);
    await use(context);
    await documents.settle(context);
  },
};

/**
 * How long a statement waits for the documents to be drained before it goes on
 * without them. A drain is one evaluation per frame and takes milliseconds; one
 * that takes longer is held up by the page — an open `alert` blocks every
 * evaluation until the test answers it, and the statement that would answer it
 * is the one waiting.
 */
const STATEMENT_WAIT_MS = 1000;

/** Whether `work` settles within {@link STATEMENT_WAIT_MS}. */
function settlesInTime(work: Promise<void>): Promise<boolean> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), STATEMENT_WAIT_MS);
    timer.unref();
    void work.then(() => {
      clearTimeout(timer);
      resolve(true);
    });
  });
}

/** One test's documents. */
interface TestDocuments {
  /** The one journey of this test, on every context it can reach. */
  readonly journey: AttemptJourney;
  /** Tape and watch `context`'s documents for this test, once, before they load. */
  readonly adopt: (context: BrowserContext) => Promise<void>;
  /** Drain `context`'s documents and stop watching it, once, while it is open. */
  readonly settle: (context: BrowserContext) => Promise<void>;
  /** Stop draining per statement, settle every context still open, and say whether any document was lost. */
  readonly close: () => Promise<void>;
}

/** A spec statement: the test line it is on, a hook's where `hook` says so. */
interface Statement {
  readonly line: number;
  readonly hook: boolean;
}

/** The statement after a drain that closes the page watch: one no test line is on. */
const CLOSES: Statement = { line: 0, hook: true };

/** A context this test adopted. */
interface Adopted {
  readonly watch: Watch;
  /** Stops hearing its requests, when the run tells them. */
  readonly unhear: () => void;
  /** Stops following where its pages go, once the last drain is in. */
  readonly unfollow: () => void;
  settled: boolean;
}

/**
 * The contexts whose documents are taped. A context the runner reuses outlives
 * the test that taped it, and an init script added twice runs twice.
 */
const taped = new WeakSet<BrowserContext>();

/** The contexts whose pages are claimed for this run, each once for the same reason. */
const claimed = new WeakSet<BrowserContext>();

/**
 * The documents of one test, drained before each statement the cadence plugin
 * ([`cadence-babel.cts`](./cadence-babel.cts)) marks with `__VA__.c`, so each
 * region is charged to the test line whose statement first reached it; what a
 * hook's statement reached, or a spec compiled without the plugin, is ambient.
 * Once a drain misses {@link STATEMENT_WAIT_MS} every later region is ambient,
 * since which statement reached it is no longer known. A drain that fails is
 * passed over: the document watch and the teardown drain decide.
 */
function testDocuments(
  recorder: NonNullable<RecorderFixture['varianceRecorder']>,
  testInfo: TestInfo,
  origin: string | undefined,
): TestDocuments {
  type Cut = (line: number, file: string, hook: boolean) => unknown;
  const realm = globalThis as { __VA__?: { c?: Cut } };
  const outerRealm = realm.__VA__;
  const outer = outerRealm?.c;
  const owner = recorder.owner(testInfo);
  const subject = testOf(testInfo);
  const adopted = new Map<BrowserContext, Promise<Adopted>>();
  // The documents each frame's drains carried from the ones it replaced.
  const carried = new Map<Frame, number>();
  let last: Statement | undefined;
  // The statement whose line the story opened last: each context's teardown
  // drain lays what it reads under the same line, not a second.
  let opened: Statement | undefined;
  let late = false;
  let lost = false;
  const journey = attemptJourney(() => recorder.join(owner, origin, subject), () => recorder.mark(owner, false), workerDuring(recorder, testInfo));
  let closed = false;
  let draining: Promise<void> = Promise.resolve();
  // What the pages sent, told only where a story is written.
  const requests = recorder.say === undefined ? undefined : heardRequests();

  const lineOf = (statement: Statement | undefined) => (late ? undefined : statement?.line);
  const open = (statement: Statement | undefined): void => {
    if (statement === undefined || late || opened === statement || adopted.size === 0) return;
    opened = statement;
    recorder.cut?.(owner, subject, statement.line, statement.hook);
  };
  /** Say `notes` at the end of `statement`'s line. */
  const tell = (statement: Statement | undefined, notes: readonly string[]): void => {
    if (notes.length === 0) return;
    open(statement);
    for (const note of notes) recorder.say?.(owner, subject, note);
  };
  const framesOf = (context: BrowserContext): Frame[] => context.pages().flatMap((page) => page.frames());
  /** Drain `frames` under `statement`, before `next`; resolves to whether every one was read. */
  const drain = async (frames: readonly Frame[], statement: Statement | undefined, next?: Statement): Promise<boolean> => {
    let read = true;
    for (const frame of frames) {
      try {
        carried.set(frame, (carried.get(frame) ?? 0) + (await recorder.note(frame, owner, subject, lineOf(statement), statement?.hook, next !== undefined && !next.hook)));
      } catch {
        // A frame detached between listing and draining, or a document torn
        // down mid-evaluation: its window is gone, which is the same fact as
        // a reload and is recorded the same way.
        read = false;
      }
    }
    return read;
  };
  const unsettled = async (): Promise<readonly BrowserContext[]> => {
    const contexts: BrowserContext[] = [];
    for (const [context, adoption] of adopted) if (!(await adoption).settled) contexts.push(context);
    return contexts;
  };
  const c: Cut = (line, file, hook) => {
    const theirs = outer?.(line, file, hook);
    // Once a drain was late no statement records its line, so none waits on
    // the held drain again: the teardown drain reads what they reached, and
    // says what the network did since, where the case is, as the page's notes.
    if (late) return theirs;
    // A hook or a helper declared in another file is no line of this spec's:
    // what the line before it changed is said, and what it changes is not.
    const ours = file === testInfo.file;
    const reached = last;
    const next = ours ? { line, hook } : CLOSES;
    if (ours) last = next;
    // What the network did is the line's as Node heard it, taken now, before the next line moves it.
    const heard = requests?.told() ?? [];
    draining = draining.then(async () => {
      open(reached);
      for (const context of await unsettled()) await drain(framesOf(context), reached, next);
      tell(reached, heard);
    });
    const waited = settlesInTime(draining).then((inTime) => {
      if (!inTime) late = true;
    });
    return theirs === undefined || theirs === null ? waited : Promise.all([theirs, waited]);
  };
  if (outerRealm === undefined) realm.__VA__ = { c };
  else outerRealm.c = c;
  const unheard = hearPrints(recorder, (text) => {
    // Said under the statement printing it, after what the pages did before it.
    const at = last;
    draining = draining.then(() => {
      open(at);
      recorder.say?.(owner, subject, text);
    });
  });

  const settle = async (context: BrowserContext): Promise<void> => {
    const adoption = adopted.get(context);
    if (adoption === undefined) return;
    const entry = await adoption;
    if (entry.settled) return;
    entry.settled = true;
    entry.watch.stop();
    // The last line's requests, taken before the context stops being heard
    // forgets what it still had out.
    const heard = requests?.told() ?? [];
    entry.unhear();
    // A page that held the statements' drain holds this one too, and the test's
    // timeout is all that would end it: the case is not believed whole instead.
    const inTime = await settlesInTime(draining);
    if (!inTime) late = true;
    if (inTime) {
      open(last);
      if (!(await drain(framesOf(context), last))) lost = true;
      tell(last, heard);
    }
    entry.unfollow();
    if (entry.watch.lost() || !inTime) lost = true;
  };

  return {
    journey,
    adopt: async (context) => {
      if (closed) return;
      const known = adopted.get(context);
      if (known !== undefined) {
        await known;
        return;
      }
      const adoption = (async (): Promise<Adopted> => {
        // Before any page loads: an application that reports itself would drain what this run reads.
        if (!claimed.has(context)) {
          claimed.add(context);
          await context.addInitScript(claimPageSource());
        }
        // And so the collector a page evaluates finds the tape.
        if (recorder.storyPage !== undefined && !taped.has(context)) {
          taped.add(context);
          await context.addInitScript(recorder.storyPage);
        }
        // And so its first request names this test to every service recorded.
        await journey.carry(context);
        return {
          watch: watchDocuments(context, carried),
          unhear: requests?.hear(context) ?? (() => {}),
          unfollow: recorder.follow(context, owner, subject),
          settled: false,
        };
      })();
      adopted.set(context, adoption);
      await adoption;
    },
    settle,
    close: async () => {
      unheard();
      if (outerRealm === undefined) delete realm.__VA__;
      else if (outer === undefined) delete outerRealm.c;
      else outerRealm.c = outer;
      for (const context of adopted.keys()) await settle(context);
      closed = true;
      if (lost) {
        recorder.mark(owner, false);
        recorder.lose?.(owner, subject);
      }
    },
  };
}

const PRINTS = ['log', 'info', 'warn', 'error', 'debug'] as const;

/**
 * Hear what the spec prints in the runner's process, as a Node case's tap hears
 * its console, while the run asks for stories; still printed. Returns what puts
 * the console back.
 */
function hearPrints(recorder: NonNullable<RecorderFixture['varianceRecorder']>, heard: (text: string) => void): () => void {
  if (recorder.say === undefined) return () => {};
  const printer = console;
  const originals = PRINTS.map((method) => [method, printer[method]] as const);
  for (const [method, original] of originals) {
    printer[method] = function (this: unknown, ...values: unknown[]): void {
      try {
        heard(`console.${method} ${format(...values)}`);
      } catch {
        // A value whose inspection throws is still printed below.
      }
      original.apply(this, values);
    };
  }
  return () => {
    for (const [method, original] of originals) printer[method] = original;
  };
}

interface Watch {
  /** Whether any document the test ran in was gone before it could be drained. */
  readonly lost: () => boolean;
  readonly stop: () => void;
}

/**
 * Count the documents each frame loaded, and notice the ones that went away.
 *
 * A navigation request is a new document: a hash change and `pushState` make
 * none, so a single-page application moving between its own routes, and
 * Storybook's manager switching stories, keep their realm and lose nothing. The
 * first request of a frame is the document the test opened; a second one
 * replaced it. A redirect is one document reached by two requests, and is
 * counted once. A window opened on an address asks for its first document
 * before Playwright has a frame for it, so that one is counted when the window
 * is reported; one whose window never is, is a document nobody read.
 */
function watchDocuments(context: BrowserContext, carried: ReadonlyMap<Frame, number>): Watch {
  const documents = new Map<Frame, number>();
  const frameless: Request[] = [];
  let lost = false;
  const loaded = (frame: Frame) => (documents.get(frame) ?? 0) > 0;

  const place = (request: Request) => {
    let frame: Frame;
    try {
      frame = request.frame();
    } catch {
      frameless.push(request);
      return;
    }
    documents.set(frame, (documents.get(frame) ?? 0) + 1);
  };
  const onRequest = (request: Request) => {
    if (request.isNavigationRequest() && request.redirectedFrom() === null) place(request);
  };
  const onDetached = (frame: Frame) => {
    if (loaded(frame)) lost = true;
  };
  const onGone = (page: Page) => () => {
    if ([page.mainFrame(), ...page.frames()].some(loaded)) lost = true;
  };
  const watched = new Map<Page, { readonly gone: () => void }>();
  const onPage = (page: Page) => {
    const gone = onGone(page);
    watched.set(page, { gone });
    page.on('framedetached', onDetached);
    page.on('close', gone);
    page.on('crash', gone);
    frameless.splice(0).forEach(place);
  };

  context.on('request', onRequest);
  context.on('page', onPage);
  for (const page of context.pages()) onPage(page);

  return {
    // A frame lost a document its drains did not carry to the next one.
    lost: () => lost || frameless.length > 0 || [...documents].some(([frame, count]) => count - 1 > (carried.get(frame) ?? 0)),
    stop: () => {
      context.off('request', onRequest);
      context.off('page', onPage);
      for (const [page, { gone }] of watched) {
        page.off('framedetached', onDetached);
        page.off('close', gone);
        page.off('crash', gone);
      }
    },
  };
}
