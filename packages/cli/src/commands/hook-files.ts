// compass: variance-authority.report.agent-surface

/** What the hook reads of the files a call named. */

import { readFileSync, statSync } from 'node:fs';
import type { Outline } from '@variance-authority/package/outline';
import type { FileRead } from './hook-call.js';
import type { Standing } from './hook-decide.js';

/** The files that stand at the paths a call may have read, with their text when a shell printed one. */
export function standingAt({ paths, printed }: FileRead): readonly Standing[] {
  return paths.flatMap((path) => {
    const found = statSync(path, { throwIfNoEntry: false });
    if (found?.isFile() !== true) return [];
    return [{ path, bytes: found.size, ...(printed === undefined ? {} : { text: readFileSync(path, 'utf8') }) }];
  });
}

/** The outline of `file`, named `at` in an error, or what stopped it. */
export async function outlineAt(file: string, at: string): Promise<Outline | { readonly error: string }> {
  try {
    // Loaded here: the parser is most of what this command loads, and most calls need none of it.
    const { outlineOf } = await import('@variance-authority/package/outline');
    return outlineOf(file, at);
  } catch (error) {
    return { error: messageOf(error) };
  }
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
