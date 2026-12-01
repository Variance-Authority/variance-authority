import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { updateSourceIndex } from '@variance-authority/sense';
import { queryDependencyLexicon, refreshDependencyLexicon } from './dependency-lexicon.js';

const before = process.env['VARIANCE_AUTHORITY_CACHE'];
const directories: string[] = [];

function temporary(prefix: string): string {
  const path = mkdtempSync(join(tmpdir(), prefix));
  directories.push(path);
  return path;
}

afterEach(() => {
  if (before === undefined) delete process.env['VARIANCE_AUTHORITY_CACHE'];
  else process.env['VARIANCE_AUTHORITY_CACHE'] = before;
  for (const path of directories.splice(0)) rmSync(path, { recursive: true, force: true });
});

it('re-reads a declaration re-export when a named project redirects it', async () => {
  process.env['VARIANCE_AUTHORITY_CACHE'] = temporary('va-reexport-cache-');
  const root = realpathSync(temporary('va-reexport-project-'));
  execFileSync('git', ['init', '--quiet', root]);
  const mapped = (name: string) => JSON.stringify({ compilerOptions: { paths: { 'kit-alias': [`./node_modules/kit/${name}.d.ts`] } } });
  put(root, {
    'package.json': '{"name":"consumer","dependencies":{"kit":"1"}}',
    'variance.config.json': '{"typescript":{"tsconfig":"named.json"}}',
    'named.json': '{"extends":"./shared.json"}',
    'shared.json': mapped('alpha'),
    'node_modules/kit/package.json': '{"name":"kit","version":"1","main":"index.js","types":"entry.d.ts"}',
    'node_modules/kit/index.js': 'export {};',
    'node_modules/kit/entry.d.ts': "export * from 'kit-alias';",
    'node_modules/kit/alpha.d.ts': 'export declare const alpha: true;',
    'node_modules/kit/beta.d.ts': 'export declare const beta: true;',
  });
  const names = () => queryDependencyLexicon(root, '', undefined, false, 'kit')?.shown.map((row) => row.name);
  const shared = join(root, 'shared.json');
  utimesSync(shared, new Date(-2000), new Date(-2000));
  const { path } = await refreshDependencyLexicon(root);
  expect(names()).toEqual(['alpha']);
  writeFileSync(shared, mapped('beta').padEnd(mapped('alpha').length));
  utimesSync(shared, new Date(-1000), new Date(-1000));
  await refreshDependencyLexicon(root);
  const refreshed = names();
  rmSync(path);
  await refreshDependencyLexicon(root);
  expect(names()).toEqual(['beta']);
  expect(refreshed).toEqual(['beta']);
});

function put(root: string, files: Record<string, string>): void {
  for (const [path, value] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), value);
  }
  execFileSync('git', ['add', '-f', '.'], { cwd: root });
}

it.each([false, true])('refreshes the runtime provider when its project changes (source index: %s)', async (indexed) => {
  process.env['VARIANCE_AUTHORITY_CACHE'] = temporary('va-provider-cache-');
  const root = realpathSync(temporary('va-provider-project-'));
  execFileSync('git', ['init', '--quiet', root]);
  const mapped = (provider: string) => JSON.stringify({ compilerOptions: { paths: { kit: [`./providers/${provider}/entry.js`] } } });
  const configPackage = (target: string) => JSON.stringify({ name: 'project-base', exports: `./${target}.json` });
  const layout = (rootDir: string) => JSON.stringify({ compilerOptions: { rootDir, outDir: './dist' } });
  mkdirSync(join(root, 'base'));
  put(root, {
    'package.json': JSON.stringify({ name: 'consumer', dependencies: { kit: '1' } }),
    'tsconfig.json': '{"extends":"./base"}',
    'project.json': mapped('alpha'),
    'named.json': mapped('alpha'),
    'config-package/package.json': '{"name":"config-package"}',
    'config-package/tsconfig.json': layout('./src'),
    'config-package/src/base.json': '{"extends":"../../named.json"}',
    'config-package/other/base.json': '{"extends":"../../named.json"}',
    'node_modules/project-base/package.json': configPackage('alpha'),
    'node_modules/project-base/alpha.json': '{"extends":"../../named.json"}',
    'node_modules/project-base/beta.json': '{"extends":"../../project.json"}',
    'providers/alpha/package.json': '{"name":"alpha","version":"1.0.0"}',
    'providers/alpha/entry.js': 'export const one = 1;',
    'providers/beta/package.json': '{"name":"beta","version":"2.0.0"}',
    'providers/beta/entry.js': 'export const two = 2;',
    'node_modules/@types/kit/package.json': '{"name":"@types/kit","version":"3.0.0","types":"index.d.ts"}',
    'node_modules/@types/kit/index.d.ts': 'export declare function typedName(): number;',
  });
  if (indexed) await updateSourceIndex(root);
  const provider = () => queryDependencyLexicon(root, 'typedName', undefined, true)?.shown[0]?.installed;
  const { path } = await refreshDependencyLexicon(root);
  // The root variance.config.json is selected once per process.
  const newProcess = () => execFileSync(process.execPath, ['--input-type=module', '-e',
    "import { refreshDependencyLexicon } from '@variance-authority/help'; await refreshDependencyLexicon(process.argv[1]);", root]);
  expect(provider()).toBe('node_modules/@types/kit/package.json');
  writeFileSync(join(root, 'unrelated.txt'), '');
  expect((await refreshDependencyLexicon(root)).unresolved).toBeUndefined();
  rmSync(join(root, 'base'), { recursive: true });
  for (const [file, content, expected] of [
    ['base', '{"extends":"./project.json"}', 'providers/alpha/package.json'],
    ['project.json', mapped('beta'), 'providers/beta/package.json'],
    ['tsconfig.json', '{"extends":"project-base"}', 'providers/alpha/package.json'],
    ['node_modules/project-base/package.json', configPackage('beta'), 'providers/beta/package.json'],
    ['tsconfig.json', '{"extends":"./config-package/dist/base.json"}', 'providers/alpha/package.json'],
    ['config-package/src/base.json', '{"extends":"../../project.json"}', 'providers/beta/package.json'],
    ['config-package/tsconfig.json', layout('./other'), 'providers/alpha/package.json'],
    ['variance.config.json', '{"typescript":{"tsconfig":"project.json"}}', 'providers/beta/package.json'],
  ] as const) {
    writeFileSync(join(root, file), content);
    const refresh = file === 'variance.config.json' ? newProcess : () => refreshDependencyLexicon(root);
    await refresh();
    const refreshed = provider();
    rmSync(path);
    await refresh();
    expect(provider(), file).toBe(expected);
    expect.soft(refreshed, file).toBe(expected);
  }
});
