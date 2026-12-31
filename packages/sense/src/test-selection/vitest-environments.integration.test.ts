import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { createServer, type Plugin, type ViteDevServer } from 'vite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { withTestSelection } from './vitest.js';

/**
 * One Vitest server whose test files run in two Vite environments, `client`
 * for jsdom and `ssr` for Node. Both share the seam's plugins, and both may be
 * transforming one module at the same time.
 */

const SOURCE = 'export function price(amount: number) {\n  return amount > 10 ? 1 : 2;\n}\n';
const BUILT = 'export function price(amount) {\n  return amount > 10 ? 1 : 2;\n}\n//# sourceMappingURL=price.js.map\n';
const MAP = JSON.stringify({ version: 3, sources: ['../src/price.ts'], names: [], mappings: 'AAAA;AACA;AACA' });

let root: string;
let built: string;
let server: ViteDevServer | undefined;

beforeEach(async () => {
  // Real, because Vite names a module by the path it resolved to.
  root = await realpath(await mkdtemp(resolve(tmpdir(), 'variance-environments-')));
  await mkdir(resolve(root, 'src'));
  await mkdir(resolve(root, 'dist'));
  await writeFile(resolve(root, 'src/price.ts'), SOURCE);
  built = resolve(root, 'dist/price.js');
  await writeFile(built, BUILT);
  await writeFile(`${built}.map`, MAP);
});

afterEach(async () => {
  await server?.close();
  server = undefined;
  await rm(root, { recursive: true, force: true });
});

/** A server on the seam's configuration, with `between` running after the seam's first plugin and before its last. */
async function serve(...between: Plugin[]): Promise<ViteDevServer> {
  const { plugins } = withTestSelection({}, { root, coverageFile: resolve(root, 'coverage.bin'), include: () => true });
  server = await createServer({
    root,
    configFile: false,
    logLevel: 'silent',
    plugins: [...(plugins as Plugin[]), ...between],
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  return server;
}

/** Holds each transform of `file` until `count` of them have come this far, so they overlap in every run. */
function meeting(file: string, count: number): Plugin & { readonly arrived: (at: number) => Promise<void> } {
  let here = 0;
  const waiting: { readonly at: number; readonly go: () => void }[] = [];
  const arrived = (at: number): Promise<void> =>
    new Promise((go) => {
      if (here >= at) go();
      else waiting.push({ at, go });
    });
  return {
    name: 'meeting',
    arrived,
    async transform(_code, id) {
      if (id !== file) return null;
      here += 1;
      for (const { at, go } of waiting) if (here >= at) go();
      await arrived(count);
      return null;
    },
  };
}

/** How many times the probes' declaration was written into `code`. */
const probed = (code: string | undefined): number => (code ?? '').split('function __va(i)').length - 1;

describe('a module two Vite environments transform at the same time', () => {
  it('is probed once in each, where it is a build that names its own map', async () => {
    const { environments } = await serve(meeting(built, 2));

    const results = await Promise.all([environments.client.transformRequest(built), environments.ssr.transformRequest(built)]);

    expect(results.map((result) => probed(result?.code))).toEqual([1, 1]);
  });

  it('is refused in each, where another step rewrote it and left no map', async () => {
    const file = resolve(root, 'src/price.ts');
    const { environments } = await serve(
      { name: 'banner', transform: (code, id) => (id === file ? { code: `/* banner */\n${code}` } : null) },
      meeting(file, 2),
    );

    const results = await Promise.allSettled([environments.client.transformRequest(file), environments.ssr.transformRequest(file)]);

    expect(results.map((result) => result.status === 'rejected' && String(result.reason))).toEqual([
      expect.stringContaining('the plugin `banner` ahead of the probes rewrote the file and returned no source map'),
      expect.stringContaining('the plugin `banner` ahead of the probes rewrote the file and returned no source map'),
    ]);
  });
});

describe('a build one Vite environment transforms again, because its file changed', () => {
  const change = async ({ environments }: ViteDevServer): Promise<void> => {
    await writeFile(built, BUILT.replace('10', '20'));
    environments.ssr.moduleGraph.onFileChange(built);
  };

  it('is probed once, from the text it has now', async () => {
    const { environments } = await serve(meeting(built, 1));
    await environments.ssr.transformRequest(built);
    await change(server!);

    const again = await environments.ssr.transformRequest(built);

    expect(again?.code).toContain('20');
    expect(probed(again?.code)).toBe(1);
  });

  it('is probed once in both transforms, where the first had not finished', async () => {
    const together = meeting(built, 2);
    const { environments } = await serve(together);
    const first = environments.ssr.transformRequest(built);
    await together.arrived(1);
    await change(server!);

    const results = await Promise.all([first, environments.ssr.transformRequest(built)]);

    expect(results.map((result) => probed(result?.code))).toEqual([1, 1]);
  });
});
