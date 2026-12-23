/**
 * What is installed, and what a diff did to it.
 *
 * The far-right end of the line a selection walks. A run starts at the test
 * harness, moves right through the tests into the repository's own files, and
 * goes out past them into the dependencies — and it never comes back: nothing
 * in `node_modules` imports anything of ours. So the package layer is read
 * once, joined to the file graph by name, and walked backwards like everything
 * else.
 *
 * ## Why the lockfile is a source and never a changed path
 *
 * A changed `yarn.lock` is not evidence of anything. A workspace version bump
 * rewrites it and installs nothing; a `resolutions` edit rewrites half of it
 * and moves one package; a lint of the file rewrites all of it and moves none.
 * Taken as a changed file it forces a whole run on every `yarn add` — which is
 * the single most expensive widening a real repository hits.
 *
 * Read at two revisions instead, it answers the only question worth asking:
 * **which package names resolved to something different**. That is a diff of
 * data, not of text, and a workspace-only churn produces an empty one.
 *
 * `package.json` goes the same way, for a different reason, and only as far as
 * that reason reaches. Its dependency ranges are a request, not a result — a
 * resolver, a `resolutions` block, a patch protocol, an override each turn the
 * same range into a different install — and the lockfile is where that request
 * was answered. Its `exports`, `main` or `type` are answered nowhere in the
 * lockfile: they decide which file every importer of the package loads. So each
 * changed manifest is read at both revisions too, and the ones whose change
 * reaches past the install's fields are carried as `moved`, for the walk to
 * treat their package as a changed directory. The rest are dropped from the
 * changed list: counted again as unknown changed paths, they would widen the
 * run for exactly the thing that was just measured exactly.
 *
 * ## Names, not instances
 *
 * Everything here collapses to package names. Two copies of `jsdom` at two
 * versions are one node, and a bump of either is a bump of `jsdom`. That is not
 * a simplification of the data: source code asks for a *name*, and which
 * instance a resolver handed a given importer is unanswerable without
 * reproducing that resolver — pnpm's store, Yarn PnP and npm's hoisting each
 * answer it differently, and none of them writes the answer down per importer.
 * Collapsing over-includes, which is the direction a selector is allowed to
 * be wrong in.
 */

// compass: variance-authority.reach

import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { promisify } from 'node:util';
import { DIFF_UNDECORATED, GIT_PLAIN } from '@variance-authority/sense/checkout';
import type { Lockfile } from '@variance-authority/sense/lock';
import { blobs, entriesIn, patchEnds } from './patch-blobs.js';

/** A package name each importing file gets an edge to, and the package it rests on. */
export type Depends = readonly (readonly [string, string])[];

/**
 * The `package → package` edges of the install here, for the graph to join.
 *
 * Empty for every reason that is not an install: no lockfile, no scanner, a
 * format this cannot read. None of those is a silent narrowing, and the pairing
 * is what makes that true — the same unreadable lockfile that costs these edges
 * also refuses the *diff* below, and a run that cannot compare its install does
 * not narrow at all.
 */
export async function installedDepends(from: string): Promise<Depends> {
  const found = await lockfileNear(from);
  if (found === undefined) return [];

  try {
    const lock = await import('@variance-authority/sense/lock');
    return lock.packageRelations(lock.readLockfile(found.file, found.text));
  } catch {
    return [];
  }
}

/** A checkout, and the commit a diff in it is measured from. */
export interface DiffPoint {
  readonly repository: string;
  readonly base: string;
  /** One file's contents at that commit, or `undefined` when it was not there. */
  at(path: string): Promise<string | undefined>;
  /**
   * The files the recorded run had deleted, which `at` answers as absent: the
   * install it ran on had none, whatever the commit holds.
   */
  readonly ranWithout?: ReadonlySet<string>;
}

/** `point` asked for each file once: a commit's text never changes, so every stage of one command shares the first answer. */
export function askedOnce(point: DiffPoint): DiffPoint {
  const texts = new Map<string, Promise<string | undefined>>();
  return {
    ...point,
    at(path) {
      const held = texts.get(path) ?? point.at(path);
      texts.set(path, held);
      return held;
    },
  };
}

/**
 * `point` as the install a recording ran on: each lockfile and manifest the
 * runs record keeps (`kept-install.ts` in sense) answers with its kept text,
 * or as absent where the run had deleted it, and every other file with the
 * commit's. `installed` names paths from the top of the checkout, as `at` does.
 *
 * `{ missing }` names the first kept path whose text `kept` cannot produce:
 * the record was copied here without it. Half an install is no install, so
 * the caller reads the commit's whole.
 */
export function ranOn(
  point: DiffPoint,
  installed: Readonly<Record<string, string | null>>,
  kept: (digest: string) => string | undefined,
): DiffPoint | { readonly missing: string } {
  const texts = new Map<string, string | undefined>();
  for (const [path, digest] of Object.entries(installed)) {
    const text = digest === null ? undefined : kept(digest);
    if (digest !== null && text === undefined) return { missing: path };
    texts.set(path, text);
  }
  if (texts.size === 0) return point;
  const ranWithout = new Set([...texts].filter(([, text]) => text === undefined).map(([path]) => path));
  return {
    ...point,
    at: async (path) => (texts.has(path) ? texts.get(path) : await point.at(path)),
    ...(ranWithout.size === 0 ? {} : { ranWithout }),
  };
}

/**
 * Which packages this diff installed differently, or the reason it cannot say.
 *
 * `undefined` is *there is no install to compare* — no lockfile anywhere above
 * the run — and it is the one absence that widens nothing: a repository with no
 * recorded install has no diff of one, so no seed is missing. Every other
 * failure is a sentence, because *this cannot be read* and *nothing changed*
 * produce the same empty list and mean opposite things. A point that could not
 * be resolved is one of them: a lockfile is here, and nothing says what it was.
 *
 * The point is passed in rather than resolved here, and that is the join that
 * has to hold: the file list is measured from the merge base, and an install
 * read at any other commit would report bumps nobody made every time `main`
 * moved.
 *
 * The comparison short-circuits on bytes. Two identical lockfiles resolved
 * identically, whatever format they are in and whether or not this can read it
 * — which is why a `pnpm-lock.yaml` from a version this refuses costs nothing
 * on any run that did not touch it.
 *
 * `changed` is the diff's own file list, relative to `from`, and the manifests
 * among it are the only ones read: git has already said which moved.
 */
export async function installDiff(
  point: DiffPoint | undefined,
  changed: readonly string[],
  from: string = process.cwd(),
): Promise<InstallDiff | undefined> {
  return (await installDiffs([{ point, changed }], from))[0];
}

/**
 * {@link installDiff} from several points to one working tree, in the order
 * asked. The lockfile on disk is found, read and parsed once for all of them,
 * however many commits a selection compares it from.
 */
export async function installDiffs(
  asked: readonly { readonly point: DiffPoint | undefined; readonly changed: readonly string[] }[],
  from: string = process.cwd(),
): Promise<readonly (InstallDiff | undefined)[]> {
  const found = await lockfileNear(from);
  if (found === undefined) return asked.map(() => undefined);
  let parsed: Promise<Lockfile> | undefined;
  const lock = () => import('@variance-authority/sense/lock');
  const after = () => (parsed ??= lock().then((read) => read.readLockfile(found.file, found.text)));
  return await Promise.all(asked.map(({ point, changed }) => installDiffAt(found, after, point, changed, from)));
}

async function installDiffAt(
  found: { readonly file: string; readonly text: string },
  after: () => Promise<Lockfile>,
  point: DiffPoint | undefined,
  changed: readonly string[],
  from: string,
): Promise<InstallDiff | undefined> {
  if (point === undefined) {
    return {
      whole:
        `${relative(from, found.file) || pathTail(found.file)} is compared from a commit git could not resolve here, ` +
        'so there is no install to compare it against and any package in it may have moved',
    };
  }

  const path = relative(point.repository, found.file);
  // A lockfile above the checkout is somebody else's install — a vendored
  // subject inside a larger tree — and `git show` cannot name it. Nothing is
  // compared and nothing is claimed.
  if (path.startsWith('..')) return undefined;

  const manifests = [pathTail(found.file), MANIFEST];
  // Asked in one turn, so a point that reads its files together reads them at once.
  const [moved, before] = await Promise.all([movedSince(point, changed, from), point.at(path)]);
  if (before === found.text) return { lockfile: path, packages: [], manifests, moved };

  if (before === undefined) {
    const where = point.ranWithout?.has(path)
      ? `the suite ran at ${point.base.slice(0, 12)} with no ${path}`
      : `${path} is not in the tree at ${point.base.slice(0, 12)}, where this install is compared from`;
    return { whole: `${where}, so there is no install to compare it against and any package in it may have moved` };
  }

  return await compared(path, before, after, manifests, moved);
}

/** The changed manifests that moved between `point` and the working tree. */
async function movedSince(point: DiffPoint, changed: readonly string[], from: string): Promise<readonly string[]> {
  return await movedManifests(changed, (file) => {
    const at = resolve(from, file);
    const named = relative(point.repository, at);
    return Promise.all([named.startsWith('..') ? undefined : point.at(named), readFile(at, 'utf8').catch(() => undefined)]);
  });
}

/**
 * Which packages a patch installed differently, read off the patch itself.
 *
 * A patch handed in is not a diff this run measured, so neither end of it is
 * the working tree: a replayed commit's lockfile is somewhere in history. The
 * patch already names both ends — `index <before>..<after>` is git's name for
 * each blob — so git is asked for them by that name rather than anything being
 * reconstructed from the hunks. An after-blob git does not hold is an edit
 * nobody committed, and it is the working tree's file when that file hashes to
 * the same name.
 *
 * `undefined` when the patch leaves every lockfile alone and moves no manifest.
 * A lockfile the patch changes and git cannot produce at both ends is a
 * sentence, for the reason {@link installDiff} gives one.
 */
export async function installDiffOfPatch(patch: string, root: string = process.cwd()): Promise<InstallDiff | undefined> {
  const names = await import('@variance-authority/sense/lock')
    .then((lock) => lock.LOCKFILES as readonly string[])
    .catch(() => undefined);
  if (names === undefined) return undefined;

  // Every manifest the patch names, read by the same blob names. One with no
  // `index` line has no ends to read, and is a move.
  const entries = new Map(entriesIn(patch, (path) => pathTail(path) === MANIFEST).map((entry) => [entry.path, entry]));
  const found = entriesIn(patch, (path) => names.includes(pathTail(path)))[0];
  // Every end the patch names, the lockfile's included, is read in one go.
  const read = await patchEnds([...entries.values(), ...(found === undefined ? [] : [found])], root);
  const moved = await movedManifests([...entries.keys()], async (file) => {
    const entry = entries.get(file)!;
    if (!entry.indexed) return [undefined, undefined];
    return [read.before(entry), read.after(entry)];
  });
  // An `exports` or a `type` is not the install's business, so it moves with every lockfile alone.
  if (found === undefined) return moved.length === 0 ? undefined : { packages: [], manifests: [MANIFEST], moved };
  const manifests = [pathTail(found.path), MANIFEST];
  if (found.before === undefined || found.after === undefined) {
    return {
      whole:
        `${found.path} changed in this patch and the patch carries no \`index\` line naming its ` +
        'blobs, so there is no install to compare. Hand in the output of `git diff` itself',
    };
  }
  const { before: from, after: to } = found;
  const [before, after] = [read.before(found), read.after(found)];
  if (before === undefined || after === undefined) {
    const missing = before === undefined ? from : to;
    return {
      whole:
        `${found.path} changed in this patch and blob ${missing} is not in this repository, so ` +
        'there is no install to compare it against and any package in it may have moved',
    };
  }
  const lockfile = async () => (await import('@variance-authority/sense/lock')).readLockfile(found.path, after);
  return await compared(found.path, before, lockfile, manifests, moved);
}

/**
 * The changed manifests whose change reaches past what the install reads.
 *
 * Both ends come from the caller, which is the one that knows where each
 * revision lives — a commit and the working tree, or two blobs a patch names —
 * and `manifestMoved` in the lockfile reader owns which fields the install
 * speaks for, so this and every other reader of an install cannot disagree
 * about it. No reader is no reading: every changed manifest moved.
 */
async function movedManifests(
  changed: readonly string[],
  ends: (file: string) => Promise<readonly [string | undefined, string | undefined]>,
): Promise<readonly string[]> {
  const candidates = changed.filter((file) => pathTail(file) === MANIFEST);
  if (candidates.length === 0) return [];
  // Every end is asked for before anything is awaited, so a caller that reads
  // the asks of one turn together reads them in one go.
  const read = candidates.map(ends);
  const moves = await import('@variance-authority/sense/lock')
    .then((lock) => lock.manifestMoved)
    .catch(() => () => true);
  const texts = await Promise.all(read);
  return candidates.filter((_, at) => moves(...texts[at]!));
}

/** The packages that moved from `before` to `after`, which is parsed once however many commits read it. */
async function compared(
  path: string,
  before: string,
  after: () => Promise<Lockfile>,
  manifests: readonly string[],
  moved: readonly string[],
): Promise<InstallDiff> {
  try {
    const lock = await import('@variance-authority/sense/lock');
    return {
      lockfile: path,
      manifests,
      packages: lock.changedPackages(lock.readLockfile(path, before), await after()),
      moved,
    };
  } catch (error) {
    return {
      whole:
        `${path} changed and this could not read it: ${messageOf(error)}. A dependency bump is ` +
        'invisible without it, so the run observes everything rather than reporting success ' +
        'over a package it never compared',
    };
  }
}

/** Which packages the commits from `from` to `to` installed differently, read off their own diff, never the working tree's install. */
export async function installDiffBetween(from: string, to: string, files: readonly string[], root: string): Promise<InstallDiff | undefined> {
  const { LOCKFILES } = await import('@variance-authority/sense/lock');
  const install = files.filter((file) => pathTail(file) === MANIFEST || (LOCKFILES as readonly string[]).includes(pathTail(file)));
  if (install.length === 0) return undefined;
  try {
    const { stdout } = await promisify(execFile)('git', [...GIT_PLAIN, 'diff', ...DIFF_UNDECORATED, from, to, '--', ...install], { cwd: root, maxBuffer: 256 * 1024 * 1024 });
    return await installDiffOfPatch(stdout, root);
  } catch (error) {
    return { whole: `git could not diff ${install.join(', ')} between ${from.slice(0, 12)} and ${to.slice(0, 12)}: ${error instanceof Error ? error.message : String(error)}` };
  }
}

/**
 * The text each file had before `patch`, read from the blob its `index` line
 * names. A file the patch names no old blob for — new, or written without
 * `index` lines — or whose blob is not in this repository has no entry.
 */
export async function patchPreimages(patch: string, root: string = process.cwd()): Promise<ReadonlyMap<string, string>> {
  const entries = entriesIn(patch, () => true).filter((entry) => entry.before !== undefined);
  const texts = await blobs(
    entries.map((entry) => entry.before!),
    root,
  );
  const pairs = entries.map((entry) => [entry.path, texts.get(entry.before!)] as const);
  return new Map(pairs.filter((pair): pair is readonly [string, string] => pair[1] !== undefined));
}

/**
 * The nearest lockfile at or above a directory, with its contents.
 *
 * Upwards because the install is the repository's, not the package's: a run
 * started inside `packages/ui` of a monorepo is installed by the lockfile at
 * the top, and looking only beside the run would find nothing and quietly
 * conclude that no package can ever change.
 *
 * The names come from the reader that will parse them, so a format added there
 * is found here without a second list to keep in step. No reader is no
 * lockfile: a checkout with no scanner installed has no file graph either, and
 * a manifest in its diff is an ordinary unreadable changed path again.
 */
async function lockfileNear(
  from: string,
): Promise<{ readonly file: string; readonly text: string } | undefined> {
  const names = await import('@variance-authority/sense/lock')
    .then((lock) => lock.LOCKFILES)
    .catch(() => undefined);
  if (names === undefined) return undefined;

  let at = from;

  for (;;) {
    for (const name of names) {
      const file = join(at, name);
      const text = await readFile(file, 'utf8').catch(() => undefined);
      if (text !== undefined) return { file, text };
    }

    const up = dirname(at);
    if (up === at) return undefined;
    at = up;
  }
}

const MANIFEST = 'package.json';

function pathTail(file: string): string {
  return file.slice(file.lastIndexOf('/') + 1);
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * What a diff did to the install — the far-right end of the same line.
 *
 * A read of the lockfile at both revisions, collapsed to package names, or the
 * sentence saying the comparison could not be made. Never a list of changed
 * lockfile paths: which bytes of a lockfile changed says nothing (a workspace
 * version bump rewrites it and installs nothing), and which package names
 * resolved differently says everything.
 *
 * `manifests` are the *file names* that comparison speaks for — the lockfile's
 * own, and `package.json`, whose dependency fields are a request the lockfile
 * answered. A walk drops them from its seeds; anything else in the diff is
 * still a changed file.
 *
 * `moved` are the changed `package.json` *paths* whose change reaches past
 * those fields — `exports`, `main`, `type`, `name` — read at both revisions by
 * the same comparison. Each one's directory is a changed directory: every
 * importer of the package may now load a different file.
 *
 * `lockfile` is the lockfile compared, as the repository names it, for the
 * sentence that says what a bump reached. Absent when none was: the change
 * left every lockfile alone.
 */
export type InstallDiff =
  | {
      readonly lockfile?: string;
      readonly packages: readonly string[];
      readonly manifests: readonly string[];
      readonly moved: readonly string[];
    }
  | { readonly whole: string };

/** The install as *nothing happened*, for a caller that has no reading to offer. */
export const NO_INSTALL_DIFF: InstallDiff = { packages: [], manifests: [], moved: [] };

/**
 * Paths the install comparison has already spoken for, or handed on as `moved`.
 *
 * Matched on the last segment, so a monorepo's every `package.json` goes the
 * same way the root one does: a resolver, a `resolutions` block, a version
 * range — the install answered all three, at both revisions, by name. A moved
 * manifest is dropped here too; `beyondReach` says what stands in for it.
 */
export function withoutManifests(
  changed: readonly string[],
  manifests: readonly string[],
): readonly string[] {
  return changed.filter(
    (file) => !manifests.some((name) => file === name || file.endsWith(`/${name}`)),
  );
}
