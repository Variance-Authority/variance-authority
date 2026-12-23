import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { updateSourceIndex } from '@variance-authority/sense/published';
import { cacheRootFor } from '@variance-authority/sense/cache-root';
import { declaredSuites } from '@variance-authority/sense/suites';
import { mainlineReadRoot } from '@variance-authority/sense/mainline';
import { afterAll, beforeAll, expect, vi } from 'vitest';
import { EXIT_CLEAN } from '../exit.js';
import { writeMissedMainline } from './mainline-missed.js';
import { runProves } from './proves.js';

/** The checkout the fixtures are recorded in: this repository. */
export const repository = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');

/**
 * `variance proves` over the suite at `fixture`, recorded once by `runner`, a
 * real runner's command under its real seam, into a cache of its own, and
 * asked with that command on one file.
 */
export function provesRecorded(fixture: string, runner: readonly [string, ...string[]]) {
  const suite = declaredSuites(repository)?.[0]?.name;
  let cache: string;

  beforeAll(async () => {
    cache = await mkdtemp(join(tmpdir(), 'variance-proves-'));
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', cache);
    await promisify(execFile)(runner[0], runner.slice(1), { cwd: repository });
    await updateSourceIndex(repository);
    // The root is this repository, whose share is its real remote: its line is noted as having given nothing, so the
    // questions read the run above and the network plays no part.
    await writeMissedMainline(mainlineReadRoot(cacheRootFor(repository), suite!), {
      mainline: 'main',
      at: new Date().toISOString(),
      miss: { kind: 'unreadable', detail: 'not asked here' },
    });
  }, 120_000);

  afterAll(async () => {
    vi.unstubAllEnvs();
    await rm(cache, { recursive: true, force: true });
  });

  return {
    /** The result of asking about one test file, optionally narrowed to a source file and function scope. */
    async proves(file: string, source: string | undefined, { spelt = `${fixture}/${file}`, scope }: { spelt?: string; scope?: string } = {}): Promise<string[]> {
      let out = '';
      const code = await runProves(
        { command: 'proves', file: spelt, ...(source === undefined ? {} : { source: `${fixture}/${source}` }), ...(scope === undefined ? {} : { function: scope }), run: [...runner, `${fixture}/${file}`] },
        { out: (text) => { out += text; } },
        repository,
      );
      expect(code).toBe(EXIT_CLEAN);
      return out.split('\n');
    },
    /** The rows of `answer`, the fixture's folder left off and its seconds left out. */
    rowsOf: (answer: readonly string[]): string[] => answer.map((line) => line.replaceAll(`${fixture}/`, '').replace(/(,| in) [\d.]+ s$/, '')),
  };
}
