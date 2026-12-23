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
  'src/node_modules/p/a.ts',
  'src/parts/.b.ts',
  'src/parts/a.css',
  'src/parts/a.ts',
  'src/parts/a.test.ts',
  'src/parts/b.ts',
  'src/parts/deep/a.ts',
  'src/parts/deep/er/c.ts',
  'src/(docs)/page.ts',
  'src/[slug]/a.ts',
];

/** Patterns the index accepts, each list written in a module of its own under `src/[slug]/` and `src/`. */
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
];

/**
 * Vite owns what `import.meta.glob` loads, and the index answers it from the
 * file listing alone. Vite is asked here, so a release that loads a file the
 * index does not give fails this test. ADR-0105 holds why the index does not ask it.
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

  it.each([...modules])('hold every file Vite loads for %s, %j, and beyond them only dotted and installed ones', async (file) => {
    const { parts } = (await server.ssrLoadModule(`/${file}`)) as { parts: Record<string, unknown> };
    const loaded = Object.keys(parts).map((key) => posix.join(posix.dirname(file), key));
    const given = indexed.get(file) ?? [];
    expect(loaded.filter((path) => !given.includes(path))).toEqual([]);
    // Vite leaves these out by rules the index does not repeat: each costs a test that need not run, and never skips one.
    const beyond = given.filter((path) => !loaded.includes(path));
    expect(beyond.filter((path) => !/(^|\/)(\.|node_modules\/)/.test(path))).toEqual([]);
  });
});
