import { execFile } from 'node:child_process';
import { mkdtemp, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { storyDirectory } from '@variance-authority/sense/story';
import { readTestCoverage } from '@variance-authority/sense/coverage';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { EXIT_CLEAN } from '../exit.js';
import { run } from './ask-packages.fixture.js';
import { committedCheckout, repository } from './committed-checkout.fixture.js';

// #1074: a wrap that names no suite records into the only one declared, the
// record `variance covering` reads, and stops naming every suite among several.
// Vitest stands in for Jest: both wraps reach the suite through sense's `declaredSuite`.
const CONFIG = `import { fileURLToPath } from 'node:url';
import { withTestSelection } from '@variance-authority/sense/vitest';
import { defineConfig } from 'vitest/config';

export default withTestSelection(defineConfig({ root: fileURLToPath(new URL('.', import.meta.url)), test: { include: ['src/*.test.ts'] } }));
`;

/** A committed checkout declaring `suites`, its Vitest config wrapped with no suite named. */
const checkout = (suites: Readonly<Record<string, { readonly kind: string }>>): Promise<string> =>
  committedCheckout('variance-covering-only-suite-', {
    'package.json': '{ "name": "only-suite-fixture", "private": true, "type": "module" }\n',
    'variance.config.json': JSON.stringify({ suites }),
    'vitest.config.ts': CONFIG,
    'src/total.ts': 'export function total(): number {\n  return 1;\n}\n',
    'src/total.test.ts': "import { expect, it } from 'vitest';\nimport { total } from './total.js';\n\nit('totals', () => expect(total()).toBe(1));\n",
  });

/** `vitest run` in `root`, its exit code and both streams. */
async function vitest(root: string, env = process.env, timeout?: number): Promise<{ readonly code: number | null; readonly output: string }> {
  try {
    const { stdout, stderr } = await promisify(execFile)(process.execPath, [resolve(repository, 'node_modules/vitest/vitest.mjs'), 'run'], { cwd: root, env, timeout, killSignal: 'SIGKILL' });
    return { code: 0, output: stdout + stderr };
  } catch (error) {
    const failed = error as { code: number | null; stdout: string; stderr: string };
    return { code: failed.code, output: failed.stdout + failed.stderr };
  }
}

describe('a wrapped run that names no suite', () => {
  const cwd = process.cwd();
  const previous = process.env['VARIANCE_AUTHORITY_CACHE'];
  const roots: string[] = [];
  let cache: string;

  beforeAll(async () => {
    cache = await mkdtemp(join(tmpdir(), 'variance-covering-only-suite-cache-'));
    process.env['VARIANCE_AUTHORITY_CACHE'] = cache;
  });

  afterAll(async () => {
    process.chdir(cwd);
    if (previous === undefined) delete process.env['VARIANCE_AUTHORITY_CACHE'];
    else process.env['VARIANCE_AUTHORITY_CACHE'] = previous;
    await Promise.all([cache, ...roots].map((path) => rm(path, { recursive: true, force: true })));
  });

  it('records into the only declared suite, the record `variance covering` reads', async () => {
    const root = await checkout({ unit: { kind: 'unit' } });
    roots.push(root);
    expect((await vitest(root)).code).toBe(0);

    process.chdir(root);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);
    const { code, out } = await run(['covering', '--file', 'src/total.ts']);
    expect(code).toBe(EXIT_CLEAN);
    expect(out).toContain('unit (unit):');
    expect(out).toContain('src/total.test.ts');
    expect(out).toContain('totals');
  }, 120_000);

  it.each([['without stories', ''], ['with stories', '1']] as const)('publishes the record %s with one Rayon worker', async (_title, stories) => {
    const root = await checkout({ unit: { kind: 'unit' } });
    roots.push(root);
    const { code, output } = await vitest(root, { ...process.env, RAYON_NUM_THREADS: '1', VARIANCE_AUTHORITY_STORY: stories }, 20_000);
    expect({ code, output }).toEqual({ code: EXIT_CLEAN, output: expect.stringContaining('1 passed') });

    const coverageFile = testCoverageFile(root, { suite: 'unit' });
    expect((await readTestCoverage(coverageFile)).tests).toMatchObject([{ file: 'src/total.test.ts', complete: true }]);
    await expect(stat(`${coverageFile}.lock`)).rejects.toMatchObject({ code: 'ENOENT' });
    if (stories) expect((await readdir(storyDirectory(coverageFile))).filter((file) => file.endsWith('.story'))).toHaveLength(1);
  }, 60_000);

  it('stops among two declared suites, naming both', async () => {
    const root = await checkout({ unit: { kind: 'unit' }, stories: { kind: 'visual' } });
    roots.push(root);
    const { code, output } = await vitest(root);
    expect(code).not.toBe(0);
    expect(output).toContain('declares the suites "stories", "unit", and none is named');
    expect(output).not.toContain('totals');
  }, 120_000);
});
