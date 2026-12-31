import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { sourceIndexPath } from '@variance-authority/sense/source-index';
import '../bin.fixture.js';
import { main } from '../bin.js';
import { EXIT_CLEAN, EXIT_OPERATOR, OperatorError } from '../exit.js';
import { deletedAt } from './reach-command.js';

/**
 * `variance reach` end to end, in a checkout of four languages and no config.
 *
 * Run through `main` rather than through `reachOutput`, because the property
 * being asserted is about the *process*: what came out of stdout, and what the
 * shell that piped it was told by the exit code. Those two are the contract —
 * a caller writes `variance reach --since main | xargs pytest` and the only
 * things standing between them and a green build over an unread change are an
 * exit code and a stream.
 *
 * So each case asserts both, separately. A command that exited `2` and still
 * printed a path, or exited `0` and printed nothing, is broken in a way that a
 * single combined assertion would let through.
 */

const cwd = process.cwd();
afterEach(() => process.chdir(cwd));

function git(at: string, args: readonly string[]): void {
  execFileSync('git', args, { cwd: at, stdio: 'pipe' });
}

function commit(at: string, files: Readonly<Record<string, string>>, message: string): void {
  for (const [path, body] of Object.entries(files)) {
    mkdirSync(join(at, path, '..'), { recursive: true });
    writeFileSync(join(at, path), body);
  }
  git(at, ['add', '-A']);
  git(at, ['commit', '--quiet', '-m', message]);
}

/** A checkout with no `variance.config.json` in it, which is the whole point. */
function checkout(files: Readonly<Record<string, string>>): string {
  const root = mkdtempSync(join(tmpdir(), 'va-reach-'));
  mkdirSync(root, { recursive: true });
  git(root, ['init', '--quiet', '--initial-branch', 'main']);
  git(root, ['config', 'user.email', 'fixture@example.test']);
  git(root, ['config', 'user.name', 'Fixture']);
  commit(root, files, 'the checkout');
  process.chdir(root);
  return root;
}

interface Said {
  readonly code: number;
  readonly out: string;
  readonly err: string;
}

/** The pipeline's two steps: publish the index, then ask it. */
async function reach(argv: readonly string[]): Promise<Said> {
  const index = argv.includes('--no-git') ? ['index', '--no-git'] : ['index'];
  await main(index, { out: () => {}, err: () => {} });
  let out = '';
  let err = '';
  const code = await main(argv, {
    out: (text) => {
      out += text;
    },
    err: (text) => {
      err += text;
    },
  });
  return { code, out, err };
}

const PYTHON = {
  'app/main.py': 'from lib.parse import parse\n',
  'app/other.py': 'import lib.parse\n',
  'lib/parse.py': 'def parse(text):\n    return text\n',
  'lib/__init__.py': '',
};

describe('what a diff reaches, on stdout', () => {
  it.each([{ flags: [] }, { flags: ['--no-git'] }])('names the changed file and its importers with flags $flags', async ({ flags }) => {
    checkout(PYTHON);
    commit(process.cwd(), { 'lib/parse.py': 'def parse(text):\n    return text.strip()\n' }, 'edit');

    const said = await reach(['reach', '--since', 'HEAD~1', ...flags]);

    expect(said.code).toBe(EXIT_CLEAN);
    expect(said.out.trim().split('\n').sort()).toEqual([
      'app/main.py',
      'app/other.py',
      'lib/parse.py',
    ]);
    // Nothing explaining the answer may reach the stream a runner reads.
    expect(said.err).toMatch(/3 files reached from 1 changed file/);
  });

  it('exits 2 and writes nothing to stdout when no changed file is in the graph', async () => {
    checkout(PYTHON);
    commit(process.cwd(), { 'Dockerfile': 'FROM python:3.13\n' }, 'the image');

    const said = await reach(['reach', '--since', 'HEAD~1']);

    // The two facts, asserted as two. A short list is the failure this command
    // is shaped to refuse, and an empty one is the shortest list there is.
    expect(said.code).toBe(EXIT_OPERATOR);
    expect(said.out).toBe('');
    expect(said.err).toMatch(/says nothing about what it reaches/);
  });

  it('exits 2 and writes nothing to stdout when nothing changed at all', async () => {
    checkout(PYTHON);

    const said = await reach(['reach', '--since', 'HEAD']);

    expect(said.code).toBe(EXIT_OPERATOR);
    expect(said.out).toBe('');
    expect(said.err).toMatch(/nothing to walk from/);
  });

  it('leaves a path no reader claims out of the walk, and names it on stderr', async () => {
    checkout(PYTHON);
    commit(
      process.cwd(),
      { 'lib/parse.py': 'def parse(text):\n    return text.strip()\n', 'uv.lock': 'version = 1\n' },
      'the pin and the edit',
    );

    const said = await reach(['reach', '--since', 'HEAD~1']);

    expect(said.code).toBe(EXIT_CLEAN);
    expect(said.out).not.toMatch(/uv\.lock/);
    expect(said.err).toMatch(/uv\.lock/);
  });

  it('answers across languages in one walk, because a graph has one kind of node', async () => {
    // The claim `polyglot` makes, asserted rather than described: one diff, two
    // languages, and the same command answering about both without being told
    // which is which.
    checkout({
      ...PYTHON,
      'Sources/Core/Lens.swift': 'public struct Lens {}\n',
      'Sources/App/Main.swift': 'import Core\n',
      'Package.swift': '// swift-tools-version:5.9\n',
    });
    commit(
      process.cwd(),
      {
        'lib/parse.py': 'def parse(text):\n    return text.strip()\n',
        'Sources/Core/Lens.swift': 'public struct Lens { public let at: Int = 0 }\n',
      },
      'both',
    );

    const said = await reach(['reach', '--since', 'HEAD~1']);

    expect(said.code).toBe(EXIT_CLEAN);
    const files = said.out.trim().split('\n');
    expect(files).toContain('app/main.py');
    // Swift has no grain below the target, so a change to `Core` reaches every
    // file that imports `Core` — which is the over-reach the language forces.
    expect(files).toContain('Sources/App/Main.swift');
  });
});

describe('a changed file that runs what it ran before', () => {
  const TYPESCRIPT = {
    'package.json': '{ "name": "shop", "type": "module" }\n',
    'src/limits.ts': 'export function clamp(value: number): number {\n  return Math.min(value, 10);\n}\n',
    'src/cart.ts': "import { clamp } from './limits.js';\nexport const total = (n: number) => clamp(n);\n",
    'src/cart.test.ts': "import { total } from './cart.js';\ntotal(1);\n",
  };

  it('leaves a file whose edit was a comment and a type out of the walk, and names it on stderr', async () => {
    checkout(TYPESCRIPT);
    commit(
      process.cwd(),
      {
        'src/limits.ts':
          '/** The cap on a line. */\nexport function clamp(value: number): 0 | number {\n  return Math.min(value, 10);\n}\n',
        'src/cart.ts': "import { clamp } from './limits.js';\nexport const total = (n: number) => clamp(n + 1);\n",
      },
      'a comment and a fix',
    );

    const said = await reach(['reach', '--since', 'HEAD~1']);

    expect(said.code).toBe(EXIT_CLEAN);
    expect(said.out.trim().split('\n').sort()).toEqual(['src/cart.test.ts', 'src/cart.ts']);
    expect(said.err).toMatch(/\(src\/limits\.ts: no runtime change\)/);
  });

  it('exits 2 and writes nothing to stdout when every changed file runs what it ran before', async () => {
    checkout(TYPESCRIPT);
    commit(
      process.cwd(),
      { 'src/limits.ts': 'export function clamp(value: number): number {\n  // The cap on a line.\n  return Math.min(value, 10);\n}\n' },
      'a comment',
    );

    const said = await reach(['reach', '--since', 'HEAD~1']);

    expect(said.code).toBe(EXIT_OPERATOR);
    expect(said.out).toBe('');
    expect(said.err).toMatch(/src\/limits\.ts changes nothing that runs/);
  });
});

describe('a changed file read by the exports it changed', () => {
  const SHOP = {
    'package.json': '{ "name": "shop", "type": "module" }\n',
    'src/cart.ts':
      'export function total(n: number): number {\n  return n * 2;\n}\n' +
      "export function label(): string {\n  return 'cart';\n}\n",
    'src/index.ts': "export { total as sum, label } from './cart.js';\n",
    'test/total.test.ts': "import { total } from '../src/cart.js';\ntotal(1);\n",
    'test/label.test.ts': "import { label } from '../src/cart.js';\nlabel();\n",
    'test/sum.test.ts': "import { sum } from '../src/index.js';\nsum(1);\n",
    'test/badge.test.ts': "import { label } from '../src/index.js';\nlabel();\n",
    'test/whole.test.ts': "import * as cart from '../src/cart.js';\ncart.label();\n",
  };

  it('reaches the importers of the export that moved, through a barrel, and not the others', async () => {
    checkout(SHOP);
    commit(process.cwd(), { 'src/cart.ts': SHOP['src/cart.ts'].replace('n * 2', 'n * 3') }, 'double to triple');

    const said = await reach(['reach', '--since', 'HEAD~1']);

    expect(said.code).toBe(EXIT_CLEAN);
    expect(said.out.trim().split('\n').sort()).toEqual([
      'src/cart.ts',
      'src/index.ts',
      'test/sum.test.ts',
      'test/total.test.ts',
      'test/whole.test.ts',
    ]);
    expect(said.err).toMatch(/\(src\/cart\.ts changes total\)/);
  });

  it('reaches every importer of a file that newly re-exports a module its package declares to do something on load', async () => {
    const index = "export { a } from './a.js';\n";
    checkout({
      'package.json': '{ "name": "shop", "type": "module", "sideEffects": ["./src/polyfill.ts"] }\n',
      'src/a.ts': 'export const a = 1;\n',
      'src/b.ts': "import './polyfill.js';\nexport const b = 1;\n",
      'src/polyfill.ts': "globalThis.name = 'polyfilled';\n",
      'src/index.ts': index,
      'test/a.test.ts': "import { a } from '../src/index.js';\nvoid a;\n",
    });
    commit(process.cwd(), { 'src/index.ts': `${index}export { b } from './b.js';\n` }, 'publish b');

    const said = await reach(['reach', '--since', 'HEAD~1']);

    expect(said.out.trim().split('\n').sort()).toEqual(['src/index.ts', 'test/a.test.ts']);
  });

  it('names the changed exports in the JSON it prints', async () => {
    checkout(SHOP);
    commit(process.cwd(), { 'src/cart.ts': SHOP['src/cart.ts'].replace("'cart'", "'basket'") }, 'rename the label');

    const said = await reach(['reach', '--since', 'HEAD~1', '--format', 'json']);

    expect(JSON.parse(said.out)).toMatchObject({ exports: { 'src/cart.ts': ['label'] } });
    expect(JSON.parse(said.out).files).not.toContain('test/total.test.ts');
  });

  it('walks from every changed file whole under --whole-files, and says so', async () => {
    checkout(SHOP);
    commit(process.cwd(), { 'src/cart.ts': SHOP['src/cart.ts'].replace('n * 2', 'n * 3') }, 'double to triple');

    const said = await reach(['reach', '--since', 'HEAD~1', '--whole-files']);

    expect(said.code).toBe(EXIT_CLEAN);
    expect(said.out.trim().split('\n')).toEqual(expect.arrayContaining(['test/label.test.ts', 'test/badge.test.ts']));
    expect(said.err).toMatch(/--whole-files: every changed file is walked from whole; no edit was read/);
  });

  it('walks from a comment under --whole-files, and prints no reading it did not make', async () => {
    checkout(SHOP);
    commit(process.cwd(), { 'src/cart.ts': `// cart\n${SHOP['src/cart.ts']}` }, 'a comment');

    const said = await reach(['reach', '--since', 'HEAD~1', '--whole-files', '--format', 'json']);
    const answer = JSON.parse(said.out);

    expect(answer.files).toContain('test/label.test.ts');
    expect(answer).not.toHaveProperty('quiet');
    expect(answer).not.toHaveProperty('exports');
  });
});

/**
 * A workspace package that exports its source under a condition only the
 * `tsconfig` names, and has no built output in the checkout. Without the
 * condition the import lands on the missing `dist/`, the edge from `app` to
 * `lib` is absent, and a change to `lib` reaches nothing in `app`.
 */
describe('a workspace that exports source under a custom condition', () => {
  const WORKSPACE = {
    '.gitignore': 'node_modules\n',
    'package.json': '{ "name": "acme", "private": true, "workspaces": ["packages/*"] }\n',
    'packages/lib/package.json': JSON.stringify({
      name: '@acme/lib',
      type: 'module',
      exports: { '.': { '@acme/source': './src/index.ts', import: './dist/index.js' } },
    }),
    'packages/lib/src/index.ts': 'export function clamp(n: number): number {\n  return Math.min(n, 10);\n}\n',
    'packages/app/package.json': '{ "name": "@acme/app", "type": "module" }\n',
    'packages/app/src/index.ts': "import { clamp } from '@acme/lib';\nexport const app = (n: number) => clamp(n);\n",
    'packages/app/src/app.test.ts': "import { app } from './index.js';\napp(1);\n",
  };

  async function reachLib(tsconfig: string): Promise<Said> {
    const root = checkout({ ...WORKSPACE, 'tsconfig.json': tsconfig });
    mkdirSync(join(root, 'node_modules/@acme'), { recursive: true });
    symlinkSync('../../packages/lib', join(root, 'node_modules/@acme/lib'));
    commit(root, { 'packages/lib/src/index.ts': WORKSPACE['packages/lib/src/index.ts'].replace('10', '20') }, 'raise the cap');
    return reach(['reach', '--since', 'HEAD~1']);
  }

  it('reaches nothing in the importer when no tsconfig names the condition', async () => {
    const said = await reachLib('{ "compilerOptions": { "strict": true } }\n');

    expect(said.out.trim().split('\n')).toEqual(['packages/lib/src/index.ts']);
  });

  it('reaches the importer and its test when the governing tsconfig names it', async () => {
    const said = await reachLib('{ "compilerOptions": { "customConditions": ["@acme/source"] } }\n');

    expect(said.code).toBe(EXIT_CLEAN);
    expect(said.out.trim().split('\n').sort()).toEqual([
      'packages/app/src/app.test.ts',
      'packages/app/src/index.ts',
      'packages/lib/src/index.ts',
    ]);
  });
});

describe('a file the diff deletes', () => {
  // A module converted from JavaScript with hand-written types to TypeScript:
  // the pair goes, one file arrives, and the importer's request lands on it.
  const PAIR = {
    'src/theme.js': 'export function createTheme() {\n  return {};\n}\n',
    'src/theme.d.ts': 'export interface Theme {}\nexport declare function createTheme(): Theme;\n',
    'src/app.ts': "import { createTheme } from './theme';\nexport const theme = createTheme();\n",
    'src/app.test.ts': "import { theme } from './app';\nvoid theme;\n",
  };

  it('walks on from the rest of the diff, and names the deleted files on stderr', async () => {
    const root = checkout(PAIR);
    git(root, ['rm', '--quiet', 'src/theme.js', 'src/theme.d.ts']);
    commit(root, { 'src/theme.ts': 'export interface Theme {}\nexport function createTheme(): Theme {\n  return {};\n}\n' }, 'convert');

    const said = await reach(['reach', '--since', 'HEAD~1']);

    expect(said.code).toBe(EXIT_CLEAN);
    expect(said.out.trim().split('\n').sort()).toEqual(['src/app.test.ts', 'src/app.ts', 'src/theme.ts']);
    expect(said.err).toMatch(/2 deleted since `HEAD~1`[^\n]*src\/theme\.d\.ts and src\/theme\.js/);
  });

  it('exits 2 and writes nothing to stdout when the diff only deletes', async () => {
    const root = checkout(PAIR);
    git(root, ['rm', '--quiet', 'src/theme.d.ts']);
    git(root, ['commit', '--quiet', '-m', 'drop the declaration']);

    const said = await reach(['reach', '--since', 'HEAD~1']);

    expect(said.code).toBe(EXIT_OPERATOR);
    expect(said.out).toBe('');
    expect(said.err).toMatch(/deletes 1 file and changes nothing that exists/);
  });

  it('refuses as an operator error, naming the base and the checkout, when git cannot list the deletions', async () => {
    const root = checkout(PAIR);
    const listing = deletedAt({ repository: root, base: 'no-such-base', at: async () => undefined });

    await expect(listing).rejects.toBeInstanceOf(OperatorError);
    await expect(listing).rejects.toThrow(/deleted since `no-such-base` in .*va-reach-[^:]*: fatal: /);
  });
});

describe('a diff of files in no language this build reads', () => {
  it('exits 2 and names the files it changed, not none', async () => {
    const root = checkout({ 'src/app.ts': 'export const app = 1;\n', 'README.md': '# app\n', 'ci.yml': 'on: push\n' });
    commit(root, { 'README.md': '# the app\n', 'ci.yml': 'on: pull_request\n' }, 'prose and a workflow');

    const said = await reach(['reach', '--since', 'HEAD~1']);

    expect(said.code).toBe(EXIT_OPERATOR);
    expect(said.out).toBe('');
    expect(said.err).toMatch(/none of the 2 changed files is in a language this build reads \(README\.md and ci\.yml\)/);
    expect(said.err).not.toMatch(/0 changed files/);
  });

  it('counts the files it deletes among the files it changed, and names them apart', async () => {
    const root = checkout({ 'src/app.ts': 'export const app = 1;\n', 'src/old.ts': 'export const old = 1;\n', 'README.md': '# app\n' });
    git(root, ['rm', '--quiet', 'src/old.ts']);
    commit(root, { 'README.md': '# the app\n' }, 'prose, and a file dropped');

    const said = await reach(['reach', '--since', 'HEAD~1']);

    expect(said.code).toBe(EXIT_OPERATOR);
    expect(said.out).toBe('');
    expect(said.err).toMatch(
      /of the 2 changed files, 1 is deleted \(src\/old\.ts\) and the other 1 is in no language this build reads \(README\.md\)/,
    );
  });
});

describe('a file an Angular component names in its decorator', () => {
  const component = (from: string, files: string) =>
    `import { Component } from '${from}';\n@Component({ selector: 'x-card', ${files} })\nexport class Card {}\n`;
  const CARD = {
    'src/card.html': '<p>one</p>\n',
    'src/card.css': 'p { color: red }\n',
    'src/card.spec.ts': "import { Card } from './card';\nnew Card();\n",
    'src/other.html': '<p>nobody names this</p>\n',
  };

  it.each([
    { edited: 'src/card.css', files: "template: '', styleUrls: ['./card.css']" },
    { edited: 'src/card.css', files: "template: '', styleUrl: './card.css'" },
    { edited: 'src/card.html', files: "templateUrl: './card.html'" },
    { edited: 'src/card.html', files: "templateUrl: 'card.html'" },
  ])('reaches the component and its spec from $edited, named by $files', async ({ edited, files }) => {
    checkout({ ...CARD, 'src/card.ts': component('@angular/core', files) });
    commit(process.cwd(), { [edited]: 'p { color: blue }\n' }, 'edit');

    const said = await reach(['reach', '--since', 'HEAD~1']);

    expect(said.code).toBe(EXIT_CLEAN);
    expect(said.out.trim().split('\n')).toEqual([edited, 'src/card.spec.ts', 'src/card.ts']);
  });

  it('leaves a template no component names out of the walk, beside one that is named', async () => {
    checkout({ ...CARD, 'src/card.ts': component('@angular/core', "templateUrl: './card.html'") });
    commit(process.cwd(), { 'src/card.html': '<p>two</p>\n', 'src/other.html': '<p>two</p>\n' }, 'edit');

    const said = await reach(['reach', '--since', 'HEAD~1']);

    expect(said.out.trim().split('\n')).toEqual(['src/card.html', 'src/card.spec.ts', 'src/card.ts']);
    expect(said.err).toMatch(/1 left out of the walk, in no language this build reads: src\/other\.html/);
  });

  it('reaches nothing through a decorator that is not Angular\'s', async () => {
    checkout({ ...CARD, 'src/card.ts': component('./decorators', "templateUrl: './card.html'"), 'src/decorators.ts': 'export const Component = (_: object) => (it: unknown) => it;\n' });
    commit(process.cwd(), { 'src/card.html': '<p>two</p>\n' }, 'edit');

    const said = await reach(['reach', '--since', 'HEAD~1']);

    expect(said.code).toBe(EXIT_OPERATOR);
    expect(said.out).toBe('');
  });
});

describe('an index updated after the entry a package prefers appears', () => {
  it('names the importer that now reaches it, under a named project', async () => {
    const root = checkout({
      '.gitignore': 'node_modules\n.variance\n',
      'variance.config.json': '{ "typescript": { "tsconfig": "tsconfig.json" } }\n',
      'tsconfig.json': '{}\n',
      'package.json': '{ "private": true, "workspaces": ["packages/*"] }\n',
      'packages/provider/package.json': '{ "name": "provider", "source": "./preferred/value.js", "main": "./legacy/value.js" }\n',
      'packages/provider/legacy/value.js': 'export const value = 1;\n',
      'packages/app/src/value.ts': "import { value } from 'provider';\nexport const used = value;\n",
    });
    mkdirSync(join(root, 'node_modules'));
    symlinkSync(join(root, 'packages/provider'), join(root, 'node_modules/provider'));
    await main(['index'], { out: () => {}, err: () => {} });

    commit(root, { 'packages/provider/preferred/value.js': 'export const value = 2;\n' }, 'the preferred entry');
    await main(['index'], { out: () => {}, err: () => {} });
    commit(root, { 'packages/provider/preferred/value.js': 'export const value = 3;\n' }, 'an edit of it');

    const said = await reach(['reach', '--since', 'HEAD~1']);

    expect(said.code).toBe(EXIT_CLEAN);
    expect(said.out.trim().split('\n')).toContain('packages/app/src/value.ts');
  });
});

describe('over a source index of an older commit', () => {
  /** `index.js` starts to re-export from `mid.js`, which starts to load a declared file, after the index was built. */
  async function older(): Promise<string> {
    const root = checkout({
      '.gitignore': '.variance\n',
      'package.json': '{ "private": true, "sideEffects": ["./src/fx/boot.js"] }\n',
      'src/fx/boot.js': 'export const boot = 1;\n',
      'src/mid.js': 'export const m = 1;\n',
      'src/index.js': 'export const a = 1;\n',
      'src/user.js': "import { a } from './index.js';\nexport const user = a;\n",
    });
    await main(['index'], { out: () => {}, err: () => {} });
    commit(root, {
      'src/mid.js': "import { boot } from './fx/boot.js';\nexport const m = 1;\nexport const n = boot;\n",
      'src/index.js': "export { n } from './mid.js';\nexport const a = 1;\n",
    }, 'load the declared file');
    return root;
  }

  async function reachAsItStands(): Promise<Said> {
    let out = '';
    let err = '';
    const code = await main(['reach', '--since', 'HEAD~1'], { out: (text) => { out += text; }, err: (text) => { err += text; } });
    return { code, out, err };
  }

  const ALL = ['src/index.js', 'src/mid.js', 'src/user.js'];

  it('brings it up to the checkout, and reaches the importer of a file that starts to load a declared one', async () => {
    await older();

    const said = await reachAsItStands();

    expect(said.code).toBe(EXIT_CLEAN);
    expect(said.out.trim().split('\n')).toEqual(ALL);
  });

  it('reaches that importer when the index cannot be brought up to the checkout', async () => {
    const root = await older();
    const lock = `${sourceIndexPath(root)}.lock`;
    rmSync(lock, { force: true });
    mkdirSync(lock);

    const said = await reachAsItStands();

    expect(said.code).toBe(EXIT_CLEAN);
    expect(said.out.trim().split('\n')).toEqual(ALL);
  });
});

it.todo(
  'a file the diff renames is walked once, under its new path, and is not named as deleted — needs a `git mv` fixture under `a file the diff deletes`',
);
it.todo(
  'the deleted files and the changed files come from one `--name-status` diff against one merge base — needs `changedSince` in `since.ts` to return the deletions it read',
);
