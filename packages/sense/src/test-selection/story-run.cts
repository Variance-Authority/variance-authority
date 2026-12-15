// compass: variance-authority.reach.story
import fs = require('node:fs');
import path = require('node:path');

/** Beside the journals, which the fold reads by taking every file in their directory. */
function storyRunFile(runDirectory: string): string {
  return `${runDirectory}-story-run`;
}

/** The cycle this worker joined, read before the file runs. The first cycle uses the private journal directory's stamp. */
function storyRunOf(runDirectory: string | undefined): string | undefined {
  if (runDirectory === undefined) return undefined;
  try {
    return fs.readFileSync(storyRunFile(runDirectory), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return /^\.run-(.+)$/u.exec(path.basename(runDirectory))?.[1];
  }
}

export = { storyRunFile, storyRunOf };
