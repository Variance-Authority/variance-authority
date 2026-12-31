// compass: machinery, test. The tree a runner takes, and whether it looked through the whole checkout for it.

import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** What a runner takes of `root`, and `whole`: git was told to look at every file for it. */
export async function takenTree(root: string, noDaemon = false) {
  const { selectionTree } = await import('@variance-authority/sense/record-location');
  const folder = mkdtempSync(join(tmpdir(), 'variance-taken-'));
  const trace = join(folder, 'trace');
  const before = process.env['GIT_TRACE2_EVENT'];
  process.env['GIT_TRACE2_EVENT'] = trace;
  try {
    const taken = await selectionTree(root, noDaemon);
    if (!('tree' in taken)) throw new Error(`no tree: ${taken.unwritten}`);
    const ran = readFileSync(trace, 'utf8').trim().split('\n').flatMap((line) => {
      const { argv } = JSON.parse(line) as { argv?: string[] };
      return argv === undefined ? [] : [argv];
    });
    // Git says what it ran, or the absence below would show nothing.
    if (!ran.some((argv) => argv.includes('write-tree'))) throw new Error('git traced nothing');
    return { ...taken, whole: ran.some((argv) => argv.includes('add') && argv.includes('-A')) };
  } finally {
    if (before === undefined) delete process.env['GIT_TRACE2_EVENT'];
    else process.env['GIT_TRACE2_EVENT'] = before;
    rmSync(folder, { recursive: true, force: true });
  }
}
