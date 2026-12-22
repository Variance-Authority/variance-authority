import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { sourceIndexPath } from '@variance-authority/sense/source-index';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import '../bin.fixture.js';
import { main } from '../bin.js';
import { EXIT_CLEAN, EXIT_OPERATOR } from '../exit.js';

/** `variance layers --without`: the structure the checkout would have without the imports named. */

const cwd = process.cwd();
let root: string;
let cache: string;

async function run(argv: readonly string[]) {
  let out = '';
  let err = '';
  const code = await main(argv, { out: (text) => { out += text; }, err: (text) => { err += text; } });
  return { code, out, err };
}

const REGISTRY = 'packages/core/src/registry.ts';

const TAKES: Record<string, readonly string[]> = { heavy: [], rings: [], host: ['heavy', 'addon'], addon: ['host'], core: ['plug'], plug: ['core', 'heavy'], app: ['plug'] };

const FILES: Record<string, string> = {
  'packages/heavy/src/index.ts': "export { big } from './big.js';\n",
  'packages/heavy/src/big.ts': 'export const big = 1;\n',
  // `core` takes `plug` in one file, and `plug` takes `core`: the two packages are a cycle.
  'packages/core/src/index.ts': "export { registry } from './registry.js';\nexport const core = 1;\n",
  [REGISTRY]: "import { plug } from '@t/plug';\nexport const registry = () => plug;\n",
  'packages/plug/src/more.ts': "import { core } from '@t/core';\nexport const more = core;\n",
  'packages/plug/src/index.ts': "import { core } from '@t/core';\nimport { big } from '@t/heavy';\nexport const plug = () => [core, big];\n",
  // `host` and `addon` are a cycle too, and `host` takes another package from the layer below.
  'packages/host/src/index.ts': "import { addon } from '@t/addon';\nimport { big } from '@t/heavy';\nexport const host = () => [addon, big];\n",
  'packages/addon/src/index.ts': "import { host } from '@t/host';\nexport const addon = () => host;\n",
  // Two pairs, `a` ↔ `b` and `c` ↔ `d`, joined into one circle by `b` → `c` and `d` → `a`.
  'packages/rings/src/index.ts': "import './a.js';\nexport { k } from './k.js';\n",
  'packages/rings/src/a.ts': "import './b.js';\n",
  'packages/rings/src/b.ts': "import './a.js';\nimport './c.js';\n",
  'packages/rings/src/c.ts': "import './d.js';\n",
  'packages/rings/src/d.ts': "import './c.js';\nimport './a.js';\n",
  // `k` → `l` → `m` → `k` loads, and type imports close the same files the other way.
  'packages/rings/src/k.ts': "import { l } from './l.js';\nexport type K = 1;\nexport const k = l;\n",
  'packages/rings/src/l.ts': "import { m } from './m.js';\nimport type { K } from './k.js';\nexport type L = K;\nexport const l = m;\n",
  'packages/rings/src/m.ts': "import { k } from './k.js';\nimport type { L } from './l.js';\nexport type M = L;\nexport const m = () => k;\n",
  // Two circles that share `x` and `y`: `x` ↔ `y`, and `x` → `y` → `z` → `x`.
  'packages/app/src/index.ts': "import { plug } from '@t/plug';\nimport { x } from './x.js';\nexport const app = () => [plug, x];\n",
  'packages/app/src/x.ts': "import { y } from './y.js';\nexport const x = () => y;\n",
  'packages/app/src/y.ts': "import { x } from './x.js';\nimport { z } from './z.js';\nexport const y = () => [x, z];\n",
  'packages/app/src/z.ts': "import { x } from './x.js';\nexport const z = () => x;\n",
};

beforeAll(async () => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'va-layers-without-')));
  cache = mkdtempSync(join(tmpdir(), 'va-layers-without-cache-'));
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', cache);
  const write = (file: string, text: string) => {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), text);
  };
  write('.gitignore', 'node_modules\n');
  write('package.json', JSON.stringify({ private: true, workspaces: ['packages/*'] }));
  mkdirSync(join(root, 'node_modules/@t'), { recursive: true });
  for (const [name, takes] of Object.entries(TAKES)) {
    write(`packages/${name}/package.json`, JSON.stringify({ name: `@t/${name}`, exports: './src/index.ts', dependencies: Object.fromEntries(takes.map((taken) => [`@t/${taken}`, '*'])) }));
    symlinkSync(`../../packages/${name}`, join(root, `node_modules/@t/${name}`));
  }
  for (const [file, text] of Object.entries(FILES)) write(file, text);
  execFileSync('git', ['init', '--quiet', '--initial-branch', 'main'], { cwd: root });
  execFileSync('git', ['add', '-A'], { cwd: root });
  execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.test', 'commit', '--quiet', '-m', 'the checkout'], { cwd: root });
  process.chdir(root);
  expect((await run(['index'])).code).toBe(EXIT_CLEAN);
});

afterAll(() => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
  rmSync(cache, { recursive: true, force: true });
});

const UNCHECKED = 'This reads the imports alone. It has checked nothing about behaviour.';

describe('variance layers --without', () => {
  it('names the cycles one import closes, the layers that would move and the files its package would stop loading', async () => {
    const answer = await run(['layers', '--without', '@t/core:@t/plug']);
    expect(answer.err).toBe('');
    expect(answer.code).toBe(EXIT_CLEAN);
    expect(answer.out).toBe([
      'Without the import of @t/plug in 1 file of @t/core:',
      '2 packages no longer import each other in a cycle: @t/core, @t/plug.',
      'Imports removed: @t/core takes @t/plug.',
      '1 package changed its layer by its own dependencies.',
      '@t/core 2 → 1: no longer takes @t/plug.',
      `3 files no longer import each other in a cycle: packages/core/src/index.ts, ${REGISTRY}, packages/plug/src/index.ts.`,
      '@t/core loads 2 files instead of 5.',
      UNCHECKED,
      '',
    ].join('\n'));
  });

  it('says which import moved a package when the one that held the import keeps its layer', async () => {
    expect((await run(['layers', '--without', '@t/host:@t/addon'])).out).toContain([
      'Imports removed: @t/host takes @t/addon.',
      '1 package changed its own dependencies and kept its layer. 1 other package moved with it.',
      '@t/host 2: no longer takes @t/addon. Carried 1 package.',
      '',
    ].join('\n'));
  });

  it('says that a cycle of packages is still there when another file holds the import, and names none the import is not in', async () => {
    const one = 'packages/plug/src/index.ts';
    expect((await run(['layers', '--without', `${one}:@t/core`])).out).toContain('2 packages still import each other in a cycle: @t/core, @t/plug.\n');
    const told = (await run(['layers', '--without', '@t/plug:@t/heavy'])).out;
    expect(told).toContain('@t/plug 2 → 1: no longer takes @t/heavy.');
    expect(told).not.toContain('cycle');
  });

  it('names each cycle left when one splits, and what closes it when only its kind changed', async () => {
    const at = (name: string) => `packages/rings/src/${name}.ts`;
    const four = ['a', 'b', 'c', 'd'].map(at);
    const three = ['k', 'l', 'm'].map(at);
    expect((await run(['layers', '--without', `${at('d')}:${at('a')}`])).out).toBe([
      `Without the import of ${at('a')} in ${at('d')}:`,
      'No package changed layer.',
      `4 files no longer import each other in a cycle: ${four.join(', ')}.`,
      `2 of them still do, in a cycle: ${four.slice(0, 2).join(', ')}.`,
      `2 of them still do, in a cycle: ${four.slice(2).join(', ')}.`,
      '@t/rings still loads 8 files.',
      UNCHECKED,
      '',
    ].join('\n'));
    expect((await run(['layers', '--without', `${at('m')}:${at('k')}`])).out).toContain([
      `3 files no longer import each other in a cycle: ${three.join(', ')}.`,
      `3 of them still do, in a cycle that only type imports close: ${three.join(', ')}.`,
      '',
    ].join('\n'));
  });

  it('says that a cycle stands when the import only runs through it', async () => {
    const at = (name: string) => `packages/rings/src/${name}.ts`;
    const told = (await run(['layers', '--without', `${at('m')}:${at('l')}`])).out;
    expect(told).toContain(`3 files still import each other in a cycle: ${['k', 'l', 'm'].map(at).join(', ')}.\n`);
  });

  it('takes a file for either end, and says which files of a cycle are still in one', async () => {
    const [x, y, z] = ['x', 'y', 'z'].map((name) => `packages/app/src/${name}.ts`);
    expect((await run(['layers', '--without', `${z}:${x}`])).out).toBe([
      `Without the import of ${x} in ${z}:`,
      'No package changed layer.',
      `3 files no longer import each other in a cycle: ${x}, ${y}, ${z}.`,
      `2 of them still do, in a cycle: ${x}, ${y}.`,
      '@t/app still loads 9 files.',
      UNCHECKED,
      '',
    ].join('\n'));
    const both = await run(['layers', '--without', `${z}:${x}`, '--without', `${y}:${x}`]);
    expect(both.out).toContain(`3 files no longer import each other in a cycle: ${x}, ${y}, ${z}.`);
  });

  it('names an end the code map does not hold, and an import that is not there', async () => {
    const answers = await Promise.all([
      run(['layers', '--without', '@t/core:@t/nobody']),
      run(['layers', '--without', '@t/heavy:@t/core']),
      run(['layers', '--without', '@t/core']),
      run(['layers', '--without', '@t/core:@t/plug', '--package', '@t/core']),
      run(['layers', '--without', '@t/core:@t/plug', '--format', 'markdown']),
    ]);
    expect(answers.map(({ code }) => code)).toEqual(answers.map(() => EXIT_OPERATOR));
    expect(answers[0]!.err).toContain('`@t/nobody` is neither a package nor a source file of the code map.');
    expect(answers[1]!.err).toContain('`@t/heavy` does not import `@t/core`.');
    expect(answers[2]!.err).toContain('--without takes `<importer>:<imported>`');
  });

  // Last, because it edits the checkout.
  it('answers as `--against` does once the import is taken out', async () => {
    const asked = JSON.parse((await run(['layers', '--without', `${REGISTRY}:@t/plug`, '--format', 'json'])).out);
    const index = sourceIndexPath(root);
    const base = join(cache, 'base.index');
    for (const beside of ['', '.map', '.map.head']) copyFileSync(`${index}${beside}`, `${base}${beside}`);
    const cycles = ['x', 'y'].map((name) => `packages/app/src/${name}.ts`);
    const left = JSON.parse((await run(['layers', '--without', `packages/app/src/z.ts:${cycles[0]}`, '--format', 'json'])).out).fileCycles.cycles[0].left;
    writeFileSync(join(root, REGISTRY), 'export const registry = () => 1;\n');
    writeFileSync(join(root, 'packages/app/src/z.ts'), 'export const z = () => 1;\n');
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);
    const made = JSON.parse((await run(['layers', '--against', base, '--format', 'json'])).out);
    expect(made.causes).toHaveLength(1);
    expect(asked).toMatchObject(made);
    expect(asked.without).toEqual([{ from: REGISTRY, to: '@t/plug', files: 1 }]);
    expect(asked.behaviourChecked).toBe(false);
    const listed = JSON.parse((await run(['layers', '--format', 'json'])).out).fileCycles.cycles;
    expect(left).toEqual(listed.filter((cycle: { files: string[] }) => cycles.every((path) => cycle.files.includes(path))));
  });
});
