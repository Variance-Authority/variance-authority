// compass: variance-authority.report.agent-surface

/** What the hook reads of the files a call named. */

import { readFileSync, statSync } from 'node:fs';
import { extname } from 'node:path';
import { MODULE_EXTENSIONS } from '@variance-authority/sense/read';
import { type FileRead, pathFrom } from './hook-call.js';
import type { Left, Outlined, Standing } from './hook-decide.js';

/** The files that stand at the paths a call may have read, with their text when a shell printed one. */
export function standingAt(read: FileRead | undefined): readonly Standing[] {
  if (read === undefined) return [];
  const { paths, printed } = read;
  return paths.flatMap((path) => {
    const found = statSync(path, { throwIfNoEntry: false });
    if (found?.isFile() !== true) return [];
    return [{ path, bytes: found.size, parsed: MODULE_EXTENSIONS.includes(extname(path)), ...(printed === undefined ? {} : { text: readFileSync(path, 'utf8') }) }];
  });
}

/** The file wanted with its outline, named from `cwd` in an error, or what stopped it. An output that stays needs none. */
export async function outlineAt(found: Left | { readonly file: string }, cwd: string): Promise<Left | Outlined> {
  if ('why' in found) return found;
  try {
    // Loaded here: the parser is most of what this command loads, and most calls need none of it.
    const { outlineOf } = await import('@variance-authority/package/outline');
    return { file: found.file, outline: outlineOf(found.file, pathFrom(cwd, found.file)) };
  } catch (error) {
    return { file: found.file, outline: { error: messageOf(error) } };
  }
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
