import { mkdir, mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, vi } from 'vitest';
import { kept } from '@variance-authority/sense/suites';
import type { Evidence } from './select-evidence.fixture.js';
import type { selectSuite } from './select-command.js';

/** Gives the checkout for a kind of evidence, made once by `build`, and leaves the process in it until the case ends. */
export function checkouts(build: (root: string, evidence: Evidence) => Promise<void>): (evidence: Evidence) => Promise<string> {
  const cwd = process.cwd();
  const homes = new Map<string, string>();
  afterEach(() => {
    process.chdir(cwd);
    vi.unstubAllEnvs();
  });
  afterAll(async () => {
    for (const home of homes.values()) await rm(home, { recursive: true, force: true });
  });
  return async ({ record, index }) => {
    const key = `${record} ${index}`;
    const made = homes.get(key);
    const home = made ?? await realpath(await mkdtemp(join(tmpdir(), 'selection-')));
    homes.set(key, home);
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, 'cache'));
    const root = join(home, 'checkout');
    if (made === undefined) {
      await mkdir(root);
      await build(root, { record, index });
    }
    process.chdir(root);
    return root;
  };
}

/** What a selection answered, in a model's words: tests by the part they play in `tests`, and `pieces` by name. The replay gives `distinct`. */
export function answered(
  reading: Awaited<ReturnType<typeof selectSuite>>,
  tests: Readonly<Record<string, string>>,
  pieces: Readonly<Record<string, string>>,
  distinct: (members: Iterable<string>) => ReadonlySet<string>,
) {
  const role = (file: string): string => Object.entries(tests).find(([, path]) => path === file)?.[0] ?? file;
  // Where the local loop fell to the imports, the files they do not hold are named in its notes alone.
  const unheld = reading.notes.filter((note) => note.startsWith('the source index does not hold'));
  const named = Object.entries(pieces).filter(([, file]) =>
    reading.reading.unread.includes(file) || unheld.some((note) => note.includes(file)));
  return {
    everything: reading.declined !== undefined && reading.skip.size === 0,
    runs: distinct(kept(reading, Object.values(tests)).map(role)),
    left: distinct([...reading.left ?? []].map(role)),
    named: distinct(named.map(([name]) => name)),
  };
}
