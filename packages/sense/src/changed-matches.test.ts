// compass: variance-authority.reach.source-index

import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, onTestFinished } from 'vitest';
import { withChangedMatches } from './changed-matches.js';
import { updateSourceIndex } from './published.js';
import { realPath } from './resolve.js';
import { readSourceIndex } from './source-index-file.js';

it('refuses to answer when the index the records came from is gone, rather than report no importer', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'changed-matches-'));
  onTestFinished(() => rmSync(directory, { recursive: true, force: true }));

  await expect(withChangedMatches(directory, join(directory, 'source-index'), [], ['src/a.ts'])).rejects.toThrow(
    /could not be asked which modules load the changed files/,
  );
});

it('gives a stylesheet a glob matches one edge, an asset, whether the index still lists it or not', async () => {
  const directory = realPath(mkdtempSync(join(tmpdir(), 'changed-matches-')));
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

  const changed = await withChangedMatches(root, index, records, ['src/parts/a.css', 'src/parts/gone.css']);

  expect(changed.find((record) => record.file === 'src/registry.ts')?.edges).toEqual([
    { to: 'src/parts/a.css', kind: 'asset', possible: true },
    { to: 'src/parts/gone.css', kind: 'asset', possible: true },
  ]);
});

it('gives a file that is gone the edge of each import that named it, and one that was already broken none', async () => {
  const directory = realPath(mkdtempSync(join(tmpdir(), 'changed-matches-')));
  onTestFinished(() => rmSync(directory, { recursive: true, force: true }));
  const root = join(directory, 'repo');
  mkdirSync(join(root, 'src/dir'), { recursive: true });
  const files = {
    'tsconfig.json': '{"compilerOptions":{"paths":{"@lib/*":["./src/*"]}}}\n',
    'src/relative.ts': "import './gone.js';\n",
    'src/aliased.ts': "import '@lib/gone';\n",
    'src/declared.ts': '/// <depends path="./gone.ts" />\nexport {};\n',
    'src/typed.ts': "import type { Gone } from './gone.js';\nexport type Kept = Gone;\n",
    // The specifier now lands on the directory's index, which the file would answer before.
    'src/moved.ts': "import './dir';\n",
    'src/dir/index.ts': 'export {};\n',
    // Its directory went with it.
    'src/folder.ts': "import './folded';\n",
    'src/broken.ts': "import './never.js';\nimport './gone.css';\n",
  };
  for (const [file, text] of Object.entries(files)) writeFileSync(join(root, file), text);
  execFileSync('git', ['init', '--quiet'], { cwd: root });
  execFileSync('git', ['add', '.'], { cwd: root });
  const index = join(directory, 'index.bin');
  await updateSourceIndex(root, { index });
  const records = [...(await readSourceIndex(index)).records.values()].map(({ record }) => record);

  const added = (await withChangedMatches(root, index, records, ['src/gone.ts', 'src/dir.ts', 'src/folded/index.ts', 'README.md'])).flatMap(
    ({ file, edges = [] }) => edges.filter(({ to }) => !(to in files)).map((edge) => ({ file, ...edge })),
  );

  expect(added.sort((a, b) => (a.file < b.file ? -1 : 1))).toEqual([
    { file: 'src/aliased.ts', to: 'src/gone.ts', kind: 'imports' },
    { file: 'src/declared.ts', to: 'src/gone.ts', kind: 'depends' },
    { file: 'src/folder.ts', to: 'src/folded/index.ts', kind: 'imports' },
    { file: 'src/moved.ts', to: 'src/dir.ts', kind: 'imports' },
    { file: 'src/relative.ts', to: 'src/gone.ts', kind: 'imports' },
    { file: 'src/typed.ts', to: 'src/gone.ts', kind: 'type' },
  ]);
});
