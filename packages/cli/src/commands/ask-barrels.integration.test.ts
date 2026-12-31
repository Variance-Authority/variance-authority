import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EXIT_CLEAN } from '../exit.js';
import { checkout, paragraph, run } from './ask-packages.fixture.js';

/** The rewrites `barrels` lists, made by hand and given to the compiler, over a barrel with a star, a rename and a second barrel. */

const cwd = process.cwd();
const TSC = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../node_modules/typescript/bin/tsc');

beforeEach(() => {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-barrels-cache-')));
});

afterEach(() => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
});

const INTERNAL = {
  'packages/lib/src/internal/index.ts': "export * from './math.js';\nexport { formatPrice as price } from './deep/index.js';\n",
  'packages/lib/src/internal/deep/index.ts': "export { formatPrice } from './format.js';\n",
  'packages/lib/src/cart.ts': "import { addTax, price } from './internal/index.js';\nexport const cart = price(addTax(1));\n",
};

/** What `barrels` answers over the working directory as it is now. */
async function listed(): Promise<string> {
  expect((await run(['index'])).code).toBe(EXIT_CLEAN);
  const asked = await run(['ask', 'barrels']);
  expect(asked.code).toBe(EXIT_CLEAN);
  return asked.out;
}

describe('the imports `barrels` lists, rewritten', () => {
  it('compile, and leave the barrel with no importer', async () => {
    const root = checkout(INTERNAL);
    const barrel = 'packages/lib/src/internal/index.ts';
    const rows = [...paragraph(await listed(), /^packages\/lib\/src\/internal\/index\.ts/u).matchAll(/^ {2}(\S+):\d+ {2}(\S+) → (\S+?)(?: as (\S+))?$/gmu)];
    expect(rows).toHaveLength(2);
    for (const importer of new Set(rows.map(([, file]) => file!))) {
      const path = join(root, importer);
      const imports = rows.filter(([, file]) => file === importer).map(([, , name, target, there]) => {
        const from = relative(dirname(importer), target!).replace(/\.ts$/u, '.js');
        return `import { ${there === undefined ? name : `${there} as ${name}`} } from './${from}';\n`;
      });
      writeFileSync(path, readFileSync(path, 'utf8').replace(/^import .*\n/u, imports.join('')));
    }
    execFileSync(process.execPath, [TSC, '--noEmit', '--strict', '--module', 'nodenext', '--ignoreConfig', 'packages/lib/src/cart.ts'], { cwd: root, stdio: 'pipe' });
    expect(await listed()).toContain(`${barrel} — no import of it was read`);
  });
});
