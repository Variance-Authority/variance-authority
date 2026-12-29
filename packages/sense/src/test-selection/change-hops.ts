/**
 * How many imports a test file is from what changed since the record its run is
 * ordered by was taken: a diff of names, and one walk of the source index held.
 *
 * It decides only which file starts first, so nothing is brought up to date for
 * it. An index that is behind misplaces a file. Distances that cannot be read
 * are the reason why, which the run says, and its files start by time alone.
 * An import of a type is not followed: a run loads nothing through it.
 *
 * One job can work the distances out and hand them on with the record, so a
 * shard that runs every file orders them with no index of its own.
 */

// compass: variance-authority.reach

import { readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { codeUnitOrder } from '@variance-authority/core/segment';
import { changedAndNew, changedFiles, gitReading } from '../git-plain.js';
import type { TestDistance } from './distance.js';
import { installed } from './selection-environment.js';
import type { SuiteTimes } from './suite-selection.js';

/** Imports between a repository-relative file and the nearest change, 0 for a changed file; `undefined` when none connect them. */
export type ChangeHops = ((file: string) => number | undefined) | { readonly unread: string };

/**
 * Where {@link handHops} leaves the distances: beside the record whose times
 * they order by, so whatever moves that record moves them.
 */
const HANDED_HOPS = 'hops.json';

/** The distances one job worked out, and what they are true of. */
interface HandedHops {
  /** The commit checked out where they were worked out. */
  readonly head: string;
  /** Where the change starts. */
  readonly start: string;
  /** The changed files they are counted from, in code-unit order. */
  readonly changed: readonly string[];
  /** Each test file of the record an import connects to the change. */
  readonly hops: Readonly<Record<string, number>>;
}

/** The change a run's distances are counted from. */
type Change = Omit<HandedHops, 'hops'>;

/**
 * The hops from what the working tree at the repository root `root` changed,
 * new files included, or why they cannot be read. The change starts at the
 * commit of `times`, or where the branch left its mainline when a run on the
 * branch moved them past it, which the cli that `from` resolves works out.
 * Where nothing has changed since, as on a mainline build whose own commit a
 * merge queue recorded, the change is what that commit brought.
 *
 * Distances another job handed on beside the record stand when they were worked
 * out for this same change, and no index is read. Otherwise the index answers.
 * They cover the test files the record holds; one it lacks starts unconnected.
 * A `reading` the run's plan handed answers alone, with no git and no index.
 */
export async function changeHops(root: string, times: SuiteTimes, from: string = root, reading?: string): Promise<ChangeHops> {
  return unreadWhere(async () => {
    if (reading !== undefined) return readingHops(reading);
    const change = await changeOf(root, times, from);
    if ('unread' in change) return change;
    const handed = 'recording' in times && times.recording !== undefined ? await handedHops(times.recording) : undefined;
    if (handed !== undefined && !('unread' in handed) && sameChange(handed, change)) return hopsIn(change, (file) => handed.hops[file]);
    const walked = await walkedHops(root, change);
    if (typeof walked === 'function' || handed === undefined) return walked;
    const refused = 'unread' in handed ? handed.unread : `were worked out for another change, ${differs(handed, change)}`;
    return { unread: `the distances handed on ${refused}, and ${walked.unread}` };
  });
}

/**
 * Work out the distances of `times`' own test files once and leave them beside
 * its record, for every job that record is moved to. Answers why not when they
 * cannot be worked out, and then leaves none.
 */
export async function handHops(root: string, times: SuiteTimes): Promise<string | undefined> {
  if ('unread' in times) return 'no times were read';
  const handed = join(dirname(times.recording), HANDED_HOPS);
  await rm(handed, { force: true });
  const done = await unreadWhere(async () => {
    const change = await changeOf(root, times, root);
    if ('unread' in change) return change;
    const walked = await walkedHops(root, change);
    if (typeof walked !== 'function') return walked;
    const hops: [string, number][] = [];
    for (const file of [...times.times.keys(), ...(times.untimed ?? [])]) {
      const away = walked(file);
      if (away !== undefined) hops.push([file, away]);
    }
    await writeFile(handed, `${JSON.stringify({ ...change, hops: Object.fromEntries(hops) } satisfies HandedHops)}\n`);
    return undefined;
  });
  return done?.unread;
}

async function unreadWhere<T>(read: () => Promise<T>): Promise<T | { readonly unread: string }> {
  try {
    return await read();
  } catch (error) {
    return { unread: (error instanceof Error ? error.message : String(error)).trim().split('\n').at(-1)! };
  }
}

/**
 * The distances the reading at `file` measured, each test file's hops from the
 * change: every shard of the run orders by the same ones (#2828).
 */
async function readingHops(file: string): Promise<ChangeHops> {
  type Measured = { distances?: readonly TestDistance[] };
  const held = JSON.parse(await readFile(file, 'utf8')) as {
    version?: unknown;
    once?: { answer?: string };
    input?: { ground?: Measured };
    queue?: { reading?: Measured };
  } | null;
  // Admission validates the handoff in the CLI. This projection supplies start order only.
  const distances = held?.version === 3 && held.once === undefined ? held.queue?.reading?.distances
    : held?.version === 4 && held.queue === undefined && held.once?.answer !== undefined ? (JSON.parse(held.once.answer) as Measured).distances
      : held?.version === 1 && held.queue === undefined ? held.input?.ground?.distances : undefined;
  if (distances === undefined) return { unread: `the reading ${file} was made without \`--at-distance\`, so it measured no distances` };
  const hops = new Map(distances.flatMap((one) => (one.hops === undefined ? [] : [[one.test, one.hops] as const])));
  return (test) => hops.get(test);
}

async function changeOf(root: string, times: SuiteTimes, from: string): Promise<Change | { readonly unread: string }> {
  if ('unread' in times) return { unread: 'no times were read' };
  const { commit } = times;
  if (commit === undefined) return { unread: 'the record names no commit' };
  const start = (await (await installed(from))?.changeStart?.({ root, commit })) ?? commit;
  const [since, head] = await Promise.all([changedAndNew(root, start), gitReading(root, ['rev-parse', 'HEAD'])]);
  const brought = since.length === 0 ? await broughtBy(root, start) : since;
  if (brought === undefined) return { unread: `nothing differs from ${start.slice(0, 12)}, and this clone holds no parent of it` };
  if (brought.length === 0) return { unread: `nothing differs from ${start.slice(0, 12)}` };
  return { head: head.trim(), start, changed: [...new Set(brought)].sort(codeUnitOrder) };
}

async function walkedHops(root: string, change: Change): Promise<ChangeHops> {
  // Loaded by the run that orders, not by every configuration that names the seam.
  const { sourceTreeOf } = await import('../source-tree.js');
  const tree = await sourceTreeOf(root);
  if (tree === null) return { unread: 'no source index is published; run `variance index`' };
  const walk = tree.loaders([...change.changed]);
  return hopsIn(change, (file) => {
    const links = walk.chain(file).length;
    return links === 0 ? undefined : links - 1;
  });
}

/** `away`, with a changed file at 0: a new one may not be in the index yet. */
function hopsIn(change: Change, away: (file: string) => number | undefined): (file: string) => number | undefined {
  const changed = new Set(change.changed);
  return (file) => (changed.has(file) ? 0 : away(file));
}

/** What was handed on beside the record at `recording`; `undefined` where nothing was. */
async function handedHops(recording: string): Promise<HandedHops | { readonly unread: string } | undefined> {
  try {
    const held = JSON.parse(await readFile(join(dirname(recording), HANDED_HOPS), 'utf8')) as Partial<HandedHops> | null;
    if (typeof held?.head === 'string' && Array.isArray(held.changed) && held.hops) return held as HandedHops;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
  }
  return { unread: 'do not read' };
}

function sameChange(handed: HandedHops, { head, start, changed }: Change): boolean {
  return handed.head === head && handed.start === start
    && handed.changed.length === changed.length && handed.changed.every((file, at) => file === changed[at]);
}

/** What a reader looks at first to learn why the two changes are not one. */
function differs(handed: HandedHops, change: Change): string {
  if (handed.head !== change.head) return `at ${handed.head.slice(0, 12)}`;
  if (handed.start !== change.start) return `counted from ${handed.start.slice(0, 12)}`;
  const here = new Set(change.changed);
  const there = new Set(handed.changed);
  const only = handed.changed.find((file) => !here.has(file));
  return only !== undefined
    ? `where ${only} is changed too`
    : `where ${change.changed.find((file) => !there.has(file))} is not changed`;
}

/** What `commit`, which the working tree holds unchanged, brought over its first parent; `undefined` where this clone holds no parent of it. */
async function broughtBy(root: string, commit: string): Promise<readonly string[] | undefined> {
  const parent = await gitReading(root, ['rev-parse', '--verify', '--quiet', `${commit}^1`]).catch((error: { readonly code?: unknown }) => {
    // Under `--quiet`, 1 is git's answer that there is none. Anything else is git failing.
    if (error.code === 1) return undefined;
    throw error;
  });
  return parent === undefined ? undefined : changedFiles(root, parent.trim());
}
