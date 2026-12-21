/**
 * The realm's recording engine, shared by every collector a realm makes: who
 * installs it, and the bucket a host loading modules ahead of the first
 * collector logs into. CommonJS for the reason `journal-format.cts` is.
 */

import probeCuts = require('../instrument/probe-cuts.cjs');
import probeLog = require('../instrument/probe-log.cjs');
import probeSet = require('../instrument/probe-set.cjs');
import storyEvidence = require('../instrument/story-evidence.cjs');
import storyTap = require('../instrument/story-tap.cjs');
import util = require('node:util');

type Engine = ReturnType<typeof probeLog.createEngine>;

/** What a case frame calls the bucket no case owns; mirrors `AMBIENT` in `cases.ts`. */
const AMBIENT = '';

/** Where {@link preload} leaves the bucket it logs into, for the first collector to take. */
const LOADING = Symbol.for('variance-authority.test-selection.loading');

/** The realm's global, as every caller holds it. */
type Holder = { __VA__?: unknown };
/** The realm's global with the bucket {@link preload} leaves on it. */
type Loading = Holder & { [LOADING]?: ReturnType<Engine['open']> };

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
  const lengthOf = (value: unknown): number => !util.types.isProxy(value) && Array.isArray(value) ? value.length : 0;
  holder.__VA__ = story ? storyTap.createTap(engine, storyTap.TAPE_LIMIT, false, storyEvidence.createEvidence(lengthOf)).root : engine.root;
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
    (holder as Loading)[LOADING] = bucket;
  }
  return engine;
}

/** The bucket {@link preload} opened, handed to the first collector that asks and to no other. */
function taken(holder: Holder): ReturnType<Engine['open']> | undefined {
  const bucket = (holder as Loading)[LOADING];
  delete (holder as Loading)[LOADING];
  return bucket;
}

export = { AMBIENT, attach, preload, taken };
