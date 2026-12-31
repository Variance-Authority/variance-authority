// compass: variance-authority.reach
/**
 * The record a checkout measures a change from, read in one order:
 *
 * 1. **This checkout's own**, whenever a run here has landed one: the base below
 *    it plus everything this branch ran since, and the fresher of the two.
 * 2. **The mainline's**, as CI published it, for a suite the root config gives
 *    to the share: fetched now, or fetched last for the mainline selected.
 * 3. **The primary checkout's**, in a worktree that has run nothing, when no
 *    record of the selected mainline was read. It is an offline fallback, and
 *    the reader says why the mainline's is not it.
 *
 * A checkout's first run is laid from what `lastFetchedMainline` gives a seam,
 * which has no selection to judge it by. `mainlineBase` owns the fetch and
 * `readableTestCoverage` which layer holds a record; this decides the order,
 * and says whose it gave.
 */

import { readFile } from 'node:fs/promises';
import type { LastFetched, RecordOrigin } from '@variance-authority/sense/mainline';
import type { OwnLayer } from '@variance-authority/sense/record-location';
import type { Repin } from '@variance-authority/sense/job-record';
import type { Env } from '../share-lines.js';
import { besideRead, checkoutRead } from './checkout-read.js';
import { mainlineBase, mainlineMissed, mainlineRead, mainlineReading, primaryRead, type MainlineAsk, type MainlineMissed, type MainlineRecord } from './mainline-base.js';
import { recordHeld } from './mainline-selected.js';
import { namedSuite, recordedSuite } from './suite-record.js';

/** Which record a reader measures from, where it is, and why the others were passed over. */
export type SuiteBase = (
  | {
      readonly from: 'own';
      readonly suite?: string;
      readonly file: string;
      /** The record's ledger after any re-pin; absent for a record laid before there was one. */
      readonly layer?: OwnLayer;
      /** What a fetched mainline record did to the pin, when one was read. */
      readonly repin?: Repin;
      /**
       * The mainline record that answers beside this one, when its runs record
       * says it holds part of the suite (`CommitRuns.part`): the read that
       * repinned it, or else the one this machine holds, with nothing fetched.
       */
      readonly beside?: MainlineRecord;
    }
  | { readonly from: 'mainline'; readonly suite: string; readonly file: string; readonly mainline: MainlineRecord }
  | { readonly from: 'primary'; readonly suite?: string; readonly file: string; readonly missed?: MainlineMissed }
  | { readonly from: 'none'; readonly suite?: string; readonly file: string; readonly missed?: MainlineMissed }
) & { readonly fetchCommand?: string };

export interface SuiteBaseOptions {
  /** The declared suite; the one the root config declares when it declares one, and none when it declares none. */
  readonly suite?: string;
  readonly cacheRoot?: string;
  readonly env?: Env;
  /** See {@link MainlineAsk.fetch}. Under `'never'` a checkout's own record is not repinned either. */
  readonly fetch?: MainlineAsk['fetch'];
  /** Pass over this checkout's own record, as one shard of a run does: see sense's `RecordLocationOptions.beneath`. */
  readonly beneath?: boolean;
}

/**
 * The record `root` measures a change from, in the order this module's header
 * gives. `missed` is present when the suite is given to the share and no
 * mainline record was read, so the reader can say why the record it holds is
 * not that one. A `none` names this checkout's own path, the one a run would
 * write.
 */
export async function suiteBase(root: string, options: SuiteBaseOptions = {}): Promise<SuiteBase> {
  const { declaredSuites, onlySuite } = await import('@variance-authority/sense/suites');
  const { testCoverageFile, readOwnLayer } = await import('@variance-authority/sense/record-location');
  const { readsHanded, readableTestCoverage } = await import('@variance-authority/sense/mainline');
  const { repinOwnLayer } = await import('@variance-authority/sense/job-record');
  const suites = declaredSuites(root);
  const suite = options.suite ?? onlySuite(suites);
  const declared = suites?.find((one) => one.name === suite);
  const named = { ...(suite === undefined ? {} : { suite }), ...(options.cacheRoot === undefined ? {} : { cacheRoot: options.cacheRoot }) };
  // Asked first so a suite the declaration does not carry, or no suite where
  // it declares several, is refused before anything is fetched.
  const own = testCoverageFile(root, named);
  const at = suite === undefined ? {} : { suite };
  const ask: MainlineAsk = {
    ...(options.env === undefined ? {} : { env: options.env }),
    ...(options.cacheRoot === undefined ? {} : { cacheRoot: options.cacheRoot }),
    ...(options.fetch === undefined ? {} : { fetch: options.fetch }),
  };
  // A shard passes over its own record only where a read was handed to it: see sense's `RecordLocationOptions.beneath`.
  const beneath = readsHanded(options.beneath === true, root, own, options.cacheRoot);
  if (!beneath && (await recordHeld(own))) {
    // The milestone under the checkout moves forward when the mainline's
    // newest record is one HEAD contains: see `repinOwnLayer`. A read that
    // fetches nothing can be killed mid-way, so it rewrites nothing either.
    const read = declared?.carry === 'share' && options.fetch !== 'never' ? await mainlineBase(root, declared, ask) : undefined;
    const repin = read === undefined || 'miss' in read ? undefined : await repinOwnLayer(own, fetchedOf(read), root);
    const layer = await readOwnLayer(own);
    const beside = await besideOf(root, own, declared, read, ask);
    return { from: 'own', ...at, file: own, ...(layer === undefined ? {} : { layer }), ...(repin === undefined ? {} : { repin }), ...(beside === undefined ? {} : { beside }) };
  }

  const { base: read, fetchCommand } = await mainlineReading(root, declared, ask);
  const hint = fetchCommand === undefined ? {} : { fetchCommand };
  if (read !== undefined && !('miss' in read)) return { from: 'mainline', suite: read.suite, file: read.coverage, mainline: read, ...hint };
  const missed = read === undefined ? {} : { missed: read };

  // With no mainline record fetched here, the nearest layer under this
  // checkout's own is the primary checkout's, the same one a first run lays.
  // A miss names the mainline selected, so nothing fetched for another answers,
  // and a share section that does not parse names none, so nothing fetched does.
  const selected = read?.miss.kind === 'unconfigured' ? null : read?.mainline;
  const nearest = await readableTestCoverage(root, { ...named, selected, beneath });
  if (nearest !== own && (await recordHeld(nearest))) return { from: 'primary', ...at, file: nearest, ...missed, ...hint };
  return { from: 'none', ...at, file: own, ...missed, ...hint };
}

/**
 * Whose record was read, for a suite given to a share: this checkout's own, or
 * the one its mainline published. Absent for any other suite, which has only
 * the one record and nothing to tell apart.
 */
export interface RecordSource {
  /** Absent when neither had one. */
  readonly from?: 'checkout' | 'mainline';
  /** The mainline asked, when one was. */
  readonly mainline?: string;
  /** How far the mainline's record is behind this checkout's merge base with it; negative when ahead. */
  readonly distance?: number;
  /** Which record was read: `select`'s first note, the line `covering`'s text opens with, and a line on stderr beside its `--format refs`. */
  readonly says: string;
}

/** The record a reader was given, whether it is there, whose it is, and why the mainline's is not it. */
export interface FoundRecord {
  readonly at: string;
  readonly held: boolean;
  readonly source?: RecordSource;
  /** The suite and explicit fetch command resolved by the read. */
  readonly suite?: string;
  readonly fetchCommand?: string;
  /** Present when the share was asked and gave no record. */
  readonly missed?: MainlineMissed;
  /** Whose record {@link at} is: this checkout's own, the mainline's, or the primary checkout's; absent when none is held. */
  readonly origin?: RecordOrigin;
  /** The mainline record {@link at} was laid on: its own ledger's pin, or the mainline's record itself; absent when nothing names one. */
  readonly pinned?: NonNullable<OwnLayer['pinned']>;
  /** The mainline's record, read beside this checkout's own when that holds part of the suite: see `SuiteBase`'s `beside`. */
  readonly beside?: FoundRecord;
}

/**
 * The record of the suite this checkout measures from, in the order `suiteBase` gives every base
 * reader: this checkout's own, else the mainline's (ADR-0084), else, in a worktree, the primary
 * checkout's as the offline fallback.
 *
 * A suite the root config does not give to a share has no mainline record, and reads the nearest
 * layer that holds one. For a suite given to a share the answer says whose record it read, because
 * they answer differently and a list alone does not say which.
 */
export async function recordedOrMainline(
  request: { readonly root: string; readonly suite?: string; readonly beneath?: boolean },
  options: Pick<SuiteBaseOptions, 'fetch'> = {},
): Promise<FoundRecord> {
  const { name, declared } = await namedSuite(request.root, request.suite);
  if (declared?.carry !== 'share') {
    const { file, origin } = await recordedSuite(request.root, name, request.beneath === true ? { beneath: true } : {});
    const selected = name === undefined ? {} : { suite: name };
    if (origin === undefined) return { at: file, held: false, ...selected };
    const pinned = origin === 'own' ? (await (await import('@variance-authority/sense/record-location')).readOwnLayer(file))?.pinned : undefined;
    return { at: file, held: true, origin, ...selected, ...(pinned === undefined ? {} : { pinned }) };
  }
  const suite = declared.name;
  const base = await suiteBase(request.root, { suite, ...options, ...(request.beneath === true ? { beneath: true } : {}) });
  const selected = { suite, ...(base.fetchCommand === undefined ? {} : { fetchCommand: base.fetchCommand }) };
  if (base.from === 'own') {
    const pinned = base.layer?.pinned === undefined ? {} : { pinned: base.layer.pinned };
    const beside = base.beside === undefined ? {} : { beside: mainlineFound(base.beside, { suite: base.beside.suite }, besideRead(base.beside)) };
    return { at: base.file, held: true, origin: 'own', ...selected, ...pinned, ...beside, source: { from: 'checkout', says: await checkoutRead(suite, request.root, base) } };
  }
  if (base.from === 'mainline') return mainlineFound(base.mainline, selected, mainlineRead(base.mainline));
  const mainline = base.missed?.mainline === undefined ? {} : { mainline: base.missed.mainline };
  if (base.from === 'primary') {
    const missed = base.missed === undefined ? {} : { missed: base.missed };
    return { at: base.file, held: true, origin: 'primary', ...selected, source: { from: 'checkout', ...mainline, says: primaryRead(suite, base.missed) }, ...missed };
  }
  if (base.missed === undefined) return { at: base.file, held: false, ...selected };
  return { at: base.file, held: false, ...selected, source: { ...mainline, says: mainlineMissed(base.missed) }, missed: base.missed };
}

/** A mainline record as the record a reader was given, with the note `says` on whose it is. */
function mainlineFound(read: MainlineRecord, selected: Pick<FoundRecord, 'suite' | 'fetchCommand'>, says: string): FoundRecord {
  const distance = read.distance === undefined ? {} : { distance: read.distance };
  const pinned = { mainline: read.mainline, commit: read.commit, ...(read.partial === true ? { partial: true as const } : {}) };
  return { at: read.coverage, held: true, origin: 'mainline', ...selected, pinned, source: { from: 'mainline', mainline: read.mainline, ...distance, says } };
}

/**
 * The mainline record a question asks beside this checkout's own `own`, when
 * its runs record says it holds part of the suite (`CommitRuns.part`): it was
 * laid on no base, and every run since left test files out, so a file none of
 * them loaded is the mainline's to answer. A record that does not say so may
 * hold the whole suite, and its silence is its answer. It is `read`, the
 * mainline record `suiteBase` already read for the repin, or else the one this
 * machine holds: nothing is fetched for it. Absent for a suite the share is not
 * given, and when the machine holds no mainline record of the suite.
 */
async function besideOf(
  root: string,
  own: string,
  declared: Parameters<typeof mainlineBase>[1],
  read: Awaited<ReturnType<typeof mainlineBase>> | undefined,
  ask: MainlineAsk,
): Promise<MainlineRecord | undefined> {
  if (declared?.carry !== 'share') return undefined;
  const { readCommitRuns } = await import('@variance-authority/sense/commit-runs');
  const runs = await readCommitRuns(own).catch(() => undefined);
  if (runs?.part !== true) return undefined;
  const held = read !== undefined && !('miss' in read) ? read : await mainlineBase(root, declared, { ...ask, fetch: 'never' });
  return held === undefined || 'miss' in held ? undefined : held;
}

/**
 * Lay the mainline's record into a checkout's own layer, where the run it
 * makes next lands on it: the coverage record, which carries its cases,
 * unaltered, and the runs record as a seed with `runs: 0`, by the same
 * `layFetchedMainline` a runner seam lays it with. Nothing is made up in place
 * of a runs record the entry did not carry.
 *
 * A seam lays it on its own before a run lands, so a checkout needs this only
 * when something reads the own layer before the first run: `variance share
 * --suite` lays it so the suite's run selects from it and the shards a CI run
 * hands on fold over it. Nothing is laid over a record the checkout already has.
 *
 * `instrumentation` is the probes of the run that lands next. A record written
 * under other probes is passed over and returned as such, because that run
 * could not be laid over it (`foreignProbes`): laid, it would fail every run
 * that lands on it. `undefined` is a landing that lays no coverage, which lays
 * over a base under any probes.
 */
export async function layMainline(
  root: string,
  record: MainlineRecord,
  instrumentation: string | undefined,
  options: { readonly cacheRoot?: string } = {},
): Promise<MainlineLaid> {
  const { testCoverageFile } = await import('@variance-authority/sense/record-location');
  const { foreignProbes } = await import('@variance-authority/sense/landing');
  const { withIndexLock, busyIndex } = await import('@variance-authority/sense/record-upkeep');
  const { layFetchedMainline } = await import('@variance-authority/sense/mainline');
  const own = testCoverageFile(root, {
    suite: record.suite,
    ...(options.cacheRoot === undefined ? {} : { cacheRoot: options.cacheRoot }),
  });
  if (instrumentation !== undefined) {
    const bytes = await readFile(record.coverage).catch(() => undefined);
    const written = bytes === undefined ? undefined : foreignProbes(bytes, instrumentation);
    if (written !== undefined) {
      return { passed: { suite: record.suite, file: record.coverage, instrumentation: written, run: instrumentation } };
    }
  }
  const laid = await withIndexLock(own, (lock) => layFetchedMainline(fetchedOf(record), lock));
  if (!laid.held) throw new Error(busyIndex(own));
  return laid.value ? { laid: own } : undefined;
}

/**
 * A mainline record {@link layMainline} did not lay: it was written under the
 * probes `instrumentation`, and the run about to land records under `run`, so
 * that run could not be laid over it.
 */
export interface MainlinePassedOver {
  readonly suite: string;
  /** The record passed over. */
  readonly file: string;
  /** The probes it was written under. */
  readonly instrumentation: string;
  /** The probes the run records under. */
  readonly run: string;
}

/**
 * What {@link layMainline} did: the path it laid the record at, or the record
 * it passed over for its probes; `undefined` when it laid nothing for any other
 * reason: the checkout has a record of its own, or this build does not read
 * the base.
 */
export type MainlineLaid = { readonly laid: string } | { readonly passed: MainlinePassedOver } | undefined;

/**
 * The note a reader gives for a mainline record {@link layMainline} passed over
 * for its probes: the record, the probes it was written under, and the probes
 * the run records under.
 */
export function mainlinePassedOver(passed: MainlinePassedOver): string {
  return `record of "${passed.suite}": the mainline's record at ${passed.file} was written under the probes ` +
    `\`${passed.instrumentation}\`, and this run records under \`${passed.run}\`, so no run here can be laid over it ` +
    'and it was not laid';
}

/** A read of the mainline, as the seams name what was fetched. */
function fetchedOf(record: MainlineRecord): LastFetched {
  return {
    suite: record.suite,
    mainline: record.mainline,
    commit: record.commit,
    fetched: record.fetched,
    ...(record.partial === true ? { partial: true } : {}),
    coverage: record.coverage,
    ...(record.runs === undefined ? {} : { runs: record.runs }),
  };
}
