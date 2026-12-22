import { execFileSync } from 'node:child_process';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { digestString } from '@variance-authority/core/format';
import { sourceIndexPath } from '@variance-authority/sense/source-index';
import { INSTRUMENTATION_ID } from '@variance-authority/sense/instrument';
import { encodeAsSetExecutionIndex } from '@variance-authority/sense/execution';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { writeTestCoverage } from '@variance-authority/sense/coverage';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../bin.fixture.js';
import { main } from '../bin.js';
import { committedCheckout } from './committed-checkout.fixture.js';
import { indexOutput } from './index-command.js';
import { hashObject } from './review-fixture.js';

/**
 * A fresh worktree's first index starts from its primary checkout's, and must
 * answer every question as an index built cold in that worktree would: the
 * seed is a shortcut to the same records, never a source of its own.
 */

const cwd = process.cwd();
const UNIT = 'export const unit = 1;\nexport const half = unit / 2;\n';

afterEach(() => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
});

/** The code questions, asked in `root` under the cache `cache`: each one's exit code and whole stdout, with the cache and the snapshot's time named alike. */
async function answers(root: string, cache: string): Promise<readonly { argv: readonly string[]; code: number; out: string }[]> {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', cache);
  process.chdir(root);
  const said = [];
  for (const argv of [
    ['ask', 'symbol', '--name', 'unit'],
    ['ask', 'symbol', '--name', 'half'],
    ['ask', 'uses', '--name', 'unit'],
    ['ask', 'uses', '--name', 'half'],
    ['covering', '--file', 'src/unit.ts'],
    // `--hops` measures each test file's import distance through the index.
    ['covering', '--file', 'src/unit.ts', '--function', 'unit', '--hops'],
  ]) {
    let out = '';
    const code = await main(argv, { out: (text) => { out += text; }, err: () => {} });
    // Each index is written at its own time into its own cache, and the answer names both; neither is a record.
    said.push({ argv, code, out: out.replaceAll(cache, '<cache>').replace(/^Snapshot \S+ /gmu, 'Snapshot <written> ') });
  }
  return said;
}

/** The same recording of `src/unit.test.ts` entering `unit`, in `root`'s layer under the cache in force. */
async function recorded(root: string): Promise<void> {
  const testFiles = ['src/unit.test.ts'];
  const block = { source: true, testFiles, startLine: 1, endLine: 2 };
  await writeTestCoverage(testCoverageFile(root, { suite: 'unit' }), {
    version: 3,
    instrumentation: INSTRUMENTATION_ID,
    tests: [{ file: 'src/unit.test.ts', complete: true, preconditions: [] }],
    modules: [{
      file: 'src/unit.ts', sourceDigest: digestString(UNIT), sourceBlob: hashObject(UNIT), instrumented: true, blocks: [
        { ...block, ordinal: 0, kind: 'module', digest: digestString('module src/unit.ts'), name: 'src/unit.ts', path: 'module' },
        { ...block, ordinal: 1, kind: 'function', digest: digestString('function src/unit.ts unit'), name: 'unit', path: 'entry', endLine: 1 },
      ],
    }],
  }, {
    index: encodeAsSetExecutionIndex({
      tests: [{ id: 'src/unit.test.ts > counts', file: 'src/unit.test.ts', name: 'counts' }],
      modules: [{ file: 'src/unit.ts', blocks: [{ kind: 'function', name: 'unit', path: 'entry', startLine: 1, endLine: 1, source: true, crossings: [{ test: 0, distance: 0 }] }] }],
    }),
  });
}

describe("a fresh worktree's first index, seeded from its primary checkout's", () => {
  it('answers `ask symbol`, `ask uses` and `covering` exactly as an index built cold in that worktree does', async () => {
    const primary = await committedCheckout('va-seeded-', {
      'variance.config.json': JSON.stringify({ suites: { unit: { kind: 'unit' } } }),
      'src/unit.ts': 'export const unit = 1;\n',
      'src/widget.ts': "import { unit } from './unit.js';\nexport const widget = unit;\n",
      'src/unit.test.ts': "import { unit } from './unit.js';\nexport const counted = unit;\n",
    });
    const seededCache = realpathSync(mkdtempSync(join(tmpdir(), 'va-seeded-cache-')));
    const coldCache = realpathSync(mkdtempSync(join(tmpdir(), 'va-cold-cache-')));
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', seededCache);
    await indexOutput({ cwd: primary });
    const donor = sourceIndexPath(primary);
    const worktree = join(realpathSync(mkdtempSync(join(tmpdir(), 'va-seeded-worktree-'))), 'worktree');
    execFileSync('git', ['worktree', 'add', '--quiet', '--detach', worktree], { cwd: primary, stdio: 'pipe' });
    // The worktree differs from the seed in a module edited, one added and one deleted: a name, a use and a user the seed holds wrongly.
    writeFileSync(join(worktree, 'src/unit.ts'), UNIT);
    writeFileSync(join(worktree, 'src/half.ts'), "import { half, unit } from './unit.js';\nexport const both = half + unit;\n");
    rmSync(join(worktree, 'src/widget.ts'));

    await recorded(worktree);
    const seeded = await indexOutput({ cwd: worktree });
    const fromSeed = await answers(worktree, seededCache);
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', coldCache);
    await recorded(worktree);
    const cold = await indexOutput({ cwd: worktree });
    const fromCold = await answers(worktree, coldCache);

    expect(seeded.split('\n')[0]?.startsWith(`source index built from the one at ${donor}: `)).toBe(true);
    expect(cold.split('\n')[0]?.startsWith('source index built: ')).toBe(true);
    expect(fromSeed).toEqual(fromCold);
    expect(fromCold.map(({ code }) => code)).toEqual(fromCold.map(() => 0));
    expect(fromCold.map(({ out }) => out).join('')).toContain('src/half.ts');
    expect(fromCold.map(({ out }) => out).join('')).not.toContain('src/widget.ts');
    expect(fromCold.at(-1)?.out).toMatch(/src\/unit\.test\.ts.*1 hop/u);
  });
});
