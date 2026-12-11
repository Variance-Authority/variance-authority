import { execFile } from 'node:child_process';
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { afterEach, describe, expect, it } from 'vitest';

const temporary: string[] = [];

afterEach(async () => {
  await Promise.all(temporary.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

// Run in a process of its own: the app loads the collector into the process that renders it, and this one holds the suite's.
const RENDER = `
  import { createServer } from 'vite';
  import { testSelectionProbes } from '@variance-authority/sense/journal';
  const [root, base] = process.argv.slice(1);
  const server = await createServer({
    root, base, configFile: false, logLevel: 'silent', appType: 'custom',
    plugins: [testSelectionProbes({ root })],
    server: { middlewareMode: true, hmr: false, ws: false },
  });
  try {
    process.stdout.write((await server.ssrLoadModule('/server.ts')).render());
  } finally {
    await server.close();
  }
`;

describe('an app whose config holds the probes, rendered on the server by a Vite dev server', () => {
  it.each(['/', '/shop/'])('renders under the base `%s`', async (base) => {
    // Real, because Vite names a module by the path it resolved to.
    const root = await realpath(await mkdtemp(resolve(tmpdir(), 'variance-dev-server-')));
    temporary.push(root);
    await writeFile(resolve(root, 'greeting.ts'), 'export function greeting(name: string): string {\n  return `hello ${name}`;\n}\n');
    await writeFile(resolve(root, 'server.ts'), "import { greeting } from './greeting.ts';\nexport const render = (): string => greeting('Ada');\n");

    const { stdout } = await promisify(execFile)(process.execPath, ['--input-type=module', '-e', RENDER, root, base], { cwd: import.meta.dirname });

    expect(stdout).toBe('hello Ada');
  });
});
