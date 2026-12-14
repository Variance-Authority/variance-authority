/**
 * The two test-runner collectors, shared by the Jest and Vitest halves.
 *
 * A collector decides which bucket the probe log is writing into and reads the
 * buckets out when the file is done: `flat` keeps one for the file, `scoped`
 * one per case plus the ambient bucket no case owns. What a bucket is, and why
 * switching between them costs only what the last one touched, is in
 * `instrument/probe-log.cts`.
 *
 * Jest requires this from its setup file inside the sandbox, and the Vitest
 * setup module loads it with `createRequire`; both run the same code, so a
 * difference between the two runners' journals is a difference in the runner.
 * CommonJS for the reason `journal-format.cts` is.
 */

import async_hooks = require('node:async_hooks');
import crypto = require('node:crypto');
import caseOwner = require('./case-owner.cjs');
import journals = require('./journal-format.cjs');
import eyesFrames = require('./eyes-frame.cjs');
import preconditions = require('./case-preconditions.cjs');
import presence = require('./presence.cjs');
import probeCuts = require('../instrument/probe-cuts.cjs');
import probeLog = require('../instrument/probe-log.cjs');
import probeSet = require('../instrument/probe-set.cjs');
import storyListen = require('../instrument/story-listen.cjs');
import storyTap = require('../instrument/story-tap.cjs');
import stories = require('../story/format.cjs');
import type { ModuleId } from '../instrument/index.js';
import type { JourneyTrace } from './journey.js';

type Engine = ReturnType<typeof probeLog.createEngine>;
type Bucket = ReturnType<Engine['open']>;
type View = ReturnType<Engine['read']>;
type Presence = ReturnType<typeof presence.presenceOf>;
const { presenceOf, foldInto } = presence;
/** Where a case's story goes once the case settles; see `story/format.cts`. */
type StoryWriter = (key: string, bytes: Uint8Array) => void;

/** What the journal writer reads once the file is done with. */
interface Collector {
  /** Whether a bucket is kept per case. */
  readonly scoped: boolean;
  /**
   * What had run before the file's first test.
   *
   * Called once, from the first `beforeAll`. The scoped collector writes it as
   * the ambient frame there and starts a new ambient bucket.
   */
  seal(testFile: string): ReadonlyMap<ModuleId, Uint32Array>;
  /**
   * Everything the file entered, whichever case entered it, and a frame per
   * bucket where cases are recorded. Closes every bucket still open.
   */
  finish(testFile: string): {
    readonly modules: ReadonlyMap<ModuleId, Uint32Array>;
    readonly frames: readonly Uint8Array[] | undefined;
  };
  /**
   * The cases that made a crossing after they had settled.
   *
   * Empty in the mode that cannot see one: a variable has no memory of a case
   * that closed, so a late crossing lands in the ambient bucket unnamed.
   */
  runaways(): readonly string[];
  /** Every module whose probes registered in the realm, whichever bucket they wrote into. */
  registered(): readonly ModuleId[];
}

/** What a case frame calls the bucket no case owns; mirrors `AMBIENT` in `cases.ts`. */
const AMBIENT = '';

/** Where {@link preload} leaves the bucket it logs into, for the first collector to take. */
const LOADING = Symbol.for('variance-authority.test-selection.loading');

interface Holder {
  __VA__?: unknown;
  [LOADING]?: Bucket;
}

/** Where the runner half of the seam finds the scope; mirrors `CASE_SCOPE` in `cases.ts`. */
const CASE_SCOPE = Symbol.for('variance-authority.test-selection.cases');

/** Where a runner's environment leaves the application's tracing; mirrors `TRACE` in `jest-runtime.cts`. */
const TRACE = Symbol.for('variance-authority.test-selection.trace');

/**
 * The realm's engine, made and installed if this is the first collector in it.
 *
 * Exported for a host that loads instrumented modules before its first
 * collector exists: `runner.ts` installs the engine when it registers its
 * module hooks, and every probe that fires before a file is observed writes
 * into the idle bucket rather than into a missing root. A host that loads them
 * for the file it is about to run calls {@link preload} instead.
 *
 * Vitest without isolation evaluates this once per test file in one realm, and
 * every module the first file evaluated has already read the root and keeps it.
 * So a later file writes into the same engine through buckets of its own. The
 * two kinds of engine differ in whether the root asks an async scope on every
 * probe, which a realm decides once. So is whether a story is taped: the tap
 * is the root, and a module loaded before it would never write to it.
 */
function attach(holder: Holder, continuations: boolean, story = false): Engine {
  const found = probeLog.engineOf(holder.__VA__);
  if (found !== undefined) {
    if (found.scoped !== continuations) {
      throw new Error(
        'variance-authority: this realm is already recording ' +
          (found.scoped ? 'with' : 'without') +
          ' continuations, and a module keeps the recording it first found.',
      );
    }
    if (story && storyTap.tapOf(holder.__VA__) === undefined) {
      throw new Error(
        'variance-authority: this realm was recording before stories were asked for, and a module ' +
          'keeps the recording it first found, so a story would miss every module loaded before now.',
      );
    }
    return found;
  }
  const engine = probeLog.createEngine(continuations, probeSet.probeSet, probeCuts.createCuts(holder));
  holder.__VA__ = story ? storyTap.createTap(engine, storyTap.TAPE_LIMIT).root : engine.root;
  return engine;
}

/**
 * The realm's engine, installed ahead of the first collector and logging into
 * a bucket that collector takes as the one its file loaded into.
 *
 * For a host that loads instrumented modules on behalf of the test file it is
 * about to run. Vitest imports the case runner, then the `snapshotSerializers`
 * and `diff` files, and only then the setup module a collector is made in.
 * Under isolation, the default, a worker loads them for the one file it runs,
 * so what they evaluate is part of loading that file as much as a setup file's
 * imports are: a change to the top level of a module they import fails the
 * file whether or not any case of it prints through the serializer. In the
 * idle bucket nothing would read it, and no file would be credited with it.
 *
 * Only a realm this call starts gets the bucket: in one already recording, a
 * collector may be writing now, and switching buckets under it would take
 * what loads next away from its file.
 */
function preload(holder: Holder, continuations: boolean, story = false): Engine {
  const fresh = probeLog.engineOf(holder.__VA__) === undefined;
  const engine = attach(holder, continuations, story);
  if (fresh) {
    const bucket = engine.open(AMBIENT);
    engine.use(bucket);
    holder[LOADING] = bucket;
  }
  return engine;
}

/** The bucket {@link preload} opened, handed to the first collector that asks and to no other. */
function taken(holder: Holder): Bucket | undefined {
  const bucket = holder[LOADING];
  delete holder[LOADING];
  return bucket;
}

/**
 * The coordinate is `file\0declaration path\0ordinal`; a reader knows a case by
 * the middle one, and the ambient bucket by the only one it has.
 */
const nameOf = (key: string): string => key.split('\u0000')[1] || key.split('\u0000')[0] || AMBIENT;

const twoAtOnce = (open: string, opening: string): string =>
  `variance-authority: ${nameOf(open)} was still running when ${nameOf(opening)} started, ` +
  `in ${open.split('\u0000')[0]}. Per-case recording holds one case at a time, so this file ` +
  'is recorded as a whole: a change it reaches runs every case in it. Two cases open at once ' +
  'is a concurrent group, or a case that left work behind. Record with ' +
  '{ continuations: true } to follow every case through the async context and name the ' +
  'ones whose work outlived them.';

/**
 * One bucket for the file, holding every module the realm had loaded before it
 * as well as what it loads: a realm shared with an earlier file evaluates
 * nothing twice, so whatever is already in it is the file's to read.
 */
function flat(holder: Holder): Collector {
  const engine = attach(holder, false);
  const bucket = taken(holder) ?? engine.open(AMBIENT);
  engine.use(bucket);
  engine.carry();
  return {
    scoped: false,
    seal: () => presenceOf(engine.read(bucket)),
    finish: () => ({ modules: presenceOf(engine.close(bucket)), frames: undefined }),
    runaways: () => [],
    registered: () => engine.registered(),
  };
}

/**
 * One bucket per case.
 *
 * @param continuations Hold the case bracket in an async context rather than
 * a variable, and mark the cases whose work outlived them.
 * @param story Where each case's story goes as the case settles, when the run
 * asked for stories.
 * @param root The checkout the record names files against. Given, the scope
 * also keeps what Eyes hands each case, as `eyes-frame.cts` describes.
 * @param siteNamed How a warning names a precondition's call site, given by a
 * host that can load the addon; a sandboxed realm prints the site as it was
 * spelled.
 */
function scoped(
  holder: Holder,
  continuations: boolean,
  story?: StoryWriter,
  root?: string,
  siteNamed?: (site: string) => string,
): Collector {
  const engine = attach(holder, continuations, story !== undefined);
  const tap = story === undefined ? undefined : storyTap.tapOf(holder.__VA__);
  const { cuts } = engine;
  if (tap !== undefined) storyListen.listen(tap, holder);
  const buckets = new Map<string, Bucket>();
  const late = new Set<string>();
  // A bucket is written the moment its case settles and then dropped, so a
  // worker holds one case's log and the file's union, never every case until
  // `afterAll`.
  const union: Presence = new Map();
  const frames: Uint8Array[] = [];
  // How each case's body settled, by key: `true` when it threw or rejected. A
  // retry settles the same key again, and its answer replaces the first.
  const stopped = new Map<string, boolean>();
  // The journey id a case handed out, by case key: minted the first time the
  // case asks, so a case that never crosses a fence carries nothing. A late
  // bucket under the same key is the same case and names the same journey.
  const journeys = new Map<string, string>();
  // The trace a journey rides, where the runner's environment put one in this
  // realm: the application's tracing, initialized once for the worker. Then
  // every case runs inside a trace whose id is its journey, so the id is minted
  // as the case starts rather than the first time the case asks.
  const trace = (holder as { [TRACE]?: JourneyTrace })[TRACE];
  const journeyOf = (key: string): string => {
    let id = journeys.get(key);
    if (id === undefined) {
      // 32 hex digits: a trace id as W3C and every tracer spell it, and a
      // cookie value no engine encodes differently.
      id = crypto.randomUUID().replaceAll('-', '');
      journeys.set(key, id);
    }
    return id;
  };
  // The case running now, asked from inside it: the async store where there is
  // one, the variable where there is not, and no case at all in the ambient
  // bucket or once the file is tangled. Declared before the buckets it reads
  // because the recorder holds it.
  const running = (): string | undefined => {
    if (tangled) return undefined;
    const bucket = scopes === undefined ? current : scopes.getStore();
    if (bucket === undefined || bucket === ambient || bucket.key === AMBIENT) return undefined;
    return bucket.key;
  };
  // The case a precondition is said for: one whose body is running, and not one
  // that settled, whose late work no longer arranges anything. Once the file
  // is tangled the case cannot be told, and what is said goes to the file's
  // own bucket, which writes no case — as the crossings do.
  const recorder = preconditions.recorder(
    holder,
    () => {
      if (tangled) return AMBIENT;
      const bucket = scopes === undefined ? current : scopes.getStore();
      if (bucket === undefined || bucket === ambient || bucket.key === AMBIENT || !bucket.open) return undefined;
      return bucket.key;
    },
    continuations ? new async_hooks.AsyncLocalStorage() : undefined,
    siteNamed,
  );
  const close = (bucket: Bucket, name: string): View | undefined => {
    if (buckets.get(bucket.key) === bucket) buckets.delete(bucket.key);
    // Read before the bucket closes: the case's end is its last statement's.
    const times = cuts?.times(bucket);
    const view = engine.close(bucket);
    // Work that outlived its case did not settle it again: a second settling is a second attempt.
    const settled = outliving.get(bucket.key) === bucket ? undefined : stopped.get(bucket.key);
    if (outliving.get(bucket.key) === bucket) outliving.delete(bucket.key);
    const journey = journeys.get(bucket.key);
    // What the case said it arranged and what the code read in it; the file's
    // own bucket is no case.
    const heard = bucket.key === AMBIENT ? undefined : recorder.take(bucket.key);
    const spoke = heard !== undefined && (heard.said.length > 0 || (heard.read?.length ?? 0) > 0);
    // A case that crossed nothing is still a case that ran: its frame names it
    // in the case index, and says how it settled. Only the file's own bucket
    // has nothing to write when it entered nothing.
    if (view.rows.length === 0 && settled === undefined && journey === undefined && !spoke) return undefined;
    const settledOwner = settled === undefined ? name : caseOwner.settledCase(name, settled);
    const timedOwner = times === undefined ? settledOwner : caseOwner.timesCase(settledOwner, times);
    const owner = journey === undefined ? timedOwner : caseOwner.packJourney(timedOwner, journey);
    frames.push(journals.encodeLog(heard === undefined ? owner : caseOwner.packHeard(owner, heard), view));
    foldInto(union, view);
    return view;
  };
  // Per case, the bucket of work that outlived its settled attempt, apart from
  // the bucket of any attempt running now, and written before that attempt is:
  // a frame that settles nothing joins the attempt written before it.
  const outliving = new Map<string, Bucket>();
  const writeOutlived = (key: string): void => {
    const left = outliving.get(key);
    if (left !== undefined) close(left, key);
  };
  const bucketFor = (key: string): Bucket => {
    let bucket = buckets.get(key);
    if (bucket === undefined) {
      bucket = engine.open(key);
      buckets.set(key, bucket);
    }
    return bucket;
  };

  // What loaded before this collector existed, when a host loaded it for this
  // file, opens the file's ambient bucket, and `seal` reports it as loaded.
  const loading = taken(holder);
  if (loading !== undefined) buckets.set(AMBIENT, loading);
  let ambient = bucketFor(AMBIENT);
  // Set when a second case opens while one is still open and no async context
  // tells them apart. From then on every crossing is the file's, and the file
  // writes no case frame: a case credited with less than it reached is a case
  // a change can skip, and the file-level record is still exact.
  let tangled = false;
  // One case at a time, so the case running now is a variable that `enter`
  // and `release` move, and the probe never asks.
  let current = ambient;
  const scopes = continuations ? new async_hooks.AsyncLocalStorage<Bucket>() : undefined;
  if (scopes === undefined) engine.use(ambient);
  else {
    // The store holds the bucket itself, so asking costs one `getStore()`.
    engine.scope((): Bucket => {
      const bucket = scopes.getStore();
      if (bucket === undefined) return ambient;
      if (bucket.open) return bucket;
      // A crossing under a case that has already settled is that case still
      // working, which is the whole reason this mode exists.
      late.add(bucket.key);
      if (!bucket.closed) return bucket;
      // Its bucket is written already, so the late work opens a second under
      // the same key, and the reader joins the two frames into one case.
      let again = outliving.get(bucket.key);
      if (again === undefined) {
        again = engine.open(bucket.key);
        again.open = false;
        outliving.set(bucket.key, again);
      }
      return again;
    });
  }

  // The case bodies in flight, the attempts the runner has open, and whether
  // two of either have overlapped since the file last had none. Only an edge
  // that closes the one open attempt, with one body in flight and no overlap,
  // names its case: the runner gave up on it, and its statement in flight
  // ends there. Any other leaves the case to the file's end.
  const inFlight = new Set<Bucket>();
  let attempts = 0;
  let crowded = false;
  const attempted = (): void => {
    if (attempts === 0 && inFlight.size === 0) crowded = false;
    else crowded = true;
    attempts += 1;
  };
  const givenUp = (): void => {
    if (!crowded && attempts === 1 && inFlight.size === 1) {
      for (const bucket of inFlight) cuts?.stop(bucket);
      inFlight.clear();
    }
    if (attempts > 0) attempts -= 1;
  };
  const release = (bucket: Bucket): void => {
    // The body's last line hears what it changed before the hooks change more,
    // where it is the one case running: under continuations too.
    if (current === bucket || (inFlight.size === 1 && inFlight.has(bucket))) tap?.settle();
    bucket.open = false;
    inFlight.delete(bucket);
    if (current === bucket) {
      current = ambient;
      engine.use(ambient);
    }
    if (!bucket.closed) {
      writeOutlived(bucket.key);
      close(bucket, bucket.key);
    }
    if (tap === undefined || bucket.key === AMBIENT) return;
    // A case's story is its attempt, the hooks after its body with it: where
    // the runner said an attempt began, the story waits for it to end.
    if (owed !== undefined) owed.push(bucket.key);
    else tell([bucket.key]);
  };
  const tell = (keys: readonly string[]): void => {
    for (const key of keys) story!(key, stories.encodeStory(tap!.read(), key, stopped.get(key)));
    // The tape starts again once no case is running, so it holds one case at a
    // time where cases run one at a time, and never cuts one that is running.
    for (const [key, open] of buckets) if (key !== AMBIENT && open.open) return;
    tap!.reset();
  };
  // The cases settled in the attempt the runner said is on, while one is.
  let owed: string[] | undefined;
  const ended = (): void => {
    if (owed !== undefined && owed.length > 0) tell(owed);
    owed = undefined;
  };
  // A case is over when its body settles, not when it returns: an async case
  // returns a promise at its first await and everything past that await is
  // still the case. A synchronous one has no promise and is over on return.
  const settling = <Result,>(bucket: Bucket, body: () => Result): Result => {
    let answered: Result;
    try {
      answered = body();
    } catch (thrown) {
      stopped.set(bucket.key, true);
      release(bucket);
      throw thrown;
    }
    const thenable = answered as { then?: unknown } | null | undefined;
    if (thenable == null || typeof thenable.then !== 'function') {
      stopped.set(bucket.key, false);
      release(bucket);
      return answered;
    }
    return (answered as unknown as Promise<unknown>).then(
      (value) => { stopped.set(bucket.key, false); release(bucket); return value; },
      (thrown: unknown) => { stopped.set(bucket.key, true); release(bucket); throw thrown; },
    ) as unknown as Result;
  };
  const enter = <Result,>(key: string, body: () => Result, token?: unknown): Result => {
    recorder.entered(key, token);
    if (tangled) return body();
    if (scopes === undefined && current !== ambient) {
      tangled = true;
      console.warn(twoAtOnce(current.key, key));
      current = ambient;
      engine.use(ambient);
      return body();
    }
    writeOutlived(key);
    const bucket = bucketFor(key);
    bucket.open = true;
    cuts?.time(bucket);
    if (inFlight.size > 0) crowded = true;
    inFlight.add(bucket);
    attention?.entered(key);
    const carried = trace;
    const run = carried === undefined
      ? body
      : (): Result => carried.carry(journeyOf(key), nameOf(key), body);
    if (scopes !== undefined) return scopes.run(bucket, () => settling(bucket, run));
    current = bucket;
    engine.use(bucket);
    return settling(bucket, run);
  };
  const journey = (): string | undefined => {
    const key = running();
    return key === undefined ? undefined : journeyOf(key);
  };
  // A tangled file writes no case frame, so it keeps no journal either.
  const attention = root === undefined
    ? undefined
    : eyesFrames.attending(root, () => (tangled ? null : running()), (frame) => frames.push(frame));
  const { phase, within, where } = recorder;
  // One edge starts an attempt for both: what a `beforeEach` said for a case
  // that never ran is forgotten, and Eyes attends the attempt from here. One
  // the runner never said was over ends as the next begins.
  const begin = (token?: unknown): void => {
    attempted();
    ended();
    owed = [];
    recorder.begin(token);
    attention?.scope.begin();
  };
  const leave = (): void => { givenUp(); ended(); attention?.scope.leave(); };
  (holder as { [CASE_SCOPE]?: unknown })[CASE_SCOPE] = {
    enter, journey, phase, within, where, ...attention?.scope, begin, leave,
  };

  const ambientKey = (testFile: string): string => caseOwner.packCase(testFile, '', '');
  return {
    scoped: true,
    seal(testFile) {
      const before = ambient;
      buckets.delete(AMBIENT);
      ambient = bucketFor(AMBIENT);
      ambient.d = before.d;
      if (current === before) {
        current = ambient;
        if (scopes === undefined) engine.use(ambient);
      }
      const view = close(before, ambientKey(testFile));
      // What the code reads from now on is a case's, or nobody's.
      recorder.loaded();
      // Loading the file is no case's story.
      tap?.reset();
      return view === undefined ? new Map() : presenceOf(view);
    },
    finish(testFile) {
      ended();
      for (const [key, bucket] of buckets) {
        // A body still running when its file ends never settled: the runner
        // timed it out and moved on, and its journey stopped where it stood.
        // The file's own bucket is no case, and has nothing to settle.
        if (bucket.open && key !== AMBIENT) stopped.set(key, true);
        writeOutlived(key);
        close(bucket, key === AMBIENT ? ambientKey(testFile) : key);
      }
      for (const key of outliving.keys()) writeOutlived(key);
      recorder.finish();
      return { modules: union, frames: tangled ? undefined : frames };
    },
    runaways: () => [...late].map(nameOf),
    registered: () => engine.registered(),
  };
}

export = { attach, preload, flat, scoped, presenceOf, foldInto };
