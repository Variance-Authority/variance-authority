import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, posix } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer, type ViteDevServer } from 'vite';
import { realPath } from './resolve.js';
import { scanRelations } from './test-support/scan.js';

const FILES = [
  'top.ts',
  'src/.hidden.ts',
  'src/.dot/a.ts',
  'src/dist/a.ts',
  'src/node_modules/p/a.ts',
  'src/parts/.b.ts',
  'src/parts/a.css',
  'src/parts/a.ts',
  'src/parts/a.test.ts',
  'src/parts/b.ts',
  'src/parts/deep/a.ts',
  'src/parts/deep/er/c.ts',
  'src/parts/é.ts',
  'src/pages/+page.ts',
  'src/pages/admin/_layout.ts',
  'src/pages/admin/users.ts',
  'src/(docs)/page.ts',
  'src/(docs)/guide/page.ts',
  'src/[slug]/a.ts',
];

/** Patterns of every syntax Vite reads, each list written in a module of its own under `src/[slug]/` and `src/`. */
const PATTERNS: readonly (readonly string[])[] = [
  ['./parts/*.ts'],
  ['./parts/a.ts'],
  ['./parts/?.ts'],
  ['./parts/[!a]*.ts'],
  ['./parts/{a,x}.{ts,css}'],
  ['./parts/*/*.ts'],
  ['./parts/**/*.ts'],
  ['./**/*.ts'],
  ['./**/a.ts'],
  ['./.*.ts'],
  ['./.dot/*.ts'],
  ['./parts/**/.*.ts'],
  ['./*'],
  ['../*.ts'],
  ['../parts/*.ts'],
  ['./\\(docs\\)/*.ts'],
  ['./\\(docs\\)/**/page.ts'],
  ['./\\[slug\\]/*.ts'],
  ['./gone/*.ts'],
  ['./parts/*.ts', './parts/a.*'],
  ['./parts/*.ts', '!./parts/b.ts'],
  ['./parts/**/*.ts', '!**/deep/**'],
  ['./parts/**/*.ts', '!**/*.test.ts'],
  ['./**/*.ts', '!./parts/deep/**'],
  ['./parts/.*.ts', '!./parts/*.ts'],
  ['./parts/.*.ts', '!**/*.ts'],
  ['./**/.*.ts', '!./parts/[!a]*.ts'],
  ['./**/*.ts', '!./.*.ts', '!./parts/.*'],
  ['./.dot/*.ts', '!./**/a.ts'],
  ['./.dot/*.ts', '!**/a.ts'],
  ['./.dot/*.ts', '!./.dot/a.ts'],
  ['../**/*.ts', '!**/parts/**'],
  ['./parts/deep/**/*.ts', '!**/deep/**'],
  ['./pages/admin/*.ts', '!./pages/*/_layout.ts'],
  ['./parts/[!a].ts'],
  ['./parts/[é].ts'],
  ['./parts/[[:alpha:]].ts'],
  ['./parts/{a..b}.ts'],
  ['./parts/{a}.ts'],
  ['./parts/a{,.test}.ts'],
  ['./{.dot,parts}/*.ts'],
  ['./pages/{+page,x}.ts'],
  ['./pages/+*.ts'],
  ['./parts/*.(ts|tsx)'],
  ['./parts/@(a|b).ts'],
  ['./parts/!(a).ts'],
  ['./parts/+(a|b).ts'],
  ['./parts/a|b.ts'],
  ['./parts/*(a|b).ts'],
  ['./parts/**.ts'],
  ['./parts//*.ts'],
  ['./parts/*/../a.ts'],
  ['./*/*/../a.ts'],
  ['./parts/"a".ts'],
  ['./parts/\\a.ts'],
  ['./parts/deep/*/c.ts'],
  ['./{parts/deep,pages}/**/*.ts'],
];

/**
 * Vite owns what `import.meta.glob` loads, and the index gives every file it
 * could be, from the file listing alone, but one in a directory the scan declines. Vite is asked here, so a release that
 * loads a file the index does not give fails this test. How many files the index
 * gives beyond those is measured in ADR-0105.
 */
describe('the files the index gives an `import.meta.glob`', () => {
  const modules = new Map(
    PATTERNS.flatMap((patterns, at) => ['src', 'src/[slug]'].map((directory) => [`${directory}/glob${at}.ts`, patterns] as const)),
  );
  let root: string;
  let server: ViteDevServer;
  let indexed: ReadonlyMap<string, readonly string[]>;

  beforeAll(async () => {
    root = realPath(await mkdtemp(join(tmpdir(), 'variance-glob-vite-')));
    for (const file of FILES) await write(file, file.endsWith('.css') ? 'a {}\n' : 'export const a = 1;\n');
    for (const [file, patterns] of modules) await write(file, `export const parts = import.meta.glob(${JSON.stringify(patterns)});\n`);
    // The index matches over the files git lists.
    execFileSync('git', ['init', '--quiet'], { cwd: root });
    execFileSync('git', ['add', '--force', '.'], { cwd: root });
    const records = await scanRelations({ root, dirs: ['.'] });
    indexed = new Map(records.map((record) => [record.file, (record.edges ?? []).map((edge) => edge.to).sort()]));
    server = await createServer({
      root,
      configFile: false,
      logLevel: 'silent',
      appType: 'custom',
      optimizeDeps: { noDiscovery: true },
      server: { middlewareMode: true, watch: null, ws: false },
    });
  });

  afterAll(async () => {
    await server?.close();
    await rm(root, { recursive: true, force: true });
  });

  async function write(file: string, text: string): Promise<void> {
    await mkdir(dirname(join(root, file)), { recursive: true });
    await writeFile(join(root, file), text);
  }

  it.each([...modules])('hold every file Vite loads for %s, %j', async (file) => {
    const { parts } = (await server.ssrLoadModule(`/${file}`)) as { parts: Record<string, unknown> };
    const loaded = Object.keys(parts).map((key) => posix.join(posix.dirname(file), key));
    const given = indexed.get(file) ?? [];
    // The scan declines `dist/` for a glob as it does for an import by name.
    expect(loaded.filter((path) => !given.includes(path))).toEqual(loaded.filter((path) => path.startsWith('src/dist/')));
  });
});
