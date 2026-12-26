import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { encodeExecutionIndex } from '@variance-authority/sense/execution';
import { recordOfCases } from '@variance-authority/sense/cases';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { journeyAgainst, recordedJourneys } from './resources.js';
import { selectOutput } from './select-command.js';

// The fixtures have no mainline, which a CI run refuses to do without.
vi.mock('ci-info', () => ({ isCI: false }));

/**
 * A record whose run kept its cases and instrumented no module holds no
 * coverage (spec 0094, item 2). Absent coverage is unmeasured, not a record of
 * tests that reach nothing, so `select` reads the imports instead and every
 * other reader narrows nothing.
 */
describe('a record without coverage', () => {
  beforeEach(() => {
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-select-uncovered-cache-')));
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  /** A checkout whose record holds the cases of `a.test.ts` and no coverage, as `landRun` writes it. */
  function uncovered(): string {
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'va-select-uncovered-')));
    execFileSync('git', ['init', '--quiet'], { cwd: root });
    writeFileSync(join(root, 'a.test.ts'), "it('one', () => {});\n");
    execFileSync('git', ['add', '-A'], { cwd: root });
    execFileSync('git', ['-c', 'user.name=v', '-c', 'user.email=v@v', 'commit', '--quiet', '-m', 'c'], { cwd: root });
    const file = testCoverageFile(root);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, recordOfCases({
      index: encodeExecutionIndex({
        tests: [{ id: 'a.test.ts > one', file: 'a.test.ts', name: 'one', stopped: false }],
        modules: [{
          file: 'src/a.ts',
          blocks: [{ kind: 'function', name: 'a', path: 'a', startLine: 1, endLine: 1, source: true, crossings: [{ test: 0, distance: 0 }] }],
        }],
      }),
    }));
    return root;
  }

  it('chooses by imports under `variance select`, and says the record holds no coverage', async () => {
    const root = uncovered();

    const said = await selectOutput({ cwd: root, format: 'plain' });

    // Nothing changed since the commit.
    expect(said.out).toBe('a.test.ts\n');
    expect(said.err).toMatch(/holds no coverage[^\n]*, so imports chose/u);
    expect(said.err).toContain(`the record at ${testCoverageFile(root)} holds no coverage`);
  });

  it('narrows nothing for `variance run --since`, which reads it as no record', async () => {
    const root = uncovered();

    await expect(journeyAgainst(root, '', undefined, testCoverageFile(root))).resolves.toBeUndefined();
  });

  it('carries no partings for `variance journeys`, which says where the record it wanted would be', async () => {
    const root = uncovered();

    await expect(recordedJourneys(root, undefined, testCoverageFile(root))).resolves.toEqual({ at: testCoverageFile(root) });
  });
});
