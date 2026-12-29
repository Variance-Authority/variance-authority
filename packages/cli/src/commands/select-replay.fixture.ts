import { mkdir, mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, vi } from 'vitest';
import { sourceIndexPath } from '@variance-authority/sense/source-index';
import { kept } from '@variance-authority/sense/suites';
import type { Evidence } from './select-evidence.fixture.js';
import type { selectSuite } from './select-command.js';
import { kindsOf } from './select-tested.fixture.js';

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

/** What a selection answered, in a model's words: tests by the part they play in `tests`, and `pieces` by name. */
export function answered(
  reading: Awaited<ReturnType<typeof selectSuite>>,
  tests: Readonly<Record<string, string>>,
  pieces: Readonly<Record<string, string>>,
) {
  // Where the selection fell to the imports, the files they do not hold are named in its notes alone.
  const unheld = reading.notes.filter((note) => note.startsWith('the source index does not hold'));
  const named = Object.entries(pieces).filter(([, file]) =>
    reading.reading.unread.includes(file) || unheld.some((note) => note.includes(file)));
  return {
    everything: reading.declined !== undefined && reading.skip.size === 0,
    runs: kindsOf(tests, kept(reading, Object.values(tests))),
    left: kindsOf(tests, reading.left ?? []),
    named: new Set(named.map(([name]) => name)),
  };
}

/** Keeps the published index as it is: its update cannot take the lock, so it is refused. */
export async function holdIndex(root: string): Promise<void> {
  const lock = `${sourceIndexPath(root)}.lock`;
  await rm(lock, { recursive: true, force: true });
  await mkdir(lock);
}
