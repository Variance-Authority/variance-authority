import { digestString } from '@variance-authority/core/format';
import { isAbsolute, relative, resolve } from 'node:path';
import { realpathSync } from 'node:fs';
import { openWorkspace, physical, type CheckoutLook } from '@variance-authority/sense/checkout';
import { publishIndexHelp, readHelp, reusableHelpPublication, type HelpEncoded, type HelpPublish } from '@variance-authority/sense/names';
import { sourceIndexPath } from '@variance-authority/sense/source-index';
import { stepped, updateSourceIndex, type SourceUpdate, type Progress } from '@variance-authority/sense/published';

import {
  readWorkspaceManifests,
  type Help,
  type HelpOptions,
  type ImportTargets,
  type Offering,
} from '@variance-authority/package/help';
import {
  hexDigestOf,
  indexManifest,
  publishLayer,
  publishStore,
  workspaceGeneration,
  workspaceSnapshotPath,
} from './snapshot.js';
import { coversWhole, scanScope, scopeSourceIndexPath } from './scan-scope.js';
import { publishedPackages } from './walk.js';

// compass: variance-authority.report.agent-surface

/** How a value is published from an index `variance index` wrote a moment before. */
export type FromIndexOptions = HelpOptions & {
  readonly index?: string;
  /** `false` reads the workspace's own index from the working tree, as `variance index --no-git` does. */
  readonly packs?: boolean;
  readonly progress?: Progress;
  /** When the update of that index began reading the checkout: the read this publish rests on is the caller's. */
  readonly readStartedAt: string;
  /** The listing of the checkout that update's scan took: with it, a value nothing moved under is kept before a manifest is read. */
  readonly listing?: Pick<NonNullable<SourceUpdate['listing']>, 'manifestsDigest'>;
};

/** What {@link publishWorkspaceFromIndex} did: the generation it published, or the one it kept. */
export interface IndexPublication {
  readonly generation: string;
  /** The value published last was kept, because the index and the manifests are the ones it was published from. */
  readonly kept: boolean;
  /** What to print of a value published now, as the publish words it; none for one that was kept. */
  readonly line?: string;
}

/**
 * Publish the questions about the workspace at `root` from an index that was
 * just written, and keep the value published last when that index did not
 * move. What it published or kept, `undefined` when there is no index to read.
 *
 * The manifests are the costliest read before the index on a workspace that
 * lists thousands of members, so they are read once here. Whether to keep is
 * read off the store's head and the tree beside it: the store behind the head
 * holds every export of the repository, and is opened only to publish again.
 */
export async function publishWorkspaceFromIndex(root: string, options: FromIndexOptions): Promise<IndexPublication | undefined> {
  const where = resolve(root);
  const own = options.index ?? sourceIndexPath(where);
  const listed = listedDigest(options);
  // The members and their manifests as git listed them, and every other look the last reading took at the disk,
  // stand for the manifests: a value nothing moved under is kept without reading one.
  if (listed !== undefined) {
    const manifest = await indexManifest(own);
    const real = realpathSync(where);
    const kept = manifest?.source === undefined ? undefined : await reusableHelpPublication(real, real, own, own, manifest.digest, manifest.source, listed);
    if (kept !== undefined) return { generation: kept, kept: true };
  }
  const [{ offerings, targets }, observed] = await stepped(options.progress, `reading the package manifests of ${where}`, () => {
    const checkout = openWorkspace(where, { observing: true });
    // bound: one look per path the manifests and the member globs named, never per file of the checkout.
    return [readWorkspaceManifests(where, { ...options, tolerant: options.tolerant ?? true }, checkout), checkout.observed()] as const;
  });
  const scope = scanScope(where, offerings);
  const index = scopeSourceIndexPath(own, scope.dirs);
  // A member list reaching beside the root keeps its own index, which only the list can update.
  if (!coversWhole(scope.dirs)) {
    await updateSourceIndex(scope.root, {
      index,
      dirs: scope.dirs,
      ...(options.packs === undefined ? {} : { packs: options.packs }),
      ...(options.progress === undefined ? {} : { progress: options.progress }),
    });
  }
  const manifest = await indexManifest(index);
  if (manifest === undefined) return undefined;
  const { digest: indexDigest, source: sourceIdentity } = manifest;
  // A member list reaching beside the root reads an index only that list says, so the listing does not stand for it.
  const byListing = listed !== undefined && coversWhole(scope.dirs);
  // A store the standalone binary published is stamped with the offerings it read, and holds over them too.
  const kept = sourceIdentity === undefined ? undefined : await reusableHelpPublication(
    realpathSync(where), realpathSync(scope.root), own, index, indexDigest, sourceIdentity, packagesDigest(scope.root, offerings, targets),
  );
  if (kept !== undefined) return { generation: kept, kept: true };
  const publication: HelpPublication = {
    workspace: where,
    root: scope.root,
    offerings,
    targets,
    index,
    own,
    readStartedAt: options.readStartedAt,
    ...(byListing ? { packages: listed, observed } : {}),
    ...(options.progress === undefined ? {} : { progress: options.progress }),
  };
  // Nothing here reads the value back, so what moved is published as a layer over the rows standing, where they allow one.
  const encoded = await stepped(options.progress, 'publishing the questions', async () =>
    publishIndexHelp(index, workspaceSnapshotPath(own), entriesOf(publication), targets, await joinedWith(publication)));
  if (encoded === null) return undefined;
  const { store, head, base, graphDigest, line } = encoded;
  const tree = drawn(encoded);
  const generation = base === undefined || base === null
    ? workspaceGeneration(await publishStore(own, store, head, tree, graphDigest))
    : await publishLayer(own, base, store, head, tree, graphDigest);
  return generation === undefined ? undefined : { generation, kept: false, ...(typeof line === 'string' ? { line } : {}) };
}

/** What {@link publishHelp} reads and writes. */
export interface HelpPublication {
  /** The workspace the value answers about. */
  readonly workspace: string;
  /** The repository root whose graph carries that workspace: what every recorded path is relative to. */
  readonly root: string;
  readonly offerings: readonly Offering[];
  readonly targets: ImportTargets;
  /** The index the value is read from: the workspace's own, or the scope's beside it. */
  readonly index: string;
  /** The workspace's own index, beside which the value is published. */
  readonly own: string;
  readonly readStartedAt: string;
  /** What the store's head says the value was read over, in place of the digest of `offerings`. */
  readonly packages?: string;
  /** What reading the manifests saw on disk, for a later keep to ask again. */
  readonly observed?: readonly CheckoutLook[];
  /** The tree to publish in place of the one the addon draws off the index, such as one a caller's taints joined. */
  readonly tree?: Uint8Array;
  readonly progress?: Progress;
}

/**
 * The one producer of the published value: the chain at `index` read by the
 * addon — the uses, the names each entry hands out and the declarations they
 * are read from, the export list, the imports by path and the tree — joined
 * by the addon with the manifests read here and the READMEs into the
 * documented surface, encoded, and published beside `own`. No name, use or
 * parse row crosses into JavaScript.
 * The value as published, and the tree it was published with; `undefined`
 * when no index was published at `index`. Throws with the first export whose
 * declaration the chain cannot say.
 */
export async function publishHelp(publication: HelpPublication): Promise<{ readonly help: Help; readonly tree: Uint8Array } | undefined> {
  const { root, targets, index, progress } = publication;
  const reading = await stepped(progress, 'reading what each file imports and exports, from the index', () =>
    readHelp(root, entriesOf(publication), targets, index, publication.tree === undefined));
  if (reading === null) return undefined;
  const { encoded, tree } = await stepped(progress, 'publishing the questions', async () => {
    const encoded = await reading.publish(await joinedWith(publication));
    return { encoded, tree: publication.tree ?? drawn(encoded) };
  });
  return { help: await publishStore(publication.own, encoded.store, encoded.head, tree, encoded.graphDigest), tree };
}

/** Every opening of every offering, and the file it is read from. */
function entriesOf({ root, offerings }: HelpPublication): { readonly key: string; readonly file: string }[] {
  return offerings.flatMap((offering) =>
    offering.entrypoints.map((entry) => ({ key: `${offering.name} ${entry.subpath}`, file: pathOf(root, entry.source) })));
}

/** What the addon joins its reading of the index with, and stamps the store with. */
async function joinedWith(publication: HelpPublication): Promise<HelpPublish> {
  const { workspace, root, offerings, targets, tree } = publication;
  // The manifest the value is read from names it, so the next index over the same manifest writes nothing; a tree handed
  // in, such as one a caller's taints joined, holds what no manifest says.
  const manifest = tree === undefined ? await indexManifest(publication.index) : undefined;
  const where = resolve(root);
  return {
    root: realpathSync(workspace),
    graphRoot: realpathSync(root),
    generatedAt: new Date().toISOString(),
    readStartedAt: publication.readStartedAt,
    ...(manifest?.digest === undefined ? {} : { indexDigest: manifest.digest }),
    ...(manifest?.source === undefined ? {} : { sourceIdentity: manifest.source }),
    packagesDigest: publication.packages ?? packagesDigest(root, offerings, targets),
    ...(publication.observed === undefined ? {} : { observed: publication.observed }),
    readmeRoot: where,
    unreadable: offerings.flatMap((offering) => offering.unreadable ?? []),
    // In the order of `entriesOf`: the addon pairs each opening with the names the reading read for it.
    packages: publishedPackages(where, offerings),
    ...(tree === undefined ? {} : { graphDigest: hexDigestOf(tree) }),
  };
}

/** The tree the reading drew. */
function drawn(encoded: HelpEncoded): Uint8Array {
  if (encoded.tree === undefined || encoded.tree === null) throw new Error('the reading drew no tree, and none was handed to it');
  return encoded.tree;
}

/** An entry's file as the index records it: relative to `root`, through any link on the way. */
function pathOf(root: string, file: string): string {
  if (!isAbsolute(file)) return file;
  try {
    return relative(root, physical(file));
  } catch {
    return relative(root, file);
  }
}

/**
 * What a value read over `listing` is kept by: the digest of every manifest
 * git listed, beside the options the offerings are read under. `undefined`
 * when no listing was carried, or git gave no blob id for a manifest.
 */
function listedDigest(options: FromIndexOptions): string | undefined {
  const listed = options.listing?.manifestsDigest();
  return listed === null || listed === undefined
    ? undefined
    : digestString(JSON.stringify(['listed', listed, options.offered ?? null, options.tolerant ?? true]));
}

/**
 * The offerings a value is documented from, as a digest: names, declarations,
 * entry status, openings, physical entry files, classification targets and
 * unreadable inputs. The store keeps it in its head for later reuse checks.
 */
export function packagesDigest(root: string, offerings: readonly Offering[], targets: ImportTargets): string {
  const shape = offerings.map((offering) => ({
    name: offering.name,
    declared: offering.declared,
    entry: offering.entry,
    openings: offering.entrypoints.map((entry) => ({
      subpath: entry.subpath,
      source: relative(root, entry.source),
    })),
  }));
  const entered = offerings.flatMap((offering) => offering.entrypoints.map((entry) => [`${offering.name} ${entry.subpath}`, pathOf(root, entry.source)]));
  const targetSets = [targets.published, targets.unentered, targets.declared].map((set) => [...set].sort());
  return digestString(JSON.stringify([shape, targetSets, entered, offerings.flatMap((offering) => offering.unreadable ?? [])]));
}
