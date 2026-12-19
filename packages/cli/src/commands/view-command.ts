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
  const whole = viewMap(cwd);
  const [map, name] = parsed.from === undefined
    ? [whole, 'variance-view.html'] as const
    : [await mapFrom(cwd, whole, parsed.from), 'variance-view-from.html'] as const;
  const view = parsed.concurrent === true ? await readConcurrentView(cwd, whole, parsed.since, here) : await readView(parsed, cwd, whole, here);
  const path = resolve(cwd, cacheRootFor(cwd), name);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, view.page(map));
  return { out: `${path}\n`, err: view.err };
}
