/**
 * The cases of a Jest run declared `concurrent`, which the setup writes and the
 * reporter reads back, so the reporter leaves their assertion counts unread.
 *
 * Jest counts the assertions of every case of a file on one `expect` and clears
 * it as each ends, so a case declared concurrent reports what the cases beside
 * it asserted too, or none once one of them ended first. Jest's result does not
 * say which case was declared so; the setup sees the declaration. The cases go
 * to a directory of their own, since every file in the run directory is read as
 * a journal and every file in the case directory as a case's frames. Two
 * projects that run one file declare the same cases, so they are kept by file.
 */

import fs = require('node:fs');

/** Where a run's concurrent cases are written: beside its run directory. */
function concurrentDirectory(runDirectory: string): string {
  return `${runDirectory}-concurrent`;
}

/**
 * Write one test file's concurrent cases, each by Jest's full name; a file with
 * none writes nothing. The file is renamed into place, so a worker stopped
 * while writing leaves nothing the reader takes for a whole one.
 */
function writeConcurrent(runDirectory: string, stamp: string, file: string, names: ReadonlySet<string>): void {
  if (names.size === 0) return;
  const directory = concurrentDirectory(runDirectory);
  fs.mkdirSync(directory, { recursive: true });
  const written = `${directory}/${stamp}.json`;
  fs.writeFileSync(`${written}.part`, JSON.stringify({ file, names: [...names] }));
  fs.renameSync(`${written}.part`, written);
}

/** The concurrent cases a run wrote, by test file: no entry for a file that declared none. */
function readConcurrent(runDirectory: string): ReadonlyMap<string, ReadonlySet<string>> {
  const directory = concurrentDirectory(runDirectory);
  const byFile = new Map<string, Set<string>>();
  let entries: readonly string[];
  try {
    entries = fs.readdirSync(directory);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return byFile;
    throw error;
  }
  for (const entry of entries) {
    if (!entry.endsWith('.json')) continue;
    const { file, names } = JSON.parse(fs.readFileSync(`${directory}/${entry}`, 'utf8')) as { file: string; names: readonly string[] };
    const held = byFile.get(file) ?? new Set<string>();
    for (const name of names) held.add(name);
    byFile.set(file, held);
  }
  return byFile;
}

export = { concurrentDirectory, writeConcurrent, readConcurrent };
