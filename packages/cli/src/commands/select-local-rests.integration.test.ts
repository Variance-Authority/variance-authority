import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { recorded } from './select-local.fixture.js';
import { shared } from './select-regions.fixture.js';

const cwd = process.cwd();

beforeEach(() => {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-select-rests-cache-')));
});

afterEach(() => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
});

const FAR = { 'src/shared.ts': shared('n + 2', 'n * 2') };
const BEFORE = { 'variance.config.json': JSON.stringify({ before: ['setup/all.ts'] }), 'setup/all.ts': 'globalThis.a = 1;\n' };
const GOLDEN = { 'data/golden.txt': '1\n', 'test/far.test.ts': "/// <depends path=\"../data/golden.txt\" />\nimport '../src/shared.js';\n" };
const GLOB = { 'src/parts/a.json': '1\n', 'test/far.test.ts': "import '../src/shared.js';\nimport.meta.glob('../src/parts/*.json');\n" };

/** What a pass rested on is put back after the run, so nothing git names says it moved: the entry does. */
describe('`variance select` after a test passed over an edit and an edit of what it rests on', () => {
  it.each([
    ['a file it declares', GOLDEN, { 'data/golden.txt': '2\n' }, { 'data/golden.txt': '1\n' }],
    ['a file the suite declares under `before`', BEFORE, { 'setup/all.ts': 'globalThis.a = 2;\n' }, { 'setup/all.ts': 'globalThis.a = 1;\n' }],
    ['a file added under a glob it loads', GLOB, { 'src/parts/b.json': '2\n' }, { 'src/parts/b.json': null }],
  ])('runs it once %s is put back', async (_, files, edit, back) => {
    const repo = await recorded(files);
    repo.edit({ ...FAR, ...edit });
    await repo.ran(['far']);
    repo.edit(back);
    expect(repo.runs()).toEqual(['far']);
  });

  it.each([
    ['a file it declares', GOLDEN, { 'data/golden.txt': '2\n' }, { 'data/golden.txt': '1\n' }],
    ['a file the suite declares under `before`', BEFORE, { 'setup/all.ts': 'globalThis.a = 2;\n' }, { 'setup/all.ts': 'globalThis.a = 1;\n' }],
    ['a file added under a glob it loads', GLOB, { 'src/parts/b.json': '2\n' }, { 'src/parts/b.json': null }],
  ])('takes no pass for the commit from a run over an edit of %s', async (_, files, edit, back) => {
    const repo = await recorded(files);
    repo.commit(FAR, 'a bug');
    repo.edit(edit);
    await repo.ran(['far']);
    repo.edit(back);
    expect(repo.runs()).toEqual(['far']);
  });

  it('holds the pass over an unrelated edit, and over an edit of a function the test never entered', async () => {
    const repo = await recorded({ ...GOLDEN, 'data/other.txt': '1\n' });
    repo.edit({ ...FAR, 'data/other.txt': '2\n' });
    await repo.ran(['far']);
    repo.edit({ 'data/other.txt': '1\n' });
    expect(repo.runs()).toEqual([]);
    repo.edit({ 'src/shared.ts': shared('n + 2', 'n * 3') });
    expect(repo.runs()).toEqual(['near']);
  });

  it('takes no pass for the commit from a run that read a fix no longer there when it lands', async () => {
    const repo = await recorded();
    repo.commit(FAR, 'a bug');
    repo.edit({ 'src/shared.ts': shared('n + 3', 'n * 2') });
    const held = repo.run(['far']);
    repo.edit(FAR);
    await repo.land(held);
    expect(repo.runs()).toEqual(['far']);
  });
});
