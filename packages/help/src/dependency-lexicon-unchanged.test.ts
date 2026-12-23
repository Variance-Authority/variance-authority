import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { updateSourceIndex } from '@variance-authority/sense/published';
import { refreshDependencyLexicon } from './dependency-lexicon.js';

/**
 * A refresh that finds the source index's chain and every installed file it read where the last one left
 * them reads nothing and writes nothing, to the catalogue or to the sites file. Each thing the lexicon is a function of, moved alone, defeats it:
 * a source that imports something new, an installed file, and a package installed where none resolved.
 */

const before = process.env['VARIANCE_AUTHORITY_CACHE'];
afterEach(() => {
  if (before === undefined) delete process.env['VARIANCE_AUTHORITY_CACHE'];
  else process.env['VARIANCE_AUTHORITY_CACHE'] = before;
});

function put(root: string, files: Record<string, string>): void {
  for (const [path, value] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), value);
  }
  execFileSync('git', ['add', '-f', '.'], { cwd: root });
}

const kit = (name: string, body: string): Record<string, string> => ({
  [`packages/app/node_modules/${name}/package.json`]: JSON.stringify({ name, version: '1.0.0', types: 'index.d.ts' }),
  [`packages/app/node_modules/${name}/index.d.ts`]: body,
});

it('does nothing when nothing moved, and something exactly when one of its inputs did', async () => {
  process.env['VARIANCE_AUTHORITY_CACHE'] = mkdtempSync(join(tmpdir(), 'va-unchanged-cache-'));
  const root = mkdtempSync(join(tmpdir(), 'va-unchanged-fixture-'));
  execFileSync('git', ['init', '--quiet', root]);
  put(root, {
    'package.json': JSON.stringify({ name: 'fixture', workspaces: ['packages/*'] }),
    'packages/app/package.json': JSON.stringify({ name: 'app', dependencies: { alpha: '1.0.0', beta: '1.0.0' } }),
    'packages/app/src/x.ts': "import { one } from 'alpha';\none();\n",
    ...kit('alpha', 'export declare function one(): void;\n'),
  });
  await updateSourceIndex(root);

  const first = await refreshDependencyLexicon(root);
  expect(first.outcome).not.toBe('unchanged');
  const { path, sites } = first;
  const written = [statSync(path).mtimeMs, statSync(sites).mtimeMs];

  const second = await refreshDependencyLexicon(root);
  expect(second).toMatchObject({ outcome: 'unchanged', entrypoints: first.entrypoints, unavailable: first.unavailable, packages: first.packages, appended: 0, rebuilt: false });
  expect([statSync(path).mtimeMs, statSync(sites).mtimeMs]).toEqual(written);

  // Either file missing is written again.
  rmSync(path);
  expect((await refreshDependencyLexicon(root)).outcome).not.toBe('unchanged');
  expect((await refreshDependencyLexicon(root)).outcome).toBe('unchanged');
  rmSync(sites);
  expect((await refreshDependencyLexicon(root)).rebuilt).toBe(true);
  expect((await refreshDependencyLexicon(root)).outcome).toBe('unchanged');

  put(root, { 'packages/app/src/y.ts': "import { one } from 'alpha';\none();\n" });
  await updateSourceIndex(root);
  expect((await refreshDependencyLexicon(root)).outcome).not.toBe('unchanged');
  expect((await refreshDependencyLexicon(root)).outcome).toBe('unchanged');

  const index = join(root, 'packages/app/node_modules/alpha/index.d.ts');
  writeFileSync(index, 'export declare function one(): void;\nexport declare function two(): void;\n');
  utimesSync(index, new Date(Date.now() + 5000), new Date(Date.now() + 5000));
  expect((await refreshDependencyLexicon(root)).outcome).not.toBe('unchanged');
  expect((await refreshDependencyLexicon(root)).outcome).toBe('unchanged');

  // `beta` is declared and was never installed; installing it adds a directory, not a file the lexicon read.
  put(root, kit('beta', 'export declare function bee(): void;\n'));
  const installed = await refreshDependencyLexicon(root);
  expect(installed.outcome).not.toBe('unchanged');
  expect(installed.unavailable).toBeLessThan(first.unavailable);
  expect((await refreshDependencyLexicon(root)).outcome).toBe('unchanged');
});
