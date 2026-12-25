import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { FileRecord } from '@variance-authority/core/relate';
import { indexedCheckout, type Checkout } from './test-support/indexed-checkout.js';

/**
 * A `tsconfig` that extends a base Git does not list. The index reads listed
 * files only, so the base adds nothing, and the project's own options and its
 * listed bases apply as they would without it.
 */

const json = (value: unknown): string => `${JSON.stringify(value)}\n`;
const outside: string[] = [];

afterEach(async () => {
  for (const path of outside.splice(0)) await rm(path, { recursive: true, force: true });
});

const BASE = json({ compilerOptions: { strict: true, paths: { '@base/*': ['./src/*'] } } });

/** A project whose `tsconfig` extends `bases` and maps `@app/*` itself. */
function project(bases: string | readonly string[], more: Readonly<Record<string, string>> = {}): Promise<Checkout> {
  return indexedCheckout({
    '.gitignore': 'node_modules\n.generated\nlinked\n',
    'package.json': json({ name: 'app', private: true }),
    'tsconfig.json': json({ extends: bases, compilerOptions: { paths: { '@app/*': ['./src/*'] } } }),
    'src/flags/index.ts': 'export const flag = 1;\nexport type Flag = number;\n',
    'src/value.ts': "import { flag } from '@app/flags';\nexport const value = flag;\n",
    'src/typed.ts': "import type { Flag } from '@app/flags';\nexport const typed: Flag = 1;\n",
    'src/theirs.ts': "import { flag } from '@base/flags';\nexport const theirs = flag;\n",
    ...more,
  }, []);
}

/** Where each import of `records` leads, by the file that imports. */
const edges = (records: readonly FileRecord[]): Record<string, readonly string[]> =>
  Object.fromEntries(records.filter(({ edges: out }) => (out ?? []).length > 0).map(({ file, edges: out }) => [file, (out ?? []).map(({ to }) => to)]));

const installed = {
  'node_modules/@acme/tsconfig/package.json': json({ name: '@acme/tsconfig' }),
  'node_modules/@acme/tsconfig/base.json': BASE,
};
const exported = {
  'node_modules/@acme/tsconfig/package.json': json({ name: '@acme/tsconfig', exports: { './base.json': './base.json' } }),
  'node_modules/@acme/tsconfig/base.json': BASE,
};

describe('a tsconfig over a base git does not list', () => {
  it.each([
    ['installed', '@acme/tsconfig/base.json', installed],
    ['installed behind an `exports`', '@acme/tsconfig/base.json', exported],
    ['generated', './.generated/tsconfig.json', { '.generated/tsconfig.json': BASE }],
    ['listed in turn over an installed one', './config/base.json', { ...installed, 'config/base.json': json({ extends: '@acme/tsconfig/base.json' }) }],
  ])('follows the project\'s own alias when the base is %s, and nothing the base maps', async (_, base, files) => {
    const at = await project(base, files);

    const { warm } = await at.answers();

    expect(edges(warm)).toEqual({ 'src/typed.ts': ['src/flags/index.ts'], 'src/value.ts': ['src/flags/index.ts'] });
  });

  it("follows the project's own alias when the base is reached through a link that leads outside the checkout", async () => {
    const elsewhere = await mkdtemp(join(tmpdir(), 'variance-linked-base-'));
    outside.push(elsewhere);
    await mkdir(join(elsewhere, 'config'));
    await writeFile(join(elsewhere, 'config/base.json'), BASE);
    const at = await project('./linked/base.json');
    await symlink(join(elsewhere, 'config'), join(at.root, 'linked'));

    const { cold } = await at.answers();

    expect(edges(cold)).toEqual({ 'src/typed.ts': ['src/flags/index.ts'], 'src/value.ts': ['src/flags/index.ts'] });
  });

  it('applies the listed base of a list that holds an unlisted one', async () => {
    const listed = { 'config/listed.json': json({ compilerOptions: { paths: { '@base/*': ['../src/*'] } } }), 'tsconfig.json': json({ extends: ['./config/listed.json', '@acme/tsconfig/base.json'] }) };
    const at = await project([], { ...installed, ...listed });

    const { warm } = await at.answers();

    expect(edges(warm)).toEqual({ 'src/theirs.ts': ['src/flags/index.ts'] });
  });

  it('resolves both importers again when a new file takes the alias over', async () => {
    const at = await project('@acme/tsconfig/base.json', installed);
    await at.write('src/flags.ts', 'export const flag = 2;\nexport type Flag = number;\n');
    at.commit();

    await at.update();
    const { warm, cold } = await at.answers();

    expect(edges(warm)).toEqual({ 'src/typed.ts': ['src/flags.ts'], 'src/value.ts': ['src/flags.ts'] });
    expect(warm).toEqual(cold);
  });
});
