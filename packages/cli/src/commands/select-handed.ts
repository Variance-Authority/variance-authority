/** Read a patch handed to `select`. */

// compass: variance-authority.reach

import { readFile } from 'node:fs/promises';
import type { SuiteRequest } from './select-suite.js';

/** The change handed in: the `change` text, or the `--diff` patch read, or nothing where git measures it. */
export async function handedChange({ change, diff }: Pick<SuiteRequest, 'diff' | 'change'>): Promise<string | undefined> {
  if (change !== undefined || diff === undefined) return change;
  return diff === '-' ? await stdin() : await readFile(diff, 'utf8');
}

async function stdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString('utf8');
}
