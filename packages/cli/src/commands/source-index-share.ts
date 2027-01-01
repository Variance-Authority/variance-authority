// compass: variance-authority.reach
/**
 * The source index CI built, carried beside the mainline's record, for a
 * repository that opted in with `share.sourceIndex`.
 *
 * Building the index from nothing is minutes in a large repository, and CI pays
 * it on the mainline anyway, so `share --suite` publishes that index as one
 * more entry, its segments cut into pieces that are the entry's images: a
 * commit sends only the pieces no commit before it sent. An update with no
 * index, over another release's, or whose merge base moved past the commit its
 * index was layered over, fetches it as it starts, downloads only the segments
 * it does not hold, and reads only the files that differ. The share is not
 * asked while the merge base stays, and a checkout that bumps `variance` before
 * CI publishes in the new format reads every file.
 */

import type { ShareEntry } from '@variance-authority/core/share';
import type { SourceFetch } from '@variance-authority/sense/published';
import { sourceIndexEntry } from '../share-entries.js';

/** The entry this release's index is published and fetched under. */
async function sourceIndexEntryName(): Promise<string> {
  const { SOURCE_INDEX_VERSION } = await import('@variance-authority/sense/source-index');
  return sourceIndexEntry(SOURCE_INDEX_VERSION);
}

/**
 * The index at `root` as an entry at `commit`, its pieces its images, and the
 * bytes of one image when the share asks for it; or why it is not published.
 * `piece` is the most bytes one image holds, and `codec` how each is
 * compressed: none for a share that compresses what it stores.
 */
export async function sourceIndexEntryOf(
  root: string,
  at: { readonly commit: string; readonly head?: string },
  piece?: number,
  codec?: 'zstd',
): Promise<{ readonly entry: ShareEntry; readonly image: (digest: string) => Promise<Uint8Array> } | { readonly unpublished: string }> {
  const {
    sourceIndexPath,
    sourceIndexChain,
    sourceIndexWrittenIn,
    SOURCE_INDEX_VERSION,
    carriedSourceIndex,
  } = await import('@variance-authority/sense/source-index');
  const path = sourceIndexPath(root);
  const chain = await sourceIndexChain(path);
  const written = chain === undefined ? undefined : await sourceIndexWrittenIn(path);
  if (chain === undefined || written === undefined) return { unpublished: `this checkout has no source index at ${path} that reads` };
  if (written !== SOURCE_INDEX_VERSION) {
    return { unpublished: `the source index at ${path} was written in format version ${String(written)}, and this release writes ${String(SOURCE_INDEX_VERSION)}` };
  }
  const carried = await carriedSourceIndex(chain, piece, codec);
  const entry: ShareEntry = {
    name: await sourceIndexEntryName(),
    commit: at.commit,
    ...(at.head === undefined ? {} : { head: at.head }),
    images: [...carried.pieces],
    bytes: carried.bytes,
  };
  return { entry, image: carried.piece };
}

/**
 * {@link SourceFetch}: places the mainline's index at `into` and says whose it
 * is. Undefined, git not asked, when the repository did not opt in. Without an
 * index held, it says on stderr that the download starts, or why nothing was
 * placed. Over the index `held`, it asks the share once per merge base, places
 * only the entry the resolver finds at or behind a base other than the one
 * last seen, and says nothing unless it downloads. Once `signal` aborts it
 * reads no further piece and says nothing more.
 */
export const fetchFromMainline: SourceFetch = async (root, into, signal, held) => {
  // Loaded here: every reader of the index imports this, and a repository that did not opt in loads nothing more.
  const { rootShare } = await import('./mainline-selected.js');
  const { cacheRootFor } = await import('@variance-authority/sense/cache-root');
  const { rootConfig } = await import('@variance-authority/sense/record-location');
  // The opt-in first: a repository that did not opt in asks git nothing, and a share section that does not parse opts in to nothing.
  let share: ReturnType<typeof rootShare>;
  try {
    share = rootShare(rootConfig(root));
  } catch {
    return undefined;
  }
  if (share?.sourceIndex !== true) return undefined;
  // Over an index that stands, what stands is read whatever the share says, so nothing is told.
  const missed = (why: string): undefined => {
    if (held === undefined) process.stderr.write(`variance: CI's source index was not fetched, so every file is read: ${why}\n`);
    return undefined;
  };
  try {
    const { readerMainline } = await import('../share-lines.js');
    const { sourceIndexLayered, placeSourceIndex } = await import('@variance-authority/sense/source-index');
    const name = await sourceIndexEntryName();
    const chosen = await readerMainline({ share }, process.env, root);
    if ('missing' in chosen) return missed(`the share holds no ${name} (unconfigured: nothing answered from ${chosen.missing.join(', ')})`);
    const base = chosen.base === undefined ? {} : { base: chosen.base };
    const record = held === undefined ? undefined : await sourceIndexLayered(held);
    // Asked once per merge base: a CI that has not published at a new base yet is not asked again on every run.
    if (held !== undefined && (record === undefined || (record.mainline === chosen.name && record.base === chosen.base))) return undefined;
    const seen = record === undefined ? undefined : { layered: { mainline: record.mainline, commit: record.commit, ...base } };
    const { mainlineEntry } = await import('./mainline-entry.js');
    const found = await mainlineEntry({ share, cacheRoot: cacheRootFor(root) }, name, { env: process.env, cwd: root, mainline: chosen.name, ...base });
    signal.throwIfAborted();
    // Only a share that answered it holds nothing marks the base as asked; one that could not be read is asked again next run.
    const answered = 'miss' in found && (found.miss.kind === 'absent' || found.miss.kind === 'newer');
    if ('miss' in found) return (answered ? seen : undefined) ?? missed(`the share holds no ${name} (${'detail' in found.miss ? `${found.miss.kind}: ${found.miss.detail}` : found.miss.kind})`);
    const { mainline, commit, distance } = found.at;
    // The resolver's own verdict: an entry at or behind the merge base, and not the one the index already stands on.
    const nearer = distance !== undefined && distance >= 0 && (mainline !== seen?.layered.mainline || commit !== seen.layered.commit);
    if (seen !== undefined && !nearer) return seen;
    const whose = `${mainline}'s at ${commit.slice(0, 12)}`;
    const why = held === undefined ? 'this checkout has none, or one another release wrote' : 'this checkout\'s merge base moved, and CI published nearer it';
    process.stderr.write(`variance: fetching ${whose} source index, since ${why}\n`);
    const carried = await found.held.bytes();
    if (!(carried instanceof Uint8Array)) return missed(`the manifest of ${whose} did not read`);
    const images = new Set(found.held.entry.images ?? []);
    const placed = await placeSourceIndex(into, carried, async (digest) => {
      signal.throwIfAborted();
      if (!images.has(digest)) return undefined;
      const bytes = await found.held.image(digest);
      return bytes instanceof Uint8Array ? bytes : undefined;
    }, held);
    // A placement that failed records nothing, so the next run asks again.
    if (!placed) return missed(`a segment of ${whose} is missing or not what its digest says`);
    return { whose, layered: { mainline, commit, ...base } };
  } catch (error) {
    if (signal.aborted) return undefined;
    return missed(error instanceof Error ? error.message : String(error));
  }
};
