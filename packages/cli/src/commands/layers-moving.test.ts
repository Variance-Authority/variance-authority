import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { sourceIndexPath } from '@variance-authority/sense/source-index';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import '../bin.fixture.js';
import { main } from '../bin.js';
import { EXIT_CLEAN, EXIT_OPERATOR } from '../exit.js';

/** `variance layers --move`: the structure the checkout would have with files in another package. */

const cwd = process.cwd();
let root: string;
let cache: string;

async function run(argv: readonly string[]) {
  let out = '';
  let err = '';
  const code = await main(argv, { out: (text) => { out += text; }, err: (text) => { err += text; } });
  return { code, out, err };
}

const FORMAT = 'packages/core/src/format.ts';
const WORDS = 'packages/text/src/inner/words.ts';

const FILES: Record<string, string> = {
  'packages/text/src/index.ts': "import { words } from './inner/words.js';\nexport const text = words;\n",
  [WORDS]: "import { split } from './split.js';\nexport const words = split;\n",
  'packages/text/src/inner/split.ts': 'export const split = 1;\n',
  // `format` is all of `core` that takes `view`, and `view` takes `core`: the two packages are a cycle.
  'packages/core/src/index.ts': "import { text } from '@t/text';\nexport const core = text;\n",
  [FORMAT]: "import { view } from '@t/view';\nexport const format = () => view;\n",
  'packages/core/src/format.test.ts': "import { format } from './format.js';\nformat();\n",
  'packages/view/src/index.ts': "import { core } from '@t/core';\nexport const view = core;\n",
  'packages/app/src/index.ts': "import { format } from '@t/core/format';\nexport const app = format;\n",
  // What a folder carries with it: a generated file, which the map does not count, and a package of its own.
  '.gitattributes': '**/__generated__/** linguist-generated\n',
  'packages/form/src/index.ts': "export { card } from './card/card.js';\n",
  'packages/form/src/query.ts': "import { query } from './card/__generated__/query.js';\nexport const again = query;\n",
  'packages/form/src/card/card.ts': "import { query } from './__generated__/query.js';\nimport { deep } from './deep/index.js';\nexport const card = [query, deep];\n",
  'packages/form/src/card/__generated__/query.ts': 'export const query = 1;\n',
  'packages/form/src/card/deep/package.json': JSON.stringify({ name: '@t/deep', main: './index.ts' }),
  'packages/form/src/card/deep/index.ts': 'export const deep = 1;\n',
  // `local` is loaded by `part` alone, so `side` offers it only once `part` is elsewhere.
  'packages/side/src/index.ts': 'export const side = 1;\n',
  'packages/side/src/part.ts': "import { local } from './local.js';\nexport const part = local;\n",
  'packages/side/src/local.ts': `export const local = 1;\n${Array.from({ length: 8 }, (_, at) => `export const line${at} = ${at};\n`).join('')}`,
};

// `view` offers what it does not hold yet, so its manifest need not change when the files arrive.
const OFFERS: Record<string, readonly string[]> = { text: ['inner/split'], core: ['format'], view: ['format', 'words', 'card/card', 'card/__generated__/query', 'part'], app: [], form: [], side: ['part'] };

const write = (file: string, text: string) => {
  mkdirSync(dirname(join(root, file)), { recursive: true });
  writeFileSync(join(root, file), text);
};

beforeAll(async () => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'va-layers-move-')));
  cache = mkdtempSync(join(tmpdir(), 'va-layers-move-cache-'));
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', cache);
  write('.gitignore', 'node_modules\n');
  write('package.json', JSON.stringify({ name: '@t/root', private: true, workspaces: ['packages/*'] }));
  write('variance.config.json', JSON.stringify({ tiers: [12, 10, 8, 6, 4, 3, 2] }));
  mkdirSync(join(root, 'node_modules/@t'), { recursive: true });
  for (const [name, offers] of Object.entries(OFFERS)) {
    write(`packages/${name}/package.json`, JSON.stringify({ name: `@t/${name}`, exports: Object.fromEntries(['.', ...offers.map((file) => `./${file}`)].map((at) => [at, `./src/${at === '.' ? 'index' : at.slice(2)}.ts`])) }));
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

describe('variance layers --move', () => {
  it('names the import that would appear, the one that would go, and the cycle that would end', async () => {
    const answer = await run(['layers', '--move', FORMAT, '--to', '@t/view']);
    expect(answer.err).toBe('');
    expect(answer.code).toBe(EXIT_CLEAN);
    expect(answer.out).toContain([
      `With ${FORMAT} in @t/view:`,
      '2 packages no longer import each other in a cycle: @t/core, @t/view.',
      'Imports removed: @t/core takes @t/view.',
      '',
    ].join('\n'));
    expect(answer.out).toContain('@t/core 2: no longer takes @t/view.');
    expect(answer.out).toContain('@t/app 3 → 4: takes @t/view, no longer takes @t/core.\n');
    expect(answer.out.endsWith(`${UNCHECKED}\n`)).toBe(true);
  });

  it('names the cycle a move would close', async () => {
    const { out } = await run(['layers', '--move', WORDS, '--to', '@t/core']);
    expect(out).toContain('@t/text takes @t/core');
    expect(out).toMatch(/packages now import each other in a cycle: @t\/core, @t\/text/);
  });

  it('moves every file under a folder, and several paths at once', async () => {
    const folder = await run(['layers', '--move', 'packages/text/src/inner', '--to', '@t/app']);
    expect(folder.out).toContain('With 2 files in @t/app:\n');
    const named = await run(['layers', '--move', WORDS, '--move', 'packages/text/src/inner/split.ts', '--to', '@t/app']);
    expect(named.out).toBe(folder.out);
  });

  it('carries the generated files and the packages inside a moved folder along with it', async () => {
    const { out } = await run(['layers', '--move', 'packages/form/src/card', '--to', '@t/text']);
    expect(out).toContain('With packages/form/src/card in @t/text:\n');
    expect(out).not.toContain('cycle');
    expect(out).toContain('takes @t/deep');
    expect(out).not.toContain('@t/text takes @t/form');
    // The root package's directory holds every other package's.
    const root = await run(['layers', '--move', 'packages/form/src/card', '--to', '@t/root']);
    expect(root.out).toContain('takes @t/deep');
    expect(root.out).not.toContain('cycle');
  });

  it('names a path and a package the code map does not hold, and a move that moves nothing', async () => {
    const refused = async (...argv: string[]) => {
      const { code, err } = await run(['layers', ...argv]);
      expect(code).toBe(EXIT_OPERATOR);
      return err;
    };
    expect(await refused('--move', 'packages/core/src/nothing.ts', '--to', '@t/view')).toContain('`packages/core/src/nothing.ts` is neither a source file of the code map nor a folder that holds one outside the packages in it.');
    expect(await refused('--move', FORMAT, '--to', '@t/nobody')).toContain('`@t/nobody` is not a package of the code map.');
    expect(await refused('--move', FORMAT, '--to', '@t/core')).toContain('Nothing would move: @t/core holds these files already.');
    expect(await refused('--move', FORMAT)).toContain('--move and --to are given together');
    expect(await refused('--to', '@t/core')).toContain('--move and --to are given together');
    expect(await refused('--move', FORMAT, '--to', '@t/view', '--without', '@t/app:@t/core')).toContain('--move cannot be combined');
  });

  // Last, because it edits the checkout.
  it('answers as `--against` does once the files are moved', async () => {
    const argv = ['layers', '--move', FORMAT, '--move', WORDS, '--move', 'packages/form/src/card', '--move', 'packages/side/src/part.ts', '--to', '@t/view', '--format', 'json'];
    const asked = JSON.parse((await run(argv)).out);
    const index = sourceIndexPath(root);
    const base = join(cache, 'base.index');
    for (const beside of ['', '.map', '.map.head']) copyFileSync(`${index}${beside}`, `${base}${beside}`);
    renameSync(join(root, FORMAT), join(root, 'packages/view/src/format.ts'));
    renameSync(join(root, WORDS), join(root, 'packages/view/src/words.ts'));
    renameSync(join(root, 'packages/form/src/card'), join(root, 'packages/view/src/card'));
    renameSync(join(root, 'packages/side/src/part.ts'), join(root, 'packages/view/src/part.ts'));
    write('packages/form/src/index.ts', "export { card } from '@t/view/card/card';\n");
    write('packages/form/src/query.ts', "import { query } from '@t/view/card/__generated__/query';\nexport const again = query;\n");
    write('packages/view/src/part.ts', "import { local } from '@t/side/local';\nexport const part = local;\n");
    write('packages/side/package.json', JSON.stringify({ name: '@t/side', exports: { '.': './src/index.ts', './local': './src/local.ts' } }));
    write('packages/view/src/format.ts', "import { view } from './index.js';\nexport const format = () => view;\n");
    write('packages/view/src/words.ts', "import { split } from '@t/text/inner/split';\nexport const words = split;\n");
    write('packages/text/src/index.ts', "import { words } from '@t/view/words';\nexport const text = words;\n");
    write('packages/core/src/format.test.ts', "import { format } from '@t/view/format';\nformat();\n");
    write('packages/app/src/index.ts', "import { format } from '@t/view/format';\nexport const app = format;\n");
    execFileSync('git', ['add', '-A'], { cwd: root });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);
    const made = JSON.parse((await run(['layers', '--against', base, '--format', 'json'])).out);
    expect(made.tiers.causes.length).toBeGreaterThan(0);
    expect(made.cycles.now).toHaveLength(1);
    expect(asked).toEqual({ move: [FORMAT, WORDS, 'packages/form/src/card', 'packages/side/src/part.ts'], to: '@t/view', files: 4, ...made, behaviourChecked: false });
  });
});
