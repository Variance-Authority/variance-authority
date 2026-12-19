// compass: variance-authority.reach.crossings
/**
 * `variance view`: the recording and the checkout's packages as one page to explore.
 *
 * It reads the record and the code map and writes a file; nothing runs. Opening the page is the
 * person's: the command prints where it is.
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { cacheRootFor } from '@variance-authority/sense/test-selection';
import type { ParsedView } from '../view-args.js';
import { mapFrom } from './view-map-from.js';
import { viewMap } from './view-map-read.js';
import { readConcurrentView, readView, type ViewHere } from './view-read.js';

/** The page's path on stdout. */
export async function viewOutput(parsed: ParsedView, cwd: string, here: ViewHere = {}): Promise<{ readonly out: string; readonly err: string }> {
  if (parsed.concurrent === true) {
    // The unmerged work alone, placed by the manifests: no code map is read.
    const view = await readConcurrentView(cwd, parsed.since, here);
    return { out: `${written(cwd, 'variance-view.html', view.page)}\n`, err: view.err };
  }
  const whole = viewMap(cwd);
  const [map, name] = parsed.from === undefined
    ? [whole, 'variance-view.html'] as const
    : [await mapFrom(cwd, whole, parsed.from), 'variance-view-from.html'] as const;
  const view = await readView(parsed, cwd, whole, here);
  return { out: `${written(cwd, name, view.page(map))}\n`, err: view.err };
}

/** The page written as `name` in the checkout's cache, and its path. */
function written(cwd: string, name: string, page: string): string {
  const path = resolve(cwd, cacheRootFor(cwd), name);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, page);
  return path;
}
