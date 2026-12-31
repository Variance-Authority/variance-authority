/** The `carry merge` command, as its tests run it. */

import type { ParsedCarry } from '../carry-args.js';
import { mergeHead } from './carry-merge.js';

interface Asked {
  readonly head?: string;
  readonly onConflict?: 'stay' | 'fail';
  readonly expect?: string;
  readonly env?: NodeJS.ProcessEnv;
}

/** `carry merge <commit>` in `clone` under `--format github`: its exit, its outputs, and what it said. */
export async function merge(clone: string, commit: string, asked: Asked = {}): Promise<{ exit: number; outputs: string; said: string }> {
  const parsed: ParsedCarry = {
    command: 'carry',
    direction: 'merge',
    commit,
    ...(asked.head === undefined ? {} : { head: asked.head }),
    onConflict: asked.onConflict ?? 'fail',
    ...(asked.expect === undefined ? {} : { expect: asked.expect }),
    format: 'github',
  };
  let outputs = '';
  let said = '';
  const streams = { out: (text: string) => void (outputs += text), err: (text: string) => void (said += text) };
  try {
    return { exit: await mergeHead(parsed, clone, streams, asked.env ?? {}), outputs, said };
  } catch (error) {
    return { exit: 2, outputs, said: said + (error instanceof Error ? error.message : String(error)) };
  }
}
