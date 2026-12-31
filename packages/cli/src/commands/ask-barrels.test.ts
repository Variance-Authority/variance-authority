import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EXIT_CLEAN } from '../exit.js';
import { checkout, paragraph, run } from './ask-packages.fixture.js';

/**
 * A barrel no package entry publishes: `barrels` lists each import through it
 * with the module that declares the name, through every barrel between them.
 */

const cwd = process.cwd();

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

const EFFECTS = {
  'packages/setup/package.json': JSON.stringify({ name: '@acme/setup', sideEffects: ['./src/parts/index.ts'] }),
  'packages/setup/src/parts/index.ts': "export { part } from './part.js';\n",
  'packages/setup/src/parts/part.ts': 'export const part = 1;\n',
  'packages/setup/src/use.ts': "import { part } from './parts/index.js';\nexport const used = part;\n",
};

async function barrels(more: Readonly<Record<string, string>>, ...args: readonly string[]): Promise<string> {
  checkout(more);
  expect((await run(['index'])).code).toBe(EXIT_CLEAN);
  const asked = await run(['ask', 'barrels', ...args]);
  expect(asked.err).toBe('');
  expect(asked.code).toBe(EXIT_CLEAN);
  return asked.out;
}

describe('barrels no entry publishes', () => {
  it('names the declaring module of a name behind a star, a rename and a second barrel', async () => {
    const said = paragraph(await barrels(INTERNAL), /^packages\/lib\/src\/internal\/index\.ts/u);
    expect(said).toContain('packages/lib/src/cart.ts:1  addTax → packages/lib/src/internal/math.ts');
    expect(said).toContain('packages/lib/src/cart.ts:1  price → packages/lib/src/internal/deep/format.ts as formatPrice');
  });

  it('leaves a published entry point out, and says so', async () => {
    const out = await barrels(INTERNAL);
    expect(out).not.toMatch(/^packages\/lib\/src\/index\.ts/mu);
    expect(out).toContain('1 barrel a package entry publishes is left out');
  });

  it('leaves out a barrel another package imports, though no entry publishes it', async () => {
    const more = {
      'packages/bare/package.json': JSON.stringify({ name: '@acme/bare' }),
      'packages/bare/src/index.ts': "export { bare } from './bare.js';\n",
      'packages/bare/src/bare.ts': 'export const bare = 1;\n',
      'packages/bare/src/own.ts': "import { bare } from './index.js';\nexport const own = bare;\n",
      'apps/app/src/bare.ts': "import { bare } from '../../../packages/bare/src/index.js';\nexport const held = bare;\n",
    };
    const out = await barrels({ ...INTERNAL, ...more });
    expect(out).not.toContain('packages/bare/src/index.ts');
    expect(out).toContain('1 barrel another package imports is left out');
    expect((await run(['ask', 'barrels', '--from', 'packages/bare/src/index.ts'])).err).toContain('packages/bare/src/index.ts is imported by another package');
  });

  it('says a barrel declares side effects', async () => {
    const said = paragraph(await barrels(EFFECTS), /^packages\/setup\/src\/parts\/index\.ts/u);
    expect(said).toContain('declares side effects');
    expect(said).toContain('packages/setup/src/use.ts:1  part → packages/setup/src/parts/part.ts');
  });

  it('says how a module taken whole is used, and names each member read off it', async () => {
    const said = await barrels({
      ...INTERNAL,
      'packages/lib/src/whole.ts': "import * as all from './internal/index.js';\nexport const kept = all;\n",
      'packages/lib/src/member.ts': "import * as all from './internal/index.js';\nexport const taxed = all.addTax(1);\n",
      'packages/lib/src/loads.ts': "import './internal/index.js';\nexport const loads = 1;\n",
    }, '--from', 'packages/lib/src/internal/index.ts');
    expect(said).toContain('packages/lib/src/whole.ts:2  the whole module, no one name of it');
    expect(said).toContain('packages/lib/src/member.ts:2  addTax → packages/lib/src/internal/math.ts, read off the whole module');
    expect(said).toContain('packages/lib/src/loads.ts:1  no name: it loads the barrel for its effect');
  });

  it('names what an `export *` of the barrel passes on, but for the names its file exports itself', async () => {
    const said = await barrels({
      ...INTERNAL,
      'packages/lib/src/again.ts': "export * from './internal/index.js';\nexport const price = 1;\n",
    }, '--from=packages/lib/src/internal');
    const again = said.split('\n').filter((line) => line.includes('again.ts'));
    expect(again).toEqual([
      '  packages/lib/src/again.ts:1  * → packages/lib/src/internal/math.ts, passed on by `export *`',
    ]);
  });

  it('names the package a name comes from, as the last file of its own package writes it', async () => {
    const said = await barrels({
      'packages/lib/src/outside/index.ts': "export { slug as slugged } from './inner.js';\nexport { readFile } from 'node:fs/promises';\n",
      'packages/lib/src/outside/inner.ts': "export { slug } from '@acme/lib-exports';\n",
      'packages/lib/src/page.ts': "import { readFile, slugged } from './outside/index.js';\nexport const page = [readFile, slugged];\n",
    }, '--from', 'packages/lib/src/outside/index.ts');
    expect(said).toContain("packages/lib/src/page.ts:1  readFile → 'node:fs/promises'");
    expect(said).toContain("packages/lib/src/page.ts:1  slugged → '@acme/lib-exports' as slug");
  });

  it('says a name two stars could hold cannot be told', async () => {
    const said = await barrels({
      'packages/lib/src/either/index.ts': "export * from 'left';\nexport * from 'right';\n",
      'packages/lib/src/either.ts': "import { which } from './either/index.js';\nexport const either = which;\n",
    }, '--from', 'packages/lib/src/either');
    expect(said).toContain('packages/lib/src/either.ts:1  which → cannot be told from the source');
  });

  it('cuts the imports of a barrel at the limit, and names the question that shows the rest', async () => {
    const out = await barrels(INTERNAL, '--limit', '1', '--from', 'packages/lib/src/internal/index.ts');
    expect(out).toContain('  1 more not shown: `variance ask barrels --from packages/lib/src/internal/index.ts --limit 2`');
  });

  it('refuses a file that is published, one that is no barrel, and a path that holds no code', async () => {
    await barrels(INTERNAL);
    expect((await run(['ask', 'barrels', '--from', 'packages/lib/src/index.ts'])).err).toContain('packages/lib/src/index.ts is published by an entry of its package');
    expect((await run(['ask', 'barrels', '--from', 'packages/lib/src/cart.ts'])).err).toContain('packages/lib/src/cart.ts is no barrel');
    expect((await run(['ask', 'barrels', '--from', 'packages/none'])).err).toContain('holds no JavaScript or TypeScript file at packages/none');
  });
});
