import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import '../bin.fixture.js';
import { main } from '../bin.js';
import { EXIT_CLEAN, EXIT_OPERATOR } from '../exit.js';

/** The cycles of files `variance layers` names, and what closes each. */

const cwd = process.cwd();
let root: string;
let cache: string;

async function run(argv: readonly string[]) {
  let out = '';
  let err = '';
  const code = await main(argv, { out: (text) => { out += text; }, err: (text) => { err += text; } });
  return { code, out, err };
}

/** A ring of 22 files, each importing the next: more than the text names. */
const RING = Array.from({ length: 22 }, (_, at) => `packages/ring/src/r${String(at).padStart(2, '0')}.ts`);

const FILES: Record<string, string> = {
  ...Object.fromEntries(RING.map((file, at) => [file, `import './r${String((at + 1) % RING.length).padStart(2, '0')}.js';\n`])),
  // Two files that load each other.
  'packages/a/src/index.ts': "import './one.js';\nimport './eager.js';\nimport './value.js';\nexport const a = 1;\n",
  'packages/a/src/one.ts': "import { two } from './two.js';\nexport const one = () => two;\n",
  'packages/a/src/two.ts': "import { one } from './one.js';\nexport const two = () => one;\n",
  // A way back that is a comment, which is no import.
  'packages/a/src/reads.ts': "import { told } from './told.js';\nexport const reads = told;\n",
  'packages/a/src/told.ts': '/// <depends path="./reads.ts" />\nexport const told = 1;\n',
  // A way back that loads only when it is called.
  'packages/a/src/eager.ts': "import { lazy } from './lazy.js';\nexport const eager = lazy;\n",
  'packages/a/src/lazy.ts': "export const lazy = () => import('./eager.js');\n",
  // A way back that is gone once the code is compiled.
  'packages/b/src/index.ts': "import '@t/a';\nimport { made } from './value.js';\nexport type B = typeof made;\n",
  'packages/b/src/value.ts': "import type { B } from './index.js';\nexport const made: B | 1 = 1;\n",
};

beforeAll(async () => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'va-layers-files-')));
  cache = mkdtempSync(join(tmpdir(), 'va-layers-files-cache-'));
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', cache);
  const write = (file: string, text: string) => {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), text);
  };
  write('.gitignore', 'node_modules\n');
  write('package.json', JSON.stringify({ private: true, workspaces: ['packages/*'] }));
  for (const [name, dependencies] of [['a', {}], ['b', { '@t/a': '*' }], ['ring', {}]] as const) {
    write(`packages/${name}/package.json`, JSON.stringify({ name: `@t/${name}`, exports: name === 'ring' ? './src/r00.ts' : './src/index.ts', dependencies }));
    mkdirSync(join(root, 'node_modules/@t'), { recursive: true });
    symlinkSync(`../../packages/${name}`, join(root, `node_modules/@t/${name}`));
  }
  for (const [file, text] of Object.entries(FILES)) write(file, text);
  write('packages/a/src/value.ts', 'export const value = 1;\n');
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

const LONG = `22 files import each other in a cycle: ${RING.slice(0, 20).join(', ')} and 2 more.`;
const LOADS = '2 files import each other in a cycle: packages/a/src/one.ts, packages/a/src/two.ts.';
const LAZY = '2 files import each other in a cycle that only `import()` closes: packages/a/src/eager.ts, packages/a/src/lazy.ts.';
const TYPED = '2 files import each other in a cycle that only type imports close: packages/b/src/index.ts, packages/b/src/value.ts.';

describe('the cycles of files in variance layers', () => {
  it('names each cycle with its files and says when only `import()` or a type import closes it', async () => {
    const answer = await run(['layers']);
    expect(answer.code).toBe(EXIT_CLEAN);
    expect(answer.out).toBe(['1 @t/a', '1 @t/ring', '2 @t/b', '', LONG, '', LOADS, '', LAZY, '', TYPED, ''].join('\n'));
  });

  it('hands the same cycles over in JSON, each with what closes it', async () => {
    const answer = await run(['layers', '--format', 'json']);
    expect(JSON.parse(answer.out).fileCycles).toEqual({
      total: 4,
      cycles: [
        { closedBy: 'import', count: 22, files: RING },
        { closedBy: 'import', count: 2, files: ['packages/a/src/one.ts', 'packages/a/src/two.ts'] },
        { closedBy: 'dynamic', count: 2, files: ['packages/a/src/eager.ts', 'packages/a/src/lazy.ts'] },
        { closedBy: 'type', count: 2, files: ['packages/b/src/index.ts', 'packages/b/src/value.ts'] },
      ],
    });
  });

  it('names only the cycles of the packages it was asked for', async () => {
    const answer = await run(['layers', '--package', '@t/a']);
    expect(answer.out).toContain(LOADS);
    expect(answer.out).toContain(LAZY);
    expect(answer.out).not.toContain('packages/b');
    expect(answer.out).not.toContain('packages/ring');
  });

  it('says that cycles of files are not listed where git does not list the checkout', async () => {
    const bare = realpathSync(mkdtempSync(join(tmpdir(), 'va-layers-bare-')));
    for (const name of ['a', 'b']) {
      mkdirSync(join(bare, 'packages', name), { recursive: true });
      writeFileSync(join(bare, 'packages', name, 'package.json'), JSON.stringify({ name: `@t/${name}`, main: './one.js' }));
      writeFileSync(join(bare, 'packages', name, 'one.js'), "import './two.js';\n");
      writeFileSync(join(bare, 'packages', name, 'two.js'), "import './one.js';\n");
    }
    writeFileSync(join(bare, 'package.json'), JSON.stringify({ private: true, workspaces: ['packages/*'] }));
    try {
      process.chdir(bare);
      expect((await run(['index'])).code).toBe(EXIT_CLEAN);
      expect((await run(['layers'])).out).toBe('1 @t/a\n1 @t/b\n\nCycles of files are not listed: the code map here keeps no imports between files. `variance index` keeps them in a checkout git lists.\n');
      expect(JSON.parse((await run(['layers', '--format', 'json'])).out)).not.toHaveProperty('fileCycles');
      // An import cannot be left out of a map that keeps none.
      const without = await run(['layers', '--without', '@t/a:@t/b']);
      expect(without.code).toBe(EXIT_OPERATOR);
      expect(without.err).toContain('The code map here keeps no imports between files, so it cannot answer without one.');
      const moving = await run(['layers', '--move', 'packages/a/src/index.ts', '--to', '@t/b']);
      expect(moving.err).toContain('The code map here keeps no imports between files, so it cannot answer for a move.');
    } finally {
      process.chdir(root);
      rmSync(bare, { recursive: true, force: true });
    }
  });
});
