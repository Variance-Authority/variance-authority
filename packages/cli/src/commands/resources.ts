import { said } from '../here.js';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { HistoryStore } from '@variance-authority/history';
import type { PngDecoder } from '@variance-authority/png';
import type { Change } from '@variance-authority/sense/change';
import type { ExecutionNarrowing, TestDistance, Unmeasured } from '@variance-authority/sense/narrowing';
import type { Stand, StandQuestion } from '@variance-authority/sense/stands';
import type { Precision } from '@variance-authority/sense/suites';
import type { RasterStore } from '@variance-authority/raster';
import type { Relations } from '@variance-authority/core/relate';
import type { Config } from '../config.js';
import type { JourneyReading } from './journeys.js';
import { OperatorError } from '../exit.js';
import { probesGap, probesNote } from './probes-gap.js';
import { selectingRecord, suiteRecord } from './suite-record.js';
import { cacheOf } from './cache-of.js';

/**
 * The machine-shaped things a run needs before it can start: a decoder, a store,
 * a place to put bytes.
 *
 * Together in one file because they share a single rule, and it is the rule that
 * makes them safe to resolve outside the operator's config: **none of these may
 * change a verdict.** A store swapped for another must decide the same thing
 * about the same inputs (spec 0004); the two PNG decoders are held to
 * byte-identical RGBA; the render cache is content-addressed, so a wrong location
 * costs a re-render and can never produce a wrong image. That is why the
 * environment is allowed a say here and nowhere else in the configuration.
 */

/**
 * Pick the PNG decoder, preferring the fast one and never failing over it.
 *
 * Decoding is 90% of a raster comparison (journal 0016), and libvips is 1.5×
 * `pngjs` per image and up to 12× when several decode at once, because it runs
 * on libuv's threadpool instead of the main thread. That is the largest single
 * lever on how long a red run takes.
 *
 * It is also a **native addon**, which means it is absent on any platform its
 * prebuilt binaries do not cover and inside any bundle that cannot carry one. So
 * `auto` degrades to `pngjs` instead of refusing to run: a machine without the
 * binary should produce the same verdicts more slowly, never no verdicts. The
 * two decoders are held to byte-identical RGBA by `decoder.test.ts`, which is
 * what makes silent substitution safe — this changes what a run *costs* and
 * never what it *decides*.
 *
 * `sharp` explicitly is the one setting that does fail loudly. An operator who
 * asked for it on a build machine wants to know the binary is missing, rather
 * than discover it as an unexplained slowdown six months later.
 */
export async function decoderFor(config: Config): Promise<PngDecoder | undefined> {
  const choice = config.decoder ?? 'auto';
  if (choice === 'pngjs') return undefined;

  try {
    const { sharpDecoder } = await import('@variance-authority/png-sharp');
    return sharpDecoder;
  } catch (error) {
    if (choice === 'sharp') {
      const advice = await import('@variance-authority/png-sharp/load-failure').then(
        ({ sharpLoadAdvice }) => sharpLoadAdvice(error),
        () => 'Install @variance-authority/png-sharp, which this package depends on',
      );
      throw new OperatorError(
        'config sets `decoder: "sharp"` and the native decoder could not be loaded: ' +
          `${messageOf(error)}. ${advice}, or remove the key to fall back to pngjs automatically.`,
        { cause: error },
      );
    }
    return undefined;
  }
}

/**
 * Where suite indexes are kept: this run's, and any a share handed over.
 *
 * In the cache, on the same argument as `renderCacheRoot` in `renders.ts`, and one
 * more. An index is addressed by the commit it was written at, so a wrong
 * location costs a fetch and never an answer; and because the address is a
 * commit rather than a branch, a checkout that moves between branches
 * accumulates both evaluations instead of overwriting one with the other.
 */
export function suiteIndexRoot(config: Pick<Config, 'cacheRoot'>): string {
  return join(cacheOf(config), 'suite');
}

/**
 * Where a report read from a share is kept: one directory per entry digest,
 * holding the report at its path in the repository, or at `run.json` when the
 * configured report is outside the repository, and the images a reader opened
 * at the paths the report names them by. The entry's image table sits beside
 * that directory as `<digest>.images.json`.
 *
 * In the cache and never at `config.report`, because the configured path is
 * where this checkout's own run writes, and a record from CI put there would be
 * read back as a run this checkout made.
 */
export function sharedReportRoot(config: Pick<Config, 'cacheRoot'>): string {
  return join(cacheOf(config), 'report');
}

/**
 * What the last run recorded entering, read against this diff.
 *
 * Absent when no snapshot has been written for this repository — the ordinary
 * state of a project whose build carries no probes, and the reason this narrows
 * nothing rather than refusing. A snapshot that exists and cannot be read is the
 * other case entirely: something wrote it, and a run that silently ignored it
 * would look identical to one that never had it.
 *
 * With `relations`, a changed file the journal holds no row for is asked of
 * the graph: its importers, and theirs, until one is a test or has a row with
 * probes behind it. Without, that file stays `unread`, which keeps no subject
 * in the run and is named in its notes. A bumped package arrives in `diff` as
 * the files that import it, changed whole.
 *
 * Every changed module is checked against the text it was recorded from before
 * its line ranges are read, because a snapshot is recorded by being *run* and a
 * suite is run over a dirty tree far more often than a clean one. Without that
 * check the hunks of this diff are charged to whatever region happens to sit at
 * those numbers now — a different region, belonging to different subjects, or to
 * none at all, which is an exclusion nobody checked. A module recorded over an
 * edit is read from the text the landing kept, in the cache layers of
 * `checkout`: the directory the record was found from, spelled as it was then.
 * The cache is keyed by that spelling, and the top of the checkout as git
 * spells it resolves symbolic links, so it can name a layer nothing wrote.
 */
export async function journeyAgainst(
  root: string,
  diff: string,
  relations?: Relations,
  /** A snapshot somewhere other than this repository's cache — one named by `--execution`. */
  at?: string,
  checkout: string = root,
  /**
   * What the suite declares: `unmeasured: 'nothing'` for one that declines
   * relations, so a file its record did not measure selects nobody, and its
   * precision, and the changed files it ignores.
   */
  suite: {
    readonly unmeasured?: Unmeasured | undefined;
    readonly precision?: Precision | undefined;
    readonly ignore?: readonly string[] | undefined;
  } = {},
): Promise<ExecutionNarrowing | undefined> {
  return (await recordAgainst(root, diff, { relations, at, checkout, ...suite }))?.narrowing;
}

/**
 * {@link journeyAgainst} over the record `suite` selects from, with what it
 * declares. A suite at `file` or `symbol` precision reads the import
 * graph, so `scan` builds one when the caller had none to hand over. A record
 * cut under probes this build does not place carries the note that says so.
 */
export async function suiteJourney(
  root: string,
  diff: string,
  relations: Relations | undefined,
  suite: string | undefined,
  scan: () => Promise<Relations>,
): Promise<(ExecutionNarrowing & { readonly probes?: string }) | undefined> {
  const { file, ...declared } = await selectingRecord(root, suite);
  const { byRelations } = await import('@variance-authority/sense/suites');
  const graph = relations ?? (byRelations(declared.precision) ? await scan() : undefined);
  const narrowing = await journeyAgainst(root, diff, graph, file, root, declared);
  // A record cut under other probes narrows as it holds it, and says what that
  // leaves open, as a note in the run's list, which ends its notes itself.
  const gap = narrowing === undefined ? undefined : await probesGap(file, root, suite);
  return narrowing === undefined || gap === undefined ? narrowing : { ...narrowing, probes: probesNote(gap).replace(/\.$/, '') };
}

/**
 * {@link journeyAgainst}, and with `distances` how far the change travelled to
 * each test it selected, from the same decode of the snapshot.
 */
export async function recordAgainst(
  root: string,
  diff: string | Change,
  options: {
    readonly relations?: Relations | undefined;
    readonly at?: string | undefined;
    readonly checkout?: string | undefined;
    readonly unmeasured?: Unmeasured | undefined;
    /** The suite's `ignore` globs; absent ignores nothing. */
    readonly ignore?: readonly string[] | undefined;
    /** The suite's precision; absent reads regions. */
    readonly precision?: Precision | undefined;
    readonly distances?: boolean;
    /**
     * `false` for a diff that is the whole change as given, a patch handed in:
     * a module recorded over a kept text it does not name is left unread,
     * rather than read as an edit undone since.
     */
    readonly undone?: false;
  },
): Promise<{ readonly narrowing: ExecutionNarrowing; readonly distances?: readonly TestDistance[] } | undefined> {
  const { relations, at, checkout = root, unmeasured, ignore, precision } = options;
  const { textAtRecording, changedLines } = await import('@variance-authority/sense/change');
  const { keptTexts, keptDigests } = await import('@variance-authority/sense/covering');
  const { distanceByExecution, narrowByExecution } = await import('@variance-authority/sense/selection');
  // FIXME: reads what this machine holds, not the record `select` reads, so a new worktree answers from a stale record (#962).
  const file = at ?? (await suiteRecord(root));
  const sourceAt = textAtRecording(root, (typeof diff === 'string' ? changedLines(diff) : diff.lines).keys());
  const asked = {
    sourceAt,
    keptText: keptTexts(checkout),
    ...(options.undone === false ? {} : { keptDigests: keptDigests(checkout) }),
    root,
    ...(relations === undefined ? {} : { relations }),
    ...(unmeasured === undefined ? {} : { unmeasured }),
    ...(ignore === undefined ? {} : { ignore }),
    ...(precision === undefined ? {} : { precision }),
  };

  return fromRecord(file, async () => options.distances === true
    ? await distanceByExecution(file, diff, asked)
    : { narrowing: await narrowByExecution(file, diff, asked) });
}

/**
 * The files of `changed` the record at `at` holds no measurement of, which only
 * a graph of this checkout can answer for; none when there is no record.
 */
export async function leftToRelations(
  root: string,
  at: string,
  changed: readonly string[],
  suite: { readonly unmeasured?: Unmeasured | undefined; readonly ignore?: readonly string[] | undefined },
): Promise<readonly string[]> {
  const { filesLeftToRelations } = await import('@variance-authority/sense/selection');
  return await fromRecord(at, async () => await filesLeftToRelations(at, changed, {
    root,
    ...(suite.unmeasured === undefined ? {} : { unmeasured: suite.unmeasured }),
    ...(suite.ignore === undefined ? {} : { ignore: suite.ignore }),
  })) ?? [];
}

/** What `read` answers from the record at `file`; `undefined` when there is no record, or it measured nothing. */
async function fromRecord<Answer>(file: string, read: () => Promise<Answer>): Promise<Answer | undefined> {
  const { RecordWithoutCoverage } = await import('@variance-authority/sense/record');
  try {
    return await read();
  } catch (error) {
    // A record whose run instrumented nothing measured nothing: it narrows nothing, as no record does.
    if (isMissing(error) || error instanceof RecordWithoutCoverage) return undefined;
    throw new OperatorError(
      `the recorded execution journal at ${said(file)} could not be read: ${messageOf(error)}. ` +
        'A run that ignored it would look exactly like a run that never had one.',
      { cause: error },
    );
  }
}

/**
 * The journal asked once per stand, each answer kept for the tests standing
 * there. A journal that is gone by the time it is asked again answers
 * `undefined`, the way a journal that was never there does.
 */
export async function recordPerStand(
  stands: readonly Stand[],
  ask: (question: StandQuestion) => ReturnType<typeof recordAgainst>,
): ReturnType<typeof recordAgainst> {
  const { askPerStand } = await import('@variance-authority/sense/stands');
  let missing = false;
  const answer = await askPerStand(stands, async (question) => {
    const asked = await ask(question);
    if (asked === undefined) missing = true;
    return asked ?? { narrowing: { whole: [], entered: [], unread: [], stale: [], because: [] } };
  });
  return missing ? undefined : answer;
}

/**
 * The recorded partings, and the pool they were drawn from.
 *
 * Beside `journeyAgainst`, reading the same snapshot for the other question:
 * that one asks *who can be ruled out of this diff*, this one asks *who took a
 * different path through the same module*. The absence rule is the same and the
 * failure is not — a missing snapshot narrows nothing there and answers nothing
 * here, so both are reported rather than either being read as a clean result.
 *
 * The pool is returned alongside the findings because it cannot be recovered
 * from them. An observer that entered no module with source of its own appears
 * in no divergence at all, and a truncated observation appears in none by rule,
 * so a caller holding only `found` cannot tell a pool of two from a pool of
 * five that mostly went nowhere.
 */
export async function recordedJourneys(
  root: string,
  observers?: readonly string[],
  /** A snapshot somewhere other than this repository's cache — one `landJourneys` just wrote. */
  at?: string,
): Promise<JourneyReading> {
  const { readTestCoverage, journeyDivergences } = await import('@variance-authority/sense/coverage');
  const { RecordWithoutCoverage } = await import('@variance-authority/sense/record');
  // FIXME: reads what this machine holds, not the record `select` reads, so a new worktree answers from a stale record (#962).
  const file = at ?? (await suiteRecord(root));

  let coverage;
  try {
    coverage = await readTestCoverage(file);
  } catch (error) {
    // The path either way. An operator whose build carries no probes has to be
    // told where the file this wanted would have been, and that is precisely the
    // reading with no snapshot to carry it. A record whose run instrumented
    // nothing carries none either.
    if (isMissing(error) || error instanceof RecordWithoutCoverage) return { at: file };
    throw new OperatorError(
      `the recorded execution journal at ${file} could not be read: ${messageOf(error)}. ` +
        'A reading that skipped it would look exactly like a repository that never recorded anything.',
      { cause: error },
    );
  }

  const wanted = observers === undefined ? undefined : new Set(observers);
  const held = new Set(coverage.tests.map((test) => test.file));
  const inScope = coverage.tests.filter((test) => wanted === undefined || wanted.has(test.file));

  const entered = new Map<string, Set<string>>();
  for (const module of coverage.modules) {
    if (!module.instrumented) continue;
    for (const block of module.blocks) {
      if (!block.source) continue;
      for (const test of block.testFiles) {
        if (wanted !== undefined && !wanted.has(test)) continue;
        let names = entered.get(test);
        if (names === undefined) entered.set(test, (names = new Set()));
        names.add(block.name);
      }
    }
  }

  return {
    at: file,
    entered: new Map(
      [...entered].sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
        .map(([subject, names]) => [subject, sorted([...names])]),
    ),
    recorded: {
      ...(coverage.commit === undefined ? {} : { commit: coverage.commit }),
      whole: sorted(inScope.filter((test) => test.complete).map((test) => test.file)),
      // Counted, not dropped. The instrument excludes these because a recording
      // that stopped early cannot prove an absence; a caller that could not see
      // how many it excluded would read a shrunken pool as an agreeing one.
      truncated: sorted(inScope.filter((test) => !test.complete).map((test) => test.file)),
      unrecorded: sorted((observers ?? []).filter((name) => !held.has(name))),
      found: journeyDivergences(
        coverage,
        observers === undefined ? {} : { observers },
      ),
    },
  };
}

/** Unique, in the code-unit order every other list in the snapshot is sorted by. */
function sorted(names: readonly string[]): readonly string[] {
  return [...new Set(names)].sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));
}

export function isMissing(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: unknown }).code === 'ENOENT'
  );
}

/**
 * The history record the config asks for, or nothing.
 *
 * `undefined` rather than `createAbsentStore()` when no `history` is configured,
 * and the difference is not cosmetic: the absent store answers *questions*, and
 * what the run needs to decide first is whether to compute anything at all. A run
 * with no record configured must not hash three hundred snapshots in order to
 * hand them to something that discards them.
 */
export async function historyFor(config: Config): Promise<HistoryStore | undefined> {
  if (config.history === undefined) return undefined;

  const { createHttpHistoryStore } = await import('@variance-authority/history/client');
  return createHttpHistoryStore({
    endpoint: config.history.endpoint,
    token: config.history.token,
    project: config.history.project ?? config.project,
  });
}

/**
 * The store the config asks for.
 *
 * Switching implementations must change no verdict for the same inputs (spec
 * 0004), which is why every durable variant is built on `createDurableStore`'s
 * layout rather than reimplementing the identity partition.
 */
export async function storeFor(config: Config): Promise<RasterStore> {
  if (config.retention === 'ephemeral') {
    const { createEphemeralStore } = await import('@variance-authority/raster');
    return createEphemeralStore();
  }

  const baselines = config.baselines;
  if (baselines === undefined) {
    // `parseConfig` refuses this combination, so reaching it means the config was
    // built in code. Still refused rather than defaulted: a durable run that
    // invented a baseline root would compare against a directory nobody chose.
    throw new OperatorError('`durable` retention needs a `baselines` store, and none is set');
  }

  switch (baselines.kind) {
    case 'directory': {
      const { createDurableStore } = await import('@variance-authority/store/durable');
      const { renderCacheRoot } = await import('./renders.js');
      // Same rule as the LFS arm below, and for the same reason: every on-disk
      // placement in `docs/placement.md` is a directory the operator commits, so
      // nothing but baselines is written under the tracked root. See
      // {@link renderCacheRoot}.
      return createDurableStore(baselines.root, {
        cacheRoot: renderCacheRoot(config),
        ...(baselines.path !== undefined ? { path: baselines.path } : {}),
        // The operator's, unlike the cache root above. A record that is not
        // there costs the run evidence a verdict may turn on, so where it goes
        // is a decision this process is not entitled to make on its own.
        ...(baselines.records !== undefined ? { recordRoot: baselines.records } : {}),
      });
    }
    case 'lfs': {
      const { createLfsStore } = await import('@variance-authority/store/lfs');
      const { renderCacheRoot } = await import('./renders.js');
      return createLfsStore({
        root: baselines.root,
        // Nothing but baselines is written under the tracked root. See
        // {@link renderCacheRoot} for why this is not the operator's decision to
        // make in the config file and why it is safe for it not to be.
        cacheRoot: renderCacheRoot(config),
        ...(baselines.pattern !== undefined ? { pattern: baselines.pattern } : {}),
        ...(baselines.path !== undefined ? { path: baselines.path } : {}),
        ...(baselines.records !== undefined ? { recordRoot: baselines.records } : {}),
      });
    }
    case 'remote': {
      const { createRemoteStore } = await import('@variance-authority/remote/store');
      return createRemoteStore({
        endpoint: baselines.endpoint,
        ...(baselines.token !== undefined ? { token: baselines.token } : {}),
      });
    }
  }
}

/** The default artifact writer: bytes to a path, parents created. */
export async function writeArtifactToDisk(path: string, bytes: Buffer): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, bytes);
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
