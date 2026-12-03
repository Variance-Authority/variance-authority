// compass: variance-authority.reach
/**
 * The source index CI built, carried beside the mainline's record, for a
 * repository that opted in with `share.sourceIndex`.
 *
 * A release that changes the index's format makes the next update on every
 * checkout read every file, and in a large repository that is minutes. CI pays
 * it once on the mainline anyway, so `share --suite` publishes that index on
 * the mainline as one more entry, its segments cut into pieces that are the
 * entry's images. The share stores an image once, so a commit sends only the
 * pieces no commit before it sent: the segments its update wrote. An update
 * with no index, or over one another release wrote, fetches it as it starts,
 * places it beside its own, starts from it as it starts from another
 * checkout's, and reads only the files that differ; the mainline's record never
 * waits on it, and an update that finds another checkout's index of this
 * release drops it unawaited.
 *
 * An index this release wrote is layered over the mainline's again only once
 * the checkout's merge base moves past the commit it was layered over: the
 * fetch downloads only the segments the index does not hold, and the update
 * reads again only what the checkout changed since. Until then the update it
 * already has is the cheaper read, and the share is not asked.
 *
 * The checkout that bumps `variance` before CI has published an index in the
 * new format finds none, and reads every file, as it does without the setting.
 */

import type { ShareEntry } from '@variance-authority/core/share';
import type { SourceFetch } from '@variance-authority/sense';
import { sourceIndexEntry } from '../share-entries.js';

/** The entry this release's index is published and fetched under. */
async function sourceIndexEntryName(): Promise<string> {
  const { SOURCE_INDEX_VERSION } = await import('@variance-authority/sense');
  return sourceIndexEntry(SOURCE_INDEX_VERSION);
}

/**
 * The index at `root` as an entry at `commit`, its pieces its images, and the
 * bytes of one image when the share asks for it; or why it is not published.
 * `piece` is the most bytes one image holds.
 */
export async function sourceIndexEntryOf(
  root: string,
  at: { readonly commit: string; readonly head?: string },
  piece?: number,
): Promise<{ readonly entry: ShareEntry; readonly image: (digest: string) => Promise<Uint8Array> } | { readonly unpublished: string }> {
  const sense = await import('@variance-authority/sense');
  const path = sense.sourceIndexPath(root);
  const chain = await sense.sourceIndexChain(path);
  const written = chain === undefined ? undefined : await sense.sourceIndexWrittenIn(path);
  if (chain === undefined || written === undefined) return { unpublished: `this checkout has no source index at ${path} that reads` };
  if (written !== sense.SOURCE_INDEX_VERSION) {
    return { unpublished: `the source index at ${path} was written in format version ${String(written)}, and this release writes ${String(sense.SOURCE_INDEX_VERSION)}` };
  }
  const carried = await sense.carriedSourceIndex(chain, piece);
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
 * is. The update asks it as it starts, so it runs while the checkout is listed,
 * and a command that does not update the index never starts it. Undefined, with
 * nothing placed and git not asked, when the repository did not opt in. An
 * opted-in repository is told on stderr that the download starts, and why
 * nothing was placed when the share holds no index in this release's format,
 * cannot be read, or holds one that does not check out against its digests.
 * Once `signal` aborts, another checkout's index fits: it reads no further
 * piece, places nothing, and says nothing more.
 *
 * Over an index that stands, it places one only when the share holds an index
 * at a commit other than the one this index was last layered over, and says
 * nothing when it does not: the checkout's own update is the read then. It asks
 * the share nothing while the merge base is the commit that index was at.
 */
export const fetchFromMainline: SourceFetch = async (root, into, signal, over) => {
  // Loaded here: every reader of the index imports this, and the update asks only over another release's.
  const { rootShare } = await import('./mainline-selected.js');
  const { cacheRootFor, rootConfig } = await import('@variance-authority/sense/test-selection');
  // The opt-in first: a repository that did not opt in asks git nothing, and a share section that does not parse opts in to nothing.
  let share: ReturnType<typeof rootShare>;
  try {
    share = rootShare(rootConfig(root));
  } catch {
    return undefined;
  }
  if (share?.sourceIndex !== true) return undefined;
  const missed = (why: string): undefined => {
    process.stderr.write(`variance: CI's source index was not fetched, so every file is read: ${why}\n`);
    return undefined;
  };
  try {
    const { readerMainline } = await import('../share-lines.js');
    const chosen = await readerMainline({ share }, process.env, root);
    const named = 'missing' in chosen ? undefined : chosen;
    const layered = over.stands ? await layeredOver(over.index) : undefined;
    // The index stands over the mainline's at the merge base itself: nothing newer can be nearer.
    if (layered !== undefined && named?.name === layered.mainline && named.base === layered.commit) return undefined;
    const { mainlineEntry } = await import('./mainline-entry.js');
    const name = await sourceIndexEntryName();
    const found = await mainlineEntry({ share, cacheRoot: cacheRootFor(root) }, name, {
      env: process.env,
      cwd: root,
      ...(named === undefined ? {} : { mainline: named.name, ...(named.base === undefined ? {} : { base: named.base }) }),
    });
    signal.throwIfAborted();
    // Over an index that stands, a share with nothing newer than what it stands on is no news, and none is told.
    if ('miss' in found) {
      return over.stands ? undefined : missed(`the share holds no ${name} (${'detail' in found.miss ? `${found.miss.kind}: ${found.miss.detail}` : found.miss.kind})`);
    }
    const at = { mainline: found.at.mainline, commit: found.at.commit };
    if (layered !== undefined && layered.mainline === at.mainline && layered.commit === at.commit) return undefined;
    const whose = `${at.mainline}'s at ${at.commit.slice(0, 12)}`;
    const why = !over.stands ? 'this checkout has none, or one another release wrote' : 'this checkout\'s merge base moved past the one its index was layered over';
    process.stderr.write(`variance: fetching ${whose} source index, since ${why}\n`);
    const carried = await found.held.bytes();
    if (!(carried instanceof Uint8Array)) return missed(`the manifest of ${whose} did not read`);
    const images = new Set(found.held.entry.images ?? []);
    const { placeSourceIndex } = await import('@variance-authority/sense');
    const placed = await placeSourceIndex(into, carried, async (digest) => {
      signal.throwIfAborted();
      if (!images.has(digest)) return undefined;
      const bytes = await found.held.image(digest);
      return bytes instanceof Uint8Array ? bytes : undefined;
    }, over.stands ? over.index : undefined);
    if (!placed) return missed(`a segment of ${whose} is missing or not what its digest says`);
    await layeredAt(over.index, at);
    return whose;
  } catch (error) {
    if (signal.aborted) return undefined;
    return missed(error instanceof Error ? error.message : String(error));
  }
};

/** The mainline's index an index was last layered over: which mainline, and the commit CI published it at. */
interface LayeredOver {
  readonly mainline: string;
  readonly commit: string;
}

/** Kept beside the index, as its pieces are: the index's own, gone when nothing reads it. */
function layeredPath(index: string): string {
  return `${index}.mainline`;
}

/** What the index at `index` was last layered over, or undefined when no fetch placed one, or what it kept does not read. */
async function layeredOver(index: string): Promise<LayeredOver | undefined> {
  const { readFile } = await import('node:fs/promises');
  try {
    const kept = JSON.parse(await readFile(layeredPath(index), 'utf8')) as Partial<LayeredOver>;
    return typeof kept.mainline === 'string' && typeof kept.commit === 'string' ? { mainline: kept.mainline, commit: kept.commit } : undefined;
  } catch {
    return undefined;
  }
}

/** Keep that the index at `index` is layered over `at` next: a write that fails only makes the next update ask the share. */
async function layeredAt(index: string, at: LayeredOver): Promise<void> {
  const { writeCoverageBytes } = await import('@variance-authority/sense/test-selection');
  await writeCoverageBytes(layeredPath(index), Buffer.from(JSON.stringify(at), 'utf8')).catch(() => undefined);
}
