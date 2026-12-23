import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../bin.fixture.js';
import { main } from '../bin.js';
import { EXIT_CLEAN, EXIT_OPERATOR, EXIT_REVIEW } from '../exit.js';

/** `variance restrictions`, through the command a person types, over a checkout with one fenced package. */

const cwd = process.cwd();

beforeEach(() => {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-restrict-cache-')));
});

afterEach(() => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
});

function checkout(rules: string | undefined, more: Readonly<Record<string, string>> = {}): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'va-restrict-')));
  const files: Record<string, string> = {
    '.gitignore': 'node_modules\n',
    'package.json': JSON.stringify({ private: true }),
    'core/index.ts': "export const core = 1;\n",
    'core/inner.ts': "import { core } from './index';\nexport const inner = core;\n",
    'app/main.ts': "import { core } from '../core/index';\nexport const main = core;\n",
    'app/other.ts': "import { main } from './main';\nexport const other = main;\n",
    ...more,
  };
  if (rules !== undefined) files['core/.relations.json'] = rules;
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  const git = (args: readonly string[]): void => {
    execFileSync('git', args, { cwd: root, stdio: 'pipe' });
  };
  git(['init', '--quiet', '--initial-branch', 'main']);
  git(['config', 'user.email', 'fixture@example.test']);
  git(['config', 'user.name', 'Fixture']);
  git(['add', '-A']);
  git(['commit', '--quiet', '-m', 'the checkout']);
  process.chdir(root);
  return root;
}

async function run(argv: readonly string[]): Promise<{ code: number; out: string; err: string }> {
  let out = '';
  let err = '';
  const code = await main(argv, { out: (text) => { out += text; }, err: (text) => { err += text; } });
  return { code, out, err };
}

const FENCE = JSON.stringify([
  { from: '.', to: '.', type: 'allowed' },
  { to: '.', type: 'restricted', message: 'core is internal' },
]);

describe('variance restrictions', () => {
  it('names the import that breaks a fence, with the rule file and its message, and exits 1', async () => {
    checkout(FENCE);
    await run(['index']);

    const found = await run(['restrictions']);

    expect(found.code).toBe(EXIT_REVIEW);
    expect(found.out).toBe('app/main.ts → core/index.ts: core is internal (core/.relations.json)\n1 restricted import.\n');
  });

  it('judges what a file imports, and not what its `import.meta.glob` could load', async () => {
    checkout(undefined, {
      '.relations.json': JSON.stringify([
        { from: 'app', to: 'app/parts/*.test.ts', type: 'restricted' },
        { from: 'app', to: 'app/parts/deep', type: 'restricted' },
      ]),
      'app/parts/a.ts': 'export const a = 1;\n',
      'app/parts/a.test.ts': 'export const tested = 1;\n',
      'app/parts/deep/b.ts': 'export const b = 1;\n',
      // Vite loads `a.ts` alone here. The index gives the call all three.
      'app/registry.ts': "export const parts = import.meta.glob(['./parts/*.ts', '!./parts/*.test.ts'], { eager: true });\n",
      // The import by name stands beside a pattern that could load the same file.
      'app/named.ts': "import { b } from './parts/deep/b';\nexport const parts = [b, import.meta.glob('./parts/**/b.ts', { eager: true })];\n",
    });
    await run(['index']);

    const found = await run(['restrictions']);

    expect(found.out).toBe('app/named.ts → app/parts/deep/b.ts (.relations.json)\n1 restricted import.\n');
    expect(found.code).toBe(EXIT_REVIEW);
  });

  it('exits 0 and says how many rule files it read when no import breaks one', async () => {
    checkout(JSON.stringify([{ to: 'nowhere', type: 'restricted' }]));
    await run(['index']);

    expect(await run(['restrictions'])).toEqual({
      code: EXIT_CLEAN,
      err: '',
      out: 'Nothing breaks the rules in 1 .relations.json file.\n',
    });
  });

  it('says no import is restricted, rather than none broke a rule, when no rule file is tracked', async () => {
    checkout(undefined);
    await run(['index']);

    expect((await run(['restrictions'])).out).toBe('No .relations.json is tracked in this checkout, so nothing is restricted.\n');
  });

  it('refuses a rule file that is not a list of typed rules, naming the file', async () => {
    checkout(JSON.stringify([{ to: '.' }]));
    await run(['index']);

    const refused = await run(['restrictions']);

    expect(refused.code).toBe(EXIT_OPERATOR);
    expect(refused.err).toContain('core/.relations.json, rule 1');
  });

  it('refuses a directory that is not in a git checkout in one line naming it, and exits 2', async () => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'va-restrict-bare-')));
    // git looks upward for a repository; the ceiling keeps a temporary directory inside one from answering.
    process.env['GIT_CEILING_DIRECTORIES'] = dirname(root);
    process.chdir(root);
    try {
      const refused = await run(['restrictions']);

      expect(refused.code).toBe(EXIT_OPERATOR);
      expect(refused.err.split('\n')[0]).toBe(
        `\`variance restrictions\` reads the .relations.json files git tracks, and ${root} is not in a git checkout; run it inside one, or name one with \`--root\`.`,
      );
    } finally {
      delete process.env['GIT_CEILING_DIRECTORIES'];
    }
  });

  it('reports a git that cannot be started as a defect, not as a directory outside a checkout', async () => {
    process.chdir(realpathSync(mkdtempSync(join(tmpdir(), 'va-restrict-nogit-'))));
    const path = process.env['PATH'];
    process.env['PATH'] = '';
    try {
      const failed = await run(['restrictions']);

      expect(failed.code).toBe(EXIT_OPERATOR);
      expect(failed.err).toContain('does not have a code for');
      expect(failed.err).not.toContain('is not in a git checkout');
    } finally {
      process.env['PATH'] = path;
    }
  });
});
