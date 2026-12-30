/**
 * The source index as published state: one step writes it, every reader reads it.
 *
 * A reader that scans is an update step in disguise, and a repository with four
 * readers pays for its diff four times — at a scope each reader chose for itself,
 * so each one also evicts the records the others kept. So the two jobs are two
 * functions. {@link updateSourceIndex} absorbs what moved into the checkout's
 * one index, over the whole checkout, and appends it as a layer. {@link
 * readPublishedSources} opens what was published and asks nothing of Git or the
 * disk beyond the index itself.
 *
 * A reader that finds nothing published is told apart by where it runs, and the
 * caller says where, because the caller's runner already decided it. In CI a
 * missing index is a pipeline that skipped a step, and building it there would
 * hide that the cache never arrived, so it refuses and names the step. On a
 * workstation it is the first run, and {@link publishedSources} builds it and
 * says so.
 */

// compass: variance-authority.reach.source-index

import { existsSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import type { FileRecord, Uses } from '@variance-authority/core/relate';
import type { Digest } from '@variance-authority/core/format';
import { codeUnitOrder } from '@variance-authority/core/segment';
import type { ParseCache, ParseKey, Parsed } from './cache.js';
import { keyFor, parseWay, seedPaths } from './files.js';
import type { NativeGitTree } from './native.js';
import { realPath } from './resolve.js';
import { placesOf, type Progress } from './progress.js';
import { sourceIndexPath } from './source-index.js';
import { updateNatively, type OtherIndex } from './native-update.js';
import { parseStoresFor } from './parse-store.js';
import { native as addon } from './addon.js';
import { makeCacheFolder } from './cache-folder.js';
import { markCheckout } from './test-selection/cache-layers.js';
import { openSourceIndexFile, type SourceIndexState } from './source-index-file.js';
import { SOURCE_INDEX_VERSION } from './source-index-format.js';
import {
  dropSourceIndex,
  fetchedSourceIndexPath,
  keepSourceIndexLayered,
  sourceIndexLayered,
  sourceIndexWrittenIn,
  sweepFetchedSourceIndexes,
  type SourceIndexLayered,
} from './source-index-copy.js';
import { usesOf } from './uses.js';

/** One published generation, opened for reading. */
export interface PublishedSources {
  /** The index file that was read. */
  readonly path: string;
  /** Whether it was whole, absent, or readable only up to a bad segment or one of another format version. */
  readonly state: SourceIndexState;
  /** The format version the unread segment names, when `state` is `other-version`. */
  readonly written?: number;
  /** Every file the last update read, sorted by path compared by code unit. */
  readonly records: readonly FileRecord[];
  /**
   * What each file's bytes said, keyed as the scan keys it. A reader passes it
   * to `taintRecords` so an unchanged file is answered without being opened;
   * what a reader adds stays in memory and is never saved.
   */
  readonly cache: ParseCache;
  /** The segment digests that were read, in order: the generation's identity. */
  readonly generation: readonly Digest[];
  /**
   * How each file uses each file it imports, joined from the records and parses
   * above when a walk asks for an edge. Nothing is stored for it.
   */
  readonly uses: Uses;
  /**
   * What the generation holds of one file beyond its record: the parse its
   * text was read into, and what each of the parse's specifiers resolved to,
   * in the parse's order. Undefined for a file the generation does not hold.
   */
  readonly indexed: (file: string) => IndexedFile | undefined;
}

/** {@link PublishedSources.indexed}: a file's parse and the targets its specifiers resolved to. */
export interface IndexedFile {
  readonly parsed?: Parsed;
  readonly targets: readonly (string | undefined)[];
}

/** Open the published generation at `path`. Reads the index and nothing else. */
export async function readPublishedSources(path: string): Promise<PublishedSources> {
  const file = await openSourceIndexFile(path);
  const stored = file.stored;
  const added = new Map<ParseKey, Parsed>();
  const cache: ParseCache = {
    get: (key) => added.get(key) ?? stored.parses.get(key),
    set: (key, parsed) => { added.set(key, parsed); },
    keep: () => {},
  };
  return {
    path,
    state: file.state,
    ...(file.written === undefined ? {} : { written: file.written }),
    records: [...stored.records.values()]
      .map((held) => held.record)
      .sort((left, right) => codeUnitOrder(left.file, right.file)),
    cache,
    generation: file.generation,
    uses: usesOf(stored.records, cache),
    indexed: (file) => {
      const held = stored.records.get(file);
      if (held === undefined) return undefined;
      const digest = held.record.digest;
      const parsed = digest === undefined ? undefined : cache.get(keyFor(digest, parseWay(file)));
      return { ...(parsed === undefined ? {} : { parsed }), targets: held.targets ?? [] };
    },
  };
}

/**
 * The records a scan seeded from `dirs` and `before` would have produced, taken
 * out of a generation scanned from the whole checkout.
 *
 * The same seeds the scan takes and the same walk over the edges it recorded, so
 * a reader with a narrower question gets the narrower graph without scanning.
 */
export function sourcesWithin(
  records: readonly FileRecord[],
  root: string,
  dirs: readonly string[],
  before: readonly string[] = [],
): readonly FileRecord[] {
  const byFile = new Map(records.map((record) => [record.file, record]));
  const queue = [...seedPaths(resolve(root), dirs, [...byFile.keys()]), ...before];
  const reached = new Set<string>();
  for (let head = 0; head < queue.length; head += 1) {
    const file = queue[head]!;
    const record = byFile.get(file);
    if (record === undefined || reached.has(file)) continue;
    reached.add(file);
    for (const edge of record.edges ?? []) queue.push(edge.to);
  }
  return records.filter((record) => reached.has(record.file));
}

export interface SourceUpdateOptions {
  /** The index to update. The checkout's own, from `sourceIndexPath`, when absent. */
  readonly index?: string;
  /** `false` reads each file's bytes from the working tree rather than from git's packs. */
  readonly packs?: boolean;
  /** Told each step as it starts and ends: the git listing, then the read of what changed. */
  readonly progress?: Progress;
  /**
   * The directories below `root` the index covers: what they hold and what
   * it reaches. The whole of `root` when absent.
   */
  readonly dirs?: readonly string[];
  /**
   * Asked when the index is missing or another release's: places at `into` one
   * CI published, such as the mainline's, and says whose it is. The update asks
   * it as it starts, lists the checkout meanwhile, and offers the addon what it
   * placed to start from; the addon writes the index, and `into` is removed.
   * `signal` aborts when another checkout's index fits, which the update starts
   * from without waiting: the fetch then stops and places nothing.
   */
  readonly fetch?: SourceFetch;
  /**
   * Ask `fetch` over an index this release wrote too, once an update started
   * it from a fetched index: `held` names it, and the addon writes the
   * checkout's part over what `fetch` places. `variance index` asks; a reader
   * that only brings the index up to date does not.
   */
  readonly layer?: boolean;
}

/**
 * {@link SourceUpdateOptions.fetch}: whose index it placed at `into`, if any,
 * and what to keep as the index's layered base: kept once the addon started
 * from the placed index, and, over `held`, when nothing was placed. `held` is
 * the index the update writes, given only when it stands, whose segments the
 * fetch links rather than downloads and whose layered base it reads.
 */
export type SourceFetch = (root: string, into: string, signal: AbortSignal, held?: string) => Promise<SourceFetched | undefined>;

/** What a {@link SourceFetch} placed, and the layered base it asks the update to keep. */
export interface SourceFetched {
  readonly whose?: string;
  readonly layered: SourceIndexLayered;
}

/** What one update read and what it published. */
export interface SourceUpdate {
  readonly path: string;
  /** What the index was before this update. */
  readonly was: SourceIndexState;
  /** The format version the index was written in, when `was` is `other-version`. */
  readonly written?: number;
  /** The index of another checkout this one started from, when it had none to stand on. */
  readonly from?: string;
  /** Whose index this update started from, fetched in place of one another release wrote. */
  readonly fetched?: string;
  /**
   * What the file system refused when this update wrote the index. Present only
   * then: the counts describe the scan, and the index on disk is what it was.
   */
  readonly refused?: string;
  /** Files the published generation holds. */
  readonly files: number;
  /** Files whose record this update rebuilt, because the published one no longer described them. */
  readonly reread: number;
  /**
   * Modules this update parsed: the files it reread that neither its index nor
   * the cache's parse store answered.
   */
  readonly parsed: number;
  /**
   * When this update began, before it read anything of the checkout: what it
   * holds is the checkout at this time or later, so what is published from it
   * says this and not when it was published.
   */
  readonly readStartedAt: string;
  /**
   * The listing of the checkout git gave this update's scan, for a step after
   * it — the code map — to carry rather than ask git again. Absent when git
   * could not list the checkout.
   */
  readonly listing?: NativeGitTree;
}

/**
 * Absorb what moved in the checkout into its source index, as one appended layer.
 *
 * The scope is the index's, whoever asks: the whole checkout, or for an index a
 * workspace keeps over what its member list names, the `dirs` that list names.
 * A reader's question is narrower than that and is answered by filtering what
 * was published; an index whose scope followed its last caller would be right
 * for one reader at a time.
 */
export async function updateSourceIndex(
  root: string,
  options: SourceUpdateOptions = {},
): Promise<SourceUpdate> {
  const readStartedAt = new Date().toISOString();
  const where = resolve(root);
  const path = options.index ?? sourceIndexPath(where);
  // The addon answers from the chain in place, and rebuilds one it cannot stand on.
  const dirs = options.dirs ?? ['.'];
  const missing = !existsSync(path);
  // An index kept in the checkout's own cache, its own or one beside it, reads the cache's parse store before it opens a file.
  // Asked now, answered while git lists: every route below awaits it.
  const cached = dirname(path) === dirname(sourceIndexPath(where));
  const asked = cached ? parseStoresFor(where) : undefined;
  asked?.catch(() => undefined);
  // A checkout with none to stand on — missing, damaged, another release's — starts from another checkout's, and reads what differs from it.
  // Asked while the tree is listed, as the stores are: only the addon knows whether this checkout's own chain stands.
  // A missing index waits for the answer before the listing, to say what it will read; only the addon knows whether one fits.
  const beside = cached ? indexesBeside(where, basename(path)) : undefined;
  // Started before the listing: a fetch is the slowest thing an update can wait on, and the listing does not need it.
  // Dropped when another checkout's index fits: the update starts from that one, and waits on no download.
  const into = fetchedSourceIndexPath(path);
  const dropped = new AbortController();
  const standing = options.fetch === undefined ? undefined : missing ? Promise.resolve('missing' as const) : standingOf(path);
  // Whether the update has no chain of its own: only then does another checkout's index stand in for CI's.
  const over = standing?.then((state) => state !== 'stands');
  const fetching = standing?.then(async (state) => {
    if (state === 'damaged') return undefined;
    // Over an index that stands, only one an update started from a fetched index is layered again, and only when asked.
    const held = state === 'stands' ? path : undefined;
    if (held !== undefined && (options.layer !== true || await sourceIndexLayered(held) === undefined)) return undefined;
    await sweepFetchedSourceIndexes(path);
    // A fetch keeps folders of its own beside the index's. Refused here, where the index's was deleted and is not this update's to make, it makes none.
    makeCacheFolder(dirname(path));
    // Dropped while the sweep ran: the download is not started at all.
    return dropped.signal.aborted ? undefined : options.fetch?.(where, into, dropped.signal, held);
  }).catch(() => undefined);
  // Removed once both the fetch and the addon are done with it, whichever ends last: a fetch that ends while git lists leaves it for the addon to open.
  // `into` is this update's alone, so a fetch that outlives it removes nothing of another's.
  let finished = (): void => undefined;
  const opened = new Promise<void>((resolve) => { finished = resolve; });
  const removed = fetching?.then(() => opened).then(() => dropSourceIndex(into)).catch(() => undefined);
  let waited = false;
  const reading = !missing ? undefined : (await beside ?? []).length > 0
    ? `reading the files of ${placesOf(where, dirs)} that differ from another checkout's index, or every file if none of theirs fits`
    : `reading every file of ${placesOf(where, dirs)}, because there is no index to update`;
  // The addon tries CI's after every checkout's: one on this machine is nearer.
  const published = over === undefined || fetching === undefined ? undefined : {
    over,
    placed: async () => {
      waited = true;
      return (await fetching)?.whose === undefined ? undefined : into;
    },
    drop: () => { dropped.abort(); },
  };
  // A fetch the update waited on has ended, and its copy is gone before the update answers.
  // One it never waited on is dropped, and neither it nor what removes its copy holds the update: a remote that hears no abort keeps neither.
  const natively = await updateNatively(realPath(where), path, options.progress, dirs, asked, reading, options.packs, beside, published)
    .finally(async () => {
      dropped.abort();
      finished();
      if (waited) await removed;
    });
  const answer = waited ? await fetching : undefined;
  if (options.index === undefined) markCheckout(realPath(where));
  const fetched = answer?.whose !== undefined && natively.from === into ? answer.whose : undefined;
  await keepLayered(path, missing || natively.rebuilt !== undefined, natively.refused === undefined ? answer : undefined, fetched !== undefined);
  return {
    path,
    was: missing ? 'missing' : natively.rebuilt ?? 'published',
    ...(natively.written === undefined ? {} : { written: natively.written }),
    ...(fetched === undefined ? {} : { fetched }),
    ...(natively.from === undefined || fetched !== undefined ? {} : { from: natively.from }),
    ...(natively.refused === undefined ? {} : { refused: natively.refused }),
    files: natively.files,
    reread: natively.reread,
    parsed: natively.parsed,
    readStartedAt,
    ...(natively.listing === undefined ? {} : { listing: natively.listing }),
  };
}

/**
 * Keep what the index at `path` is now layered over. An index the update
 * started from the fetched one is layered over it; one that was built or
 * rebuilt otherwise over none. Over one that stands, a fetch that placed
 * nothing keeps the merge base it asked about; one the addon did not start
 * from keeps nothing, so the next update asks again.
 */
async function keepLayered(path: string, built: boolean, answer: SourceFetched | undefined, started: boolean): Promise<void> {
  if (started) await keepSourceIndexLayered(path, answer?.layered);
  else if (built) await keepSourceIndexLayered(path, undefined);
  else if (answer !== undefined && answer.whose === undefined) await keepSourceIndexLayered(path, answer.layered);
}

/**
 * What the index at `path` is to a fetch: one this release wrote, which CI's is
 * layered under again only once the merge base moved; another release's, which
 * CI's replaces; or one that is damaged, which is the primary checkout's to
 * stand in for, by `others`, and never CI's.
 */
async function standingOf(path: string): Promise<'stands' | 'other' | 'damaged'> {
  const written = await sourceIndexWrittenIn(path);
  return written === undefined ? 'damaged' : written === SOURCE_INDEX_VERSION ? 'stands' : 'other';
}

/**
 * The index named `name` every other checkout of the repository keeps for `where`, the primary first, where one does, with the
 * parse store that checkout fills: its records are proven against that store, where this run would find it. The addon
 * lists them (`native/src/checkout_layers.rs`), as it does for the native CLI. None without the addon.
 */
async function indexesBeside(where: string, name: string): Promise<readonly OtherIndex[]> {
  return await addon()?.indexesBeside(realPath(where), name) ?? [];
}

/** The refusal a reader gives in CI when the index it reads was never published. */
export class SourceIndexUnpublished extends Error {
  override readonly name = 'SourceIndexUnpublished';
}

export interface PublishedSourcesOptions {
  /** Whether this runs in CI, as the caller's own runner decided it. */
  readonly ci: boolean;
  /** The command that publishes the index, named in the refusal and the notice. */
  readonly step: string;
  /** Told, in one line, when this builds an index nobody published. */
  readonly announce: (line: string) => void;
  /** The index to read. The checkout's own when absent. */
  readonly index?: string;
  /** How a local update reads bytes, as {@link SourceUpdateOptions} takes it. */
  readonly packs?: boolean;
  /** What a local update starts from when the index is another release's, as {@link SourceUpdateOptions} takes it. */
  readonly fetch?: SourceFetch;
}

/**
 * The published generation, or the reason there is none.
 *
 * Whole: returned as read. Missing, damaged, or written in another format
 * version in CI: refused, naming the step the pipeline lacks. Any of them
 * anywhere else: updated once — from the valid prefix, when there is one — with
 * a line saying which of them it was, then read.
 */
export async function publishedSources(
  root: string,
  options: PublishedSourcesOptions,
): Promise<PublishedSources> {
  return publishedThrough(root, options, readPublishedSources);
}

/**
 * What `read` answers of the published generation, under {@link publishedSources}'
 * policy: whole, returned as read; anything else refused in CI and updated once
 * elsewhere, then read again.
 */
export async function publishedThrough<Read extends { readonly state: SourceIndexState; readonly written?: number }>(
  root: string,
  options: PublishedSourcesOptions,
  read: (path: string) => Promise<Read>,
): Promise<Read> {
  const path = options.index ?? sourceIndexPath(resolve(root));
  const first = await read(path);
  if (first.state === 'published') return first;

  const what = first.state === 'missing'
    ? `no source index is published at ${path}`
    : first.state === 'other-version'
      ? `the source index at ${path} was written in format version ${String(first.written)}, ` +
        `and this release reads version ${String(SOURCE_INDEX_VERSION)}`
      : `the source index at ${path} is damaged, and reads only up to its first bad segment`;
  if (options.ci) {
    throw new SourceIndexUnpublished(first.state === 'other-version'
      ? `${what}. In CI the index is a step of the pipeline: run \`${options.step}\` with this release before this command.`
      : `${what}. In CI the index is a step of the pipeline: restore the cache that holds it, ` +
        `then run \`${options.step}\` before this command.`);
  }
  const doing = first.state === 'other-version' ? 'rebuilding' : 'updating';
  options.announce(`${what}; ${doing} it from the checkout, which is what \`${options.step}\` does.`);
  await updateSourceIndex(root, {
    index: path,
    ...(options.packs === undefined ? {} : { packs: options.packs }),
    ...(options.fetch === undefined ? {} : { fetch: options.fetch }),
  });
  return read(path);
}
