import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { sourceIndexPath } from '@variance-authority/sense';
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

const TAKES: Record<string, readonly string[]> = { heavy: [], core: ['plug'], plug: ['core', 'heavy'], app: ['plug'] };

const FILES: Record<string, string> = {
  'packages/heavy/src/index.ts': "export { big } from './big.js';\n",
  'packages/heavy/src/big.ts': 'export const big = 1;\n',
  // `core` takes `plug` in one file, and `plug` takes `core`: the two packages are a cycle.
  'packages/core/src/index.ts': "export { registry } from './registry.js';\nexport const core = 1;\n",
  [REGISTRY]: "import { plug } from '@t/plug';\nexport const registry = () => plug;\n",
  'packages/plug/src/index.ts': "import { core } from '@t/core';\nimport { big } from '@t/heavy';\nexport const plug = () => [core, big];\n",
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

  it('says that a cycle of packages is still there when the import was not what held it', async () => {
    const told = (await run(['layers', '--without', '@t/plug:@t/heavy'])).out;
    expect(told).toContain('@t/plug 2 → 1: no longer takes @t/heavy. Carried 2 packages.\n');
    expect(told).toContain('2 packages still import each other in a cycle: @t/core, @t/plug.\n');
  });

  it('takes a file for either end, and says which files of a cycle still import each other', async () => {
    const [x, y, z] = ['x', 'y', 'z'].map((name) => `packages/app/src/${name}.ts`);
    expect((await run(['layers', '--without', `${z}:${x}`])).out).toBe([
      `Without the import of ${x} in ${z}:`,
      'No package changed layer.',
      `2 of 3 files still import each other in a cycle: ${x}, ${y}.`,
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
    writeFileSync(join(root, REGISTRY), 'export const registry = () => 1;\n');
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);
    const made = JSON.parse((await run(['layers', '--against', base, '--format', 'json'])).out);
    expect(made.causes).toHaveLength(1);
    expect(asked).toMatchObject(made);
    expect(asked.without).toEqual([{ from: REGISTRY, to: '@t/plug', files: 1 }]);
    expect(asked.behaviourChecked).toBe(false);
  });
});
