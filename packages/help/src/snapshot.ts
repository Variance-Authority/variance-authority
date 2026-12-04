import { createHash, randomUUID } from 'node:crypto';
import { readFile as readFileAt, readFileSync, realpathSync } from 'node:fs';
import { promisify } from 'node:util';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve } from 'node:path';
import { publishedTreeOf, treeOf, type FileRecord, type Tree } from '@variance-authority/mcp/tools';
import type { Help } from '@variance-authority/package/help';
import {
  layerHelpStore, mergedQuestionsRows, openQuestionsStore, publishHelpStore, readSourceRecords, restampHelpStore, sourceIndexPath,
  sourcePublicationIdentity,
} from '@variance-authority/sense';
import { scopeSourceIndexPath } from './scan-scope.js';
import { openHelpStore, type SearchIndex } from './search-index.js';
import { storeHeadOf, type StoreHead } from './store-layout.js';

export interface SnapshotOptions {
  /** The source index this reading was published beside. */
  readonly index?: string;
  /** Handed the recorded graph without consulting the checkout. */
  readonly records?: (records: readonly FileRecord[], graphRoot: string) => void;
  /** Handed the published graph without decoding the source index. */
  readonly tree?: (tree: Tree) => void;
}

const generated = new WeakMap<Help, string>();
const snapshots = new WeakMap<Help, StoreHead>();
const searches = new WeakMap<Help, SearchIndex>();
const stores = new WeakMap<Help, Uint8Array>();
/** The digest the published rows of a value are named by, which a restamp names to say which rows it stamps. */
const publishedRows = new WeakMap<Help, string>();

/**
 * The source index a published value was read off, and the directory of the
 * workspace under that index's root. A workspace whose members reach beside
 * its directory is read from the repository's root into an index of its own
 * beside `index`, as `scopeSourceIndexPath` names it, and its files are
 * spelled from there; any other is read into `index` from its own directory.
 */
export function publishedSourceIndex(help: Help, index: string): { readonly index: string; readonly within: string } {
  const held = snapshots.get(help);
  const within = held === undefined ? '' : relative(held.graphRoot, held.root).replaceAll('\\', '/');
  return { index: within === '' ? index : scopeSourceIndexPath(index, [within]), within };
}

/** When the workspace value was published, absent on an unrecorded reading. */
export function workspaceGeneration(help: Help): string | undefined {
  return generated.get(help);
}

/** When the read behind the workspace value began, in milliseconds, absent on an unrecorded reading. */
export function workspaceReadStarted(help: Help): number | undefined {
  const held = snapshots.get(help);
  return held === undefined ? undefined : Date.parse(held.readStartedAt);
}

/**
 * The answerable workspace value published beside one source-index generation:
 * a manifest naming the rows — the packages, the imports by path, the export
 * list and the search over them, opened in place — a layer over them when a
 * small edit was published as one, read merged with them, and the head, the
 * generation they belong to.
 */
export function workspaceSnapshotPath(index: string): string {
  return `${index}.help.bin`;
}

/** Read the last published value without inspecting the checkout or asking Git. */
export async function readWorkspaceSnapshot(
  root: string,
  options: SnapshotOptions = {},
): Promise<Help> {
  const where = realpathSync(resolve(root));
  const index = options.index ?? sourceIndexPath(where);
  const at = workspaceSnapshotPath(index);
  let bytes: Uint8Array;
  let rows: string;
  let opened: ReturnType<typeof openHelpStore>;
  try {
    const files = openQuestionsStore(at);
    try {
      const base = await readOpen(files.rows.fd);
      [bytes, rows] = [files.layer === undefined ? base : mergedQuestionsRows(base, await readOpen(files.layer.fd)), files.digest];
      opened = openHelpStore(bytes, readFileSync(files.head.fd));
    } finally {
      files.close();
    }
  } catch (error) {
    throw new Error(
      `no readable workspace snapshot at ${at}: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }
  const held = opened.generation;
  if (held === undefined) throw new Error(`the workspace snapshot at ${at} carries no generation`);
  if (held.root !== where) {
    throw new Error(`the workspace snapshot at ${at} belongs to ${held.root}, not ${where}`);
  }
  if (options.tree !== undefined) {
    const tree = await readFile(workspaceTreePath(index, held.graphDigest));
    if (hexDigestOf(tree) !== held.graphDigest) {
      throw new Error(`the workspace source tree beside ${at} does not belong to that generation`);
    }
    options.tree(publishedTree(tree, held.graphRoot, held.root));
  }
  if (options.records !== undefined) {
    options.records(await readSourceRecords(index), held.graphRoot);
  }
  const { help } = opened;
  generated.set(help, held.generatedAt);
  snapshots.set(help, held);
  searches.set(help, opened.search);
  stores.set(help, bytes);
  publishedRows.set(help, rows);
  return help;
}

/**
 * The head of the store published at `index` for the checkout at `root`, read
 * off the head alone: the rows are every export of the repository, and a
 * caller asking whether a value is current has no use for them. Absent when
 * there is none, it is not this format, it belongs to another checkout, or
 * either segment is not the length the manifest names — a store cut short no
 * reader opens.
 */
export function publishedHead(root: string, index: string): StoreHead | undefined {
  try {
    const files = openQuestionsStore(workspaceSnapshotPath(index));
    let held: StoreHead | undefined;
    try { held = storeHeadOf(readFileSync(files.head.fd)); } finally { files.close(); }
    return held !== undefined && held.root === realpathSync(resolve(root)) ? held : undefined;
  } catch {
    return undefined;
  }
}

/** The whole of the open file `fd`, read off the event loop. */
const readOpen = promisify((fd: number, done: (error: NodeJS.ErrnoException | null, bytes: Buffer) => void) => readFileAt(fd, done));

/** When the value at `index` was published, as {@link publishedHead} reads it for the checkout at `root`. */
export async function publishedGeneration(root: string, index: string): Promise<string | undefined> {
  return publishedHead(root, index)?.generatedAt;
}

/**
 * Whether a server holding `held` reads the workspace again before it answers:
 * when it holds none, when a generation newer than `held` was published since —
 * `variance index`, or another reader — as {@link publishedGeneration} reads it
 * off the value's head, or, unless `justAnswer`, when `held` is older than
 * `refreshAfterMs`. A call where nothing was published costs that head's read.
 */
export async function readAgain(held: Help | undefined, root: string, options: { readonly index?: string; readonly justAnswer?: boolean; readonly refreshAfterMs: number }): Promise<boolean> {
  const at = held === undefined ? undefined : workspaceGeneration(held);
  if (at === undefined) return true;
  if (options.justAnswer !== true && Date.now() - Date.parse(at) > options.refreshAfterMs) return true;
  const published = await publishedGeneration(root, options.index ?? sourceIndexPath(realpathSync(resolve(root))));
  return published !== undefined && Date.parse(published) > Date.parse(at);
}

/**
 * The published source manifest, read once: its full-byte digest, the freshness provenance that moves with
 * bookkeeping generations too, and the identity of the source facts it names, which a metadata-only rewrite
 * keeps. Absent when nothing is published.
 */
export async function indexManifest(index: string): Promise<{ readonly digest: string; readonly source: string | undefined } | undefined> {
  const bytes = await readFile(index).catch(() => undefined);
  return bytes === undefined ? undefined : { digest: hexDigestOf(bytes), source: sourcePublicationIdentity(bytes) };
}

/**
 * Publish a new generation time when its authoritative changed set is empty.
 * Nothing was read for it, so the value keeps the time its read began.
 */
export async function republishWorkspaceSnapshot(help: Help, index: string): Promise<void> {
  const held = snapshots.get(help);
  const rows = publishedRows.get(help);
  const search = searches.get(help);
  if (held === undefined || rows === undefined || search === undefined) return;
  const generatedAt = new Date().toISOString();
  try {
    // The rows stay the file they were: only the head is written.
    if (restampHelpStore(workspaceSnapshotPath(index), rows, generatedAt) === undefined) return;
    const next = { ...held, generatedAt };
    generated.set(help, generatedAt);
    snapshots.set(help, next);
    searches.set(help, { ...search, generation: next });
  } catch {
    // The previously committed generation remains answerable and keeps its time.
  }
}

/** The tree published from `graph`, drawn over `graphRoot` and answered for `root`: the encoded bytes, or the records they encode. */
export function publishedTree(graph: readonly FileRecord[] | Uint8Array, graphRoot: string, root: string): Tree {
  return graph instanceof Uint8Array ? publishedTreeOf(graph, graphRoot, root) : treeOf(graph, graphRoot, root);
}

/**
 * The value the store's rows `store` and head `head` hold, published at
 * `index` with the tree `tree` beside it under `graphDigest`: opened first, so
 * it answers whether or not it could be written, then the tree, which a store
 * on disk names, then the store. A tree of that digest and length already
 * there is kept, since its name is its content.
 */
export async function publishStore(index: string, store: Uint8Array, head: Uint8Array, tree: Uint8Array, graphDigest: string): Promise<Help> {
  const opened = openHelpStore(store, head);
  const { help, generation: held } = opened;
  if (held !== undefined) {
    snapshots.set(help, held);
    generated.set(help, held.generatedAt);
  }
  stores.set(help, store);
  searches.set(help, opened.search);
  try {
    const at = workspaceSnapshotPath(index);
    await mkdir(dirname(at), { recursive: true });
    const graph = workspaceTreePath(index, graphDigest);
    if ((await stat(graph).catch(() => undefined))?.size !== tree.length) await writeReplacing(graph, tree);
    publishedRows.set(help, publishHelpStore(at, store, head));
  } catch {
    // This value is complete. An unwritable cache costs reuse, not this answer.
  }
  return help;
}

/**
 * Publish the layer `layer` and the head `head` at `index` over the rows
 * whose digest is `base`, with the tree `tree` beside them under
 * `graphDigest`, as {@link publishStore} publishes rows. The generation the
 * head states, or absent when other rows were published there since, so the
 * layer lies over none, or when the cache could not be written, which costs
 * reuse, as it does {@link publishStore}.
 */
export async function publishLayer(
  index: string, base: string, layer: Uint8Array, head: Uint8Array, tree: Uint8Array, graphDigest: string,
): Promise<string | undefined> {
  try {
    const graph = workspaceTreePath(index, graphDigest);
    if ((await stat(graph).catch(() => undefined))?.size !== tree.length) await writeReplacing(graph, tree);
    return layerHelpStore(workspaceSnapshotPath(index), base, layer, head) ? storeHeadOf(head)?.generatedAt : undefined;
  } catch {
    return undefined;
  }
}

/** The help store's rows `help` was read from, for a question the addon answers over the store itself; absent for a value read from no store. */
export function storeBytesOf(help: Help): Uint8Array | undefined {
  return stores.get(help);
}

/**
 * The search over one Help value, and the rows of it a question names: the
 * one the store it was read from or published to holds, or one encoded in
 * memory, once per value.
 */
export function searchIndexOf(help: Help): SearchIndex {
  const index = searches.get(help);
  if (index === undefined) throw new Error('this help value was not read from a store, so it has no search');
  return index;
}

/** The value one store's rows hold, with the rows and their search held beside it. */
export function heldStore(store: Uint8Array): Help {
  const opened = openHelpStore(store);
  stores.set(opened.help, store);
  searches.set(opened.help, opened.search);
  return opened.help;
}

async function writeReplacing(at: string, bytes: Uint8Array): Promise<void> {
  // Its own name, so two replacements of one path never write the same file.
  const temporary = `${at}.${randomUUID()}.tmp`;
  await writeFile(temporary, bytes);
  await rename(temporary, at);
}

/** Where the graph of one generation is written: beside `index`, under its digest. */
function workspaceTreePath(index: string, graphDigest: string): string {
  return `${index}.help-tree.${graphDigest}.bin`;
}

/**
 * The digest a generation names its tree and its index by: SHA-256 in hex, as
 * the addon names a tree it draws, which no prefixed digest of
 * `@variance-authority/core/format` spells.
 */
export function hexDigestOf(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}
