import { readFileSync, statSync } from 'node:fs';
import { native, nativeRefusal } from './addon.js';
import type { Digest } from '@variance-authority/core/format';

/**
 * The digest of the text on disk at each of `paths` that has one to read, keyed
 * by the path as given, each file read once and all of them in parallel. A path
 * left out is not known: it is gone, a folder, or the disk refuses it.
 */
export function digestsOnDisk(paths: Iterable<string>): ReadonlyMap<string, Digest> {
  const unique = [...new Set(paths)];
  const read = native()?.readDigests;
  if (read === undefined) {
    throw new Error(`the texts on disk are digested by the native addon, ${nativeRefusal() ?? 'which has no `readDigests`; build it again'}`);
  }
  const digests = read(unique);
  return new Map(unique.flatMap((path, at) => (digests[at] == null ? [] : [[path, digests[at] as Digest] as const])));
}

/**
 * {@link digestsOnDisk} for files that must all be there: what a run's record
 * names every test file and precondition by. Throws naming the others, each with
 * what the disk said: {@link movedSince} cannot tell, as a folder or a file it
 * may not open still has a write time.
 */
export function textDigests(paths: Iterable<string>): ReadonlyMap<string, Digest> {
  const unique = [...new Set(paths)];
  const digests = digestsOnDisk(unique);
  const unread = unique.filter((path) => !digests.has(path));
  if (unread.length > 0) throw new Error(unread.map((path) => `${path} could not be read: ${refusalOf(path)}`).join('; '));
  return digests;
}

/** What the disk says to reading `path`, which {@link digestsOnDisk} left out. */
function refusalOf(path: string): string {
  try {
    readFileSync(path);
    return 'it was refused, and can be read now';
  } catch (error) {
    return (error as Error).message;
  }
}

/**
 * The test files written after a run began, at `startedAt` from `Date.now()`,
 * and the declared files written since the process started: a runner may load
 * one, such as its configuration, before any run announces itself.
 *
 * A test reads these files while it runs, and {@link textDigests} reads them
 * when the run ends, so one written in between may be digested at a text no
 * test ran. Ask after the digests are read, to count a write during the read.
 * A file that is gone or cannot be asked about counts as written.
 */
// FIXME: a write time is as fine as the file system keeps it. On one that
// keeps whole seconds (HFS+, FAT, some network mounts), or whose clock runs
// behind the process's, a write early in the run is stamped at or before
// `startedAt` and reads as ran over. So does a copy that keeps the source's
// write time (`cp -p`, `rsync -t`, an unpacked archive). Digesting each text as
// its test starts and comparing it here would not depend on the clock.
export function movedSince(
  tests: Iterable<string>,
  startedAt: number,
  declared: Iterable<string> = [],
): ReadonlySet<string> {
  const moved = new Set<string>();
  const since = (paths: Iterable<string>, start: number): void => {
    for (const path of new Set(paths)) {
      const written = writtenAt(path);
      if (written === undefined || Math.floor(written) > start) moved.add(path);
    }
  };
  since(tests, startedAt);
  since(declared, Math.floor(performance.timeOrigin));
  return moved;
}

/** When `path` was last written; `undefined` for one that is gone, or that the disk will not answer for, such as a link to itself. */
function writtenAt(path: string): number | undefined {
  try {
    return statSync(path).mtimeMs;
  } catch {
    return undefined;
  }
}

/** What a run's record rests on: each text's digest, and which test files rest on a text that moved. */
export interface RunTexts {
  readonly digests: ReadonlyMap<string, Digest>;
  /** Whether a test file, or a precondition it declared, was written while it ran: see {@link movedSince}. */
  moved(test: string, governing: readonly string[]): boolean;
}

/**
 * The texts a run's test files and their preconditions rest on, each read once:
 * a precondition every test file shares is one read, not one per test file. A
 * test file whose text, or a declared precondition's, moved while it ran is
 * digested at a text it may not have run, and its fold records it incomplete.
 */
export function runTexts(files: readonly { test: string; governing: readonly string[] }[], startedAt: number): RunTexts {
  const digests = textDigests(files.flatMap(({ test, governing }) => [test, ...governing]));
  const moved = movedSince(files.map(({ test }) => test), startedAt, files.flatMap(({ governing }) => governing));
  return { digests, moved: (test, governing) => moved.has(test) || governing.some((path) => moved.has(path)) };
}
