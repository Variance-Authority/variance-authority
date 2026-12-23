// compass: variance-authority.reach.source-index

import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, onTestFinished } from 'vitest';
import { withChangedMatches } from './changed-globs.js';
import { updateSourceIndex } from './published.js';
import { realPath } from './resolve.js';
import { readSourceIndex } from './source-index-file.js';

it('refuses to answer when the index the records came from is gone, rather than report no glob', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'changed-globs-'));
  onTestFinished(() => rmSync(directory, { recursive: true, force: true }));

  await expect(withChangedMatches(join(directory, 'source-index'), [], ['src/a.ts'])).rejects.toThrow(
    /could not be asked which globs match the changed files/,
  );
});

it('gives a stylesheet a glob matches one edge, an asset, whether the index still lists it or not', async () => {
  const directory = realPath(mkdtempSync(join(tmpdir(), 'changed-globs-')));
  onTestFinished(() => rmSync(directory, { recursive: true, force: true }));
  const root = join(directory, 'repo');
  mkdirSync(join(root, 'src/parts'), { recursive: true });
  writeFileSync(join(root, 'src/registry.ts'), "export const parts = import.meta.glob('./parts/*.css', { eager: true });\n");
  writeFileSync(join(root, 'src/parts/a.css'), 'a {}\n');
  execFileSync('git', ['init', '--quiet'], { cwd: root });
  execFileSync('git', ['add', '.'], { cwd: root });
  const index = join(directory, 'index.bin');
  await updateSourceIndex(root, { index });
  const records = [...(await readSourceIndex(index)).records.values()].map(({ record }) => record);

  const changed = await withChangedMatches(index, records, ['src/parts/a.css', 'src/parts/gone.css']);

  expect(changed.find((record) => record.file === 'src/registry.ts')?.edges).toEqual([
    { to: 'src/parts/a.css', kind: 'asset', possible: true },
    { to: 'src/parts/gone.css', kind: 'asset', possible: true },
  ]);
});
