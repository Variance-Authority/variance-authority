import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { indexedCopy } from '../__fixtures__/indexed-copy.js';
import { gaps } from './gaps.js';

// `docs_gaps` reads the published snapshot of a checkout, which the fixture is published into.
const INDEXED = await indexedCopy(join(dirname(fileURLToPath(import.meta.url)), '../__fixtures__/workspace'));
afterAll(INDEXED.remove);

function answer(): string {
  return gaps.run(INDEXED.help, {}, { root: INDEXED.root }) as string;
}

describe('the gap', () => {
  it('is the names another package imports and which say nothing', () => {
    expect(answer()).toContain('Reading [class] packages/alpha/src/values.ts:10 — used by 1 package: beta');
  });

  it('leaves out a name nothing outside its package imports', () => {
    expect(answer()).not.toContain('widths');
  });

  it('says so plainly when there is no gap', async () => {
    const source = await mkdtemp(join(tmpdir(), 'help-no-gap-'));
    const files: Record<string, string> = {
      'package.json': JSON.stringify({ name: 'no-gap', private: true, workspaces: ['packages/*'] }),
      'packages/kit/package.json': JSON.stringify({ name: 'kit', type: 'module', exports: { '.': { types: './dist/index.d.ts', default: './dist/index.js' } } }),
      'packages/kit/tsconfig.json': JSON.stringify({ compilerOptions: { rootDir: './src', outDir: './dist' } }),
      'packages/kit/src/index.ts': '/** Twice `value`. */\nexport function twice(value: number): number { return value * 2; }\n',
      'packages/app/package.json': JSON.stringify({ name: 'app', type: 'module', dependencies: { kit: '*' } }),
      'packages/app/src/main.ts': "import { twice } from 'kit';\n\nexport const four = twice(2);\n",
    };
    for (const [path, text] of Object.entries(files)) {
      await mkdir(dirname(join(source, path)), { recursive: true });
      await writeFile(join(source, path), text);
    }
    const documented = await indexedCopy(source);
    try {
      expect(gaps.run(documented.help, {}, { root: documented.root })).toContain('carries documentation');
    } finally {
      await documented.remove();
      await rm(source, { recursive: true, force: true });
    }
  });

  it('reads the published store, and refuses a value no store holds', () => {
    // One answer to the question, the one `variance ask gaps` gives: the addon reads the rows and any layer over them.
    expect(() => gaps.run({ ...INDEXED.help }, {})).toThrow(/reads a published workspace snapshot, and this host holds none/);
  });
});
