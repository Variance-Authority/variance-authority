/**
 * The cases of the parse store a cache keeps: each case its own cache, set
 * through the variable every reader of the store takes it from, and checkouts
 * made under the system's temporary folder, removed once the file has run.
 */

import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, afterEach, beforeEach } from 'vitest';
import { openSourceIndexFile } from '../source-index-file.js';
import { parseStorePath } from '../parse-store.js';
import { realPath } from '../resolve.js';
import { CACHE_VARIABLE } from '../test-selection/cache-layers.js';

export async function write(root: string, file: string, text: string): Promise<void> {
  await mkdir(dirname(join(root, file)), { recursive: true });
  await writeFile(join(root, file), text);
}

export function git(root: string, ...args: string[]): void {
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: root, stdio: 'ignore' });
}

export interface ParseStoreCases {
  /** The cache of the case running. */
  readonly cache: () => string;
  readonly temporary: (prefix: string) => Promise<string>;
  /** A workspace of two packages, committed. */
  readonly checkout: () => Promise<string>;
  /** The keys of every parse the cache's store holds. */
  readonly storedKeys: () => Promise<readonly string[]>;
}

/** Registers, in the `describe` that calls it, the hooks that give each case its own cache. */
export function parseStoreCases(): ParseStoreCases {
  const made: string[] = [];
  const before = process.env[CACHE_VARIABLE];
  let cache = '';

  async function temporary(prefix: string): Promise<string> {
    const path = realPath(await mkdtemp(join(tmpdir(), prefix)));
    made.push(path);
    return path;
  }

  beforeEach(async () => {
    cache = await temporary('variance-parse-store-cache-');
    process.env[CACHE_VARIABLE] = cache;
  });

  afterEach(() => {
    if (before === undefined) delete process.env[CACHE_VARIABLE];
    else process.env[CACHE_VARIABLE] = before;
  });

  afterAll(async () => {
    for (const path of made) await rm(path, { recursive: true, force: true });
  });

  async function checkout(): Promise<string> {
    const root = await temporary('variance-parse-store-');
    await write(root, 'package.json', '{ "name": "fixture", "private": true, "workspaces": ["packages/*"] }');
    await write(root, 'packages/a/package.json', '{ "name": "@fixture/a" }');
    await write(root, 'packages/a/src/index.ts', "import { lens } from './lens.js';\nexport const a = lens;\n");
    await write(root, 'packages/a/src/lens.ts', 'export const lens = 1;\n');
    await write(root, 'packages/b/package.json', '{ "name": "@fixture/b" }');
    await write(root, 'packages/b/src/index.ts', "import { only } from './only.js';\nexport const b = only;\n");
    await write(root, 'packages/b/src/only.ts', 'export const only = 2;\n');
    git(root, 'init', '--quiet');
    git(root, 'add', '.');
    git(root, 'commit', '--quiet', '-m', 'fixture');
    return root;
  }

  async function storedKeys(): Promise<readonly string[]> {
    const file = await openSourceIndexFile(parseStorePath(cache));
    return [...file.stored.parses.keys()];
  }

  return { cache: () => cache, temporary, checkout, storedKeys };
}
