import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { indexReads } from '../index-daemon.js';
import { removeSeamModules, seamModuleId, writeSeamModule, type SelectionRun } from './selection-run.js';

it('leaves out of what the index reads the files a test run writes for itself, and nothing the project keeps beside them', async () => {
  const root = mkdtempSync(join(tmpdir(), 'variance-seam-files-'));
  const folder = 'packages/a/.variance-authority';
  mkdirSync(join(root, 'packages/a'), { recursive: true });
  const run = { made: new Set<string>(), runDirectory: join(root, '.run-1-a') } as unknown as SelectionRun;
  const shim = seamModuleId(join(root, 'packages/a'), run, 'setup');
  const own = [folder, `${folder}/.gitignore`, shim.slice(root.length + 1)];
  const reads = (paths: readonly string[]): Promise<boolean[]> => Promise.all(paths.map((path) => indexReads(root, join(root, 'cache/index.bin'), [path], true)));

  writeSeamModule(run, shim, '');
  expect(await reads(own)).toEqual([false, false, false]);
  expect(await indexReads(root, join(root, 'cache/index.bin'), [...own, 'src/a.ts'], true)).toBe(true);

  writeFileSync(join(root, folder, 'kept.ts'), '');
  expect(await reads([folder, `${folder}/kept.ts`])).toEqual([true, true]);
  writeFileSync(join(root, folder, '.gitignore'), '*.log\n');
  expect(await reads([`${folder}/.gitignore`])).toEqual([true]);

  removeSeamModules(run, [shim]);
  rmSync(join(root, folder), { recursive: true });
  // A folder that is gone may have held a source.
  expect(await reads(own)).toEqual([true, true, false]);
  rmSync(root, { recursive: true });
});
