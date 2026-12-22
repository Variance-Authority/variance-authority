import { describe, expect, it } from 'vitest';
import { indexedCheckout, type Checkout } from './test-support/indexed-checkout.js';

/**
 * A kept record answers as a fresh one after a file appears at a path its
 * resolution would have taken first (#1959), whoever asked: a value import, a type
 * import or a stylesheet, under a named project or automatic lookup.
 */

const PROVIDER = '{ "name": "provider", "source": "./preferred/value.js", "main": "./legacy/value.js" }\n';
const LINKED = {
  '.gitignore': 'node_modules\n',
  'package.json': '{ "private": true, "workspaces": ["packages/*"] }\n',
  'tsconfig.json': '{}\n',
  'packages/provider/package.json': PROVIDER,
  'packages/provider/preferred/marker.js': '',
  'packages/provider/legacy/value.js': 'export const value = 1;\n',
};
const NAMED = { 'variance.config.json': '{ "typescript": { "tsconfig": "tsconfig.json" } }\n' };

interface Appearing {
  readonly name: string;
  readonly importer: string;
  readonly files: Readonly<Record<string, string>>;
  readonly kind: string;
  readonly before: string;
  readonly added: string;
}

const APPEARING: readonly Appearing[] = [
  {
    name: 'a value import of a package',
    importer: 'src/value.ts',
    files: { ...LINKED, 'src/value.ts': "import { value } from 'provider';\nexport const used = value;\n" },
    kind: 'imports',
    before: 'packages/provider/legacy/value.js',
    added: 'packages/provider/preferred/value.js',
  },
  {
    name: 'a type import of a package',
    importer: 'src/type.ts',
    files: { ...LINKED, 'src/type.ts': "import type { value } from 'provider';\nexport type Used = typeof value;\n" },
    kind: 'type',
    before: 'packages/provider/legacy/value.js',
    added: 'packages/provider/preferred/value.js',
  },
  {
    name: 'a value import of a package whose main is built output',
    importer: 'src/value.ts',
    files: {
      ...LINKED,
      '.gitignore': 'node_modules\ndist\n',
      'packages/provider/package.json': PROVIDER.replace('legacy', 'dist'),
      'packages/provider/tsconfig.json': '{ "compilerOptions": { "outDir": "dist", "rootDir": "src" } }\n',
      'packages/provider/src/value.ts': 'export const value = 1;\n',
      'src/value.ts': "import { value } from 'provider';\nexport const used = value;\n",
    },
    kind: 'imports',
    before: 'packages/provider/src/value.ts',
    added: 'packages/provider/preferred/value.js',
  },
  {
    name: 'a type import of a package whose main is built output',
    importer: 'src/type.ts',
    files: {
      ...LINKED,
      '.gitignore': 'node_modules\ndist\n',
      'packages/provider/package.json': PROVIDER.replace('legacy', 'dist'),
      'packages/provider/tsconfig.json': '{ "compilerOptions": { "outDir": "dist", "rootDir": "src" } }\n',
      'packages/provider/src/value.ts': 'export const value = 1;\n',
      'src/type.ts': "import type { value } from 'provider';\nexport type Used = typeof value;\n",
    },
    kind: 'type',
    before: 'packages/provider/src/value.ts',
    added: 'packages/provider/preferred/value.js',
  },
  {
    name: 'an import of a folder inside a package',
    importer: 'src/value.ts',
    files: {
      ...LINKED,
      'packages/provider/kit/index.js': 'export const value = 1;\n',
      'src/value.ts': "import { value } from 'provider/kit';\nexport const used = value;\n",
    },
    kind: 'imports',
    before: 'packages/provider/kit/index.js',
    added: 'packages/provider/kit.js',
  },
  {
    name: 'an import of a folder with its own manifest inside a package',
    importer: 'src/value.ts',
    files: {
      ...LINKED,
      'packages/provider/kit/package.json': '{ "source": "../preferred/value.js", "main": "../legacy/value.js" }\n',
      'src/value.ts': "import { value } from 'provider/kit';\nexport const used = value;\n",
    },
    kind: 'imports',
    before: 'packages/provider/legacy/value.js',
    added: 'packages/provider/preferred/value.js',
  },
  {
    name: 'an import of a folder whose manifest repeats the package name',
    importer: 'src/value.ts',
    files: {
      ...LINKED,
      'packages/provider/kit/package.json': PROVIDER,
      'packages/provider/kit/legacy/value.js': 'export const value = 1;\n',
      'src/value.ts': "import { value } from 'provider/kit';\nexport const used = value;\n",
    },
    kind: 'imports',
    before: 'packages/provider/kit/legacy/value.js',
    added: 'packages/provider/kit/preferred/value.js',
  },
  {
    name: 'an import of a package whose source is a folder with its own manifest',
    importer: 'src/value.ts',
    files: {
      ...LINKED,
      'packages/provider/package.json': '{ "name": "provider", "source": "./folder", "module": "./preferred/value.js", "main": "./legacy/value.js" }\n',
      'packages/provider/folder/package.json': '{ "main": "./value.js" }\n',
      'packages/provider/folder/value.js': 'export const value = 1;\n',
      'src/value.ts': "import { value } from 'provider';\nexport const used = value;\n",
    },
    kind: 'imports',
    before: 'packages/provider/legacy/value.js',
    added: 'packages/provider/preferred/value.js',
  },
  {
    name: 'a mapped folder with a manifest',
    importer: 'src/mapped.ts',
    files: {
      'tsconfig.json': '{ "compilerOptions": { "paths": { "@kit": ["./src/kit"] } } }\n',
      'src/kit/package.json': PROVIDER,
      'src/kit/legacy/value.js': 'export const value = 1;\n',
      'src/mapped.ts': "import { value } from '@kit';\nexport const used = value;\n",
    },
    kind: 'imports',
    before: 'src/kit/legacy/value.js',
    added: 'src/kit/preferred/value.js',
  },
  {
    name: 'a type import only declarations answer',
    importer: 'src/type.ts',
    files: {
      ...LINKED,
      'packages/provider/legacy/value.js': '',
      'packages/provider/package.json': PROVIDER.replace('legacy/value.js', 'typed/value.js'),
      'packages/provider/typed/value.d.ts': 'export declare const value: number;\n',
      'src/type.ts': "import type { value } from 'provider';\nexport type Used = typeof value;\n",
    },
    kind: 'type',
    before: 'packages/provider/typed/value.d.ts',
    added: 'packages/provider/preferred/value.d.ts',
  },
  {
    name: 'a type import of a directory with a manifest',
    importer: 'src/type.ts',
    files: {
      'tsconfig.json': '{}\n',
      'src/kit/package.json': PROVIDER,
      'src/kit/legacy/value.js': 'export const value = 1;\n',
      'src/type.ts': "import type { value } from './kit';\nexport type Used = typeof value;\n",
    },
    kind: 'type',
    before: 'src/kit/legacy/value.js',
    added: 'src/kit/preferred/value.js',
  },
  {
    name: 'a stylesheet that uses a directory with a manifest',
    importer: 'src/page.scss',
    files: {
      'tsconfig.json': '{}\n',
      'src/theme/package.json': '{ "main": "./built/sheet.css" }\n',
      'src/theme/index.scss': '$gap: 1px;\n',
      'src/page.scss': "@use './theme';\n",
    },
    kind: 'asset',
    before: 'src/theme/index.scss',
    added: 'src/theme/built/sheet.css',
  },
  {
    name: 'a value import mapped to a folder that is absent',
    importer: 'src/mapped.ts',
    files: {
      'tsconfig.json': '{ "compilerOptions": { "paths": { "@kit/*": ["./made/*", "./src/kit/*"] } } }\n',
      'src/kit/value.ts': 'export const value = 1;\n',
      'src/mapped.ts': "import { value } from '@kit/value';\nexport const used = value;\n",
    },
    kind: 'imports',
    before: 'src/kit/value.ts',
    added: 'made/value.ts',
  },
];

describe.each([
  { project: 'a named project', config: NAMED },
  { project: 'automatic lookup', config: {} },
])('an earlier target that appears, under $project', ({ config }) => {
  it.each(APPEARING)('moves $name to it, and back when it is deleted', async ({ importer, files, kind, before, added }) => {
    const at: Checkout = await indexedCheckout({ ...files, ...config }, 'packages/provider/package.json' in files ? ['provider'] : []);
    const edges = async () => {
      const { warm, cold } = await at.answers();
      const of = (records: typeof warm) => records.find((record) => record.file === importer)?.edges;
      return { warm: of(warm), cold: of(cold), same: { warm, cold } };
    };
    expect((await edges()).warm).toEqual([{ to: before, kind }]);

    await at.write(added, '');
    at.commit();
    // The added file and the one importer that asked for it.
    const reread = await at.update();

    const after = await edges();
    expect(after.cold).toEqual([{ to: added, kind }]);
    expect(after.warm).toEqual(after.cold);
    expect(after.same.warm).toEqual(after.same.cold);
    expect(reread).toBe(2);
    expect(await at.update()).toBe(0);

    await at.remove(added);
    at.commit();
    await at.update();
    const deleted = await edges();
    expect(deleted.warm).toEqual([{ to: before, kind }]);
    expect(deleted.same.warm).toEqual(deleted.same.cold);
  });
});

it('answers a package that imports its own name, and not the same import from outside it', async () => {
  const source = "import { value } from 'kit';\nexport const used = value;\n";
  const at = await indexedCheckout({
    ...LINKED,
    'kit/package.json': '{ "name": "kit", "exports": "./value.js" }\n',
    'kit/value.js': 'export const value = 1;\n',
    'kit/own.ts': source,
    'src/outside.ts': source,
  }, []);
  const { warm, cold } = await at.answers();
  expect(warm).toEqual(cold);
  const edges = (file: string) => warm.find((record) => record.file === file)?.edges;
  expect(edges('kit/own.ts')).toEqual([{ to: 'kit/value.js', kind: 'imports' }]);
  expect(edges('src/outside.ts')).toBeUndefined();
});
