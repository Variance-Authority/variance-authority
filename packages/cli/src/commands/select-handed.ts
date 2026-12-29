/** The change a caller hands `select`, and what a journey file needs of it. */

// compass: variance-authority.reach

import { readFile } from 'node:fs/promises';
import { OperatorError } from '../exit.js';
import type { SuiteRequest } from './select-suite.js';

/** The change handed in: the `change` text, or the `--diff` patch read, or nothing where git measures it. */
export async function handedChange({ change, diff }: Pick<SuiteRequest, 'diff' | 'change'>): Promise<string | undefined> {
  if (change !== undefined || diff === undefined) return change;
  return diff === '-' ? await stdin() : await readFile(diff, 'utf8');
}

/** Refuses what a journey file cannot be asked: it names no commit, records no imports, and is charged by line. */
export function journeyAsked(patch: string | undefined, { since, atDistance }: Pick<SuiteRequest, 'since' | 'atDistance'>): void {
  if (atDistance !== undefined) {
    throw new OperatorError(
      '`--at-distance` cuts the selection by import hops, and a journey file records no imports to count them by. ' +
        'Run without `--at-distance`, or select from the recorded suite.',
    );
  }
  if (patch === undefined) {
    if (since !== undefined) return;
    throw new OperatorError(
      'a journey file names no commit, so the change has to be given: pass `--diff <patch>` (`-` reads stdin) or `--since <ref>`',
    );
  }
  if (/^diff --git /mu.test(patch)) return;
  const first = patch.split('\n').find((line) => line.trim() !== '') ?? '(empty)';
  throw new OperatorError(/^@@ /mu.test(patch)
    ? `\`--execution\` reads the lines a change moved from the blobs \`git diff\` names on its \`index\` line, and the patch handed in is a plain unified diff, starting \`${first}\`, which names none. Hand in \`git diff\` of the change, committed or in the working tree.`
    : `\`--execution\` selects by changed lines, and the change handed in is a list of paths, starting \`${first}\`. ` +
      'Hand in the patch — `git diff`, not `git diff --name-only`. A list of paths can only be answered by the import graph, and that is `variance reach`.');
}

async function stdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString('utf8');
}
