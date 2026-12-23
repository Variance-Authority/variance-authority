import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { moduleId } from './captured-modules.js';
import { decodeTestCoverage } from './format.js';
import { foldRun } from './selection-fold.js';
import { newRun } from './selection-run.js';
import startedWatch from './started-watch.cjs';

const MODULE = 'export const one = 1;\n';
let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'variance-fold-started-'));
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(root, 'cache'));
  mkdirSync(join(root, 'src'));
  writeFileSync(join(root, 'src/one.js'), MODULE);
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

// A page can ask its runner's server to start a program, through a Vitest browser command, and nothing watches that.
it('says nobody watched a file that ran in a page, though a worker of another project ran it too and saw no start', async () => {
  const coverageFile = join(root, 'coverage.bin');
  const run = newRun(coverageFile, root, 'presence');
  const modules = [{ id: moduleId('src/one.js', MODULE), hits: [0], shared: [], loaded: [] }];
  const files = ['page', 'both'].map((name) => join(root, `${name}.test.js`));
  for (const file of files) writeFileSync(file, '');
  const written = startedWatch.startedDirectory(run.runDirectory);
  mkdirSync(written, { recursive: true });
  writeFileSync(join(written, 'one.json'), JSON.stringify({ file: files[1], started: [] }));
  await foldRun(run, { coverageFile, shims: [], derive: true })(files.map((filepath) => ({ filepath, complete: true, journal: { testFile: filepath, modules } })));
  expect(decodeTestCoverage(readFileSync(coverageFile)).tests.map(({ file, startedPrograms }) => [file, startedPrograms]))
    .toEqual([['both.test.js', undefined], ['page.test.js', undefined]]);
});
