import type { AddressInfo } from 'node:net';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { createServer, type Plugin, type ViteDevServer } from 'vite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { testSelectionProbes } from './probes.js';
import { withTestSelection } from './vitest.js';

/**
 * One Vite server with two environments, `client` and `ssr`: a Vitest whose
 * test files run in jsdom and in Node, or an app's dev server. Both share the
 * seam's plugins, and both may be transforming one module at the same time.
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

const include = () => true;
const vitest = () => withTestSelection({}, { root, coverageFile: resolve(root, 'coverage.bin'), include }).plugins as Plugin[];
const app = () => [testSelectionProbes({ root, include }) as Plugin];

/** A server on the seam's plugins, with `between` running after the seam reads a module's file and before it places the last probes. */
async function serve(seam: () => Plugin[], ...between: Plugin[]): Promise<ViteDevServer> {
  server = await createServer({
    root,
    configFile: false,
    logLevel: 'silent',
    plugins: [...seam(), ...between],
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

/** A step that rewrites `file` and hands back no map. */
const banner = (file: string): Plugin => ({
  name: 'banner',
  transform: (code, id) => (id === file ? { code: `/* banner */\n${code}` } : null),
});
const REFUSED = 'the plugin `banner` ahead of the probes rewrote the file and returned no source map';

describe.each([
  ['withTestSelection', vitest],
  ['testSelectionProbes', app],
])('under `%s`', (_name, seam) => {
  describe('a module two Vite environments transform at the same time', () => {
    it('is probed once in each, where it is a build that names its own map', async () => {
      const { environments } = await serve(seam, meeting(built, 2));

      const results = await Promise.all([environments.client.transformRequest(built), environments.ssr.transformRequest(built)]);

      expect(results.map((result) => probed(result?.code))).toEqual([1, 1]);
    });

    it('is refused in each, where another step rewrote it and left no map', async () => {
      const file = resolve(root, 'src/price.ts');
      const { environments } = await serve(seam, banner(file), meeting(file, 2));

      const results = await Promise.allSettled([environments.client.transformRequest(file), environments.ssr.transformRequest(file)]);

      expect(results.map((result) => result.status === 'rejected' && String(result.reason))).toEqual([
        expect.stringContaining(REFUSED),
        expect.stringContaining(REFUSED),
      ]);
    });
  });

  describe('a build one Vite environment transforms again, because its file changed', () => {
    const change = async ({ environments }: ViteDevServer): Promise<void> => {
      await writeFile(built, BUILT.replace('10', '20'));
      environments.ssr.moduleGraph.onFileChange(built);
    };

    it('is probed once, from the text it has now', async () => {
      const { environments } = await serve(seam, meeting(built, 1));
      await environments.ssr.transformRequest(built);
      await change(server!);

      const again = await environments.ssr.transformRequest(built);

      expect(again?.code).toContain('20');
      expect(probed(again?.code)).toBe(1);
    });

    it('is probed once in both transforms, where the first had not finished', async () => {
      const together = meeting(built, 2);
      const { environments } = await serve(seam, together);
      const first = environments.ssr.transformRequest(built);
      await together.arrived(1);
      await change(server!);

      const results = await Promise.all([first, environments.ssr.transformRequest(built)]);

      expect(results.map((result) => probed(result?.code))).toEqual([1, 1]);
    });
  });
});

describe('a source file saved while a dev server transforms it', () => {
  it.each(['client', 'ssr'] as const)('is probed in both transforms, the later one in `%s`', async (later) => {
    const file = resolve(root, 'src/price.ts');
    const together = meeting(file, 2);
    const { environments } = await serve(app, together);
    const first = environments.client.transformRequest(file);
    await together.arrived(1);
    await writeFile(file, `${SOURCE.replace('10', '20')}export const more = 1;\n`);
    environments[later].moduleGraph.onFileChange(file);

    const results = await Promise.all([first, environments[later].transformRequest(file)]);

    expect(results.map((result) => probed(result?.code))).toEqual([1, 1]);
  });
});

describe('a dev server that probes a build in its `load`', () => {
  it('marks it once where every module is marked as loaded and none is probed', async () => {
    const { environments } = await serve(() => [testSelectionProbes({ root, include, mode: 'loads' }) as Plugin]);

    const code = (await environments.client.transformRequest(built))?.code ?? '';

    expect(code.match(/globalThis\.__VA__\.m\("dist\/price\.js@~/g)).toHaveLength(1);
    expect(probed(code)).toBe(0);
  });

  it('passes it by where a compiler with a map wrote its path another way', async () => {
    const file = resolve(root, 'dist/prix-é.js');
    await writeFile(file, BUILT);
    const compiler: Plugin = {
      name: 'compiler',
      transform: (code, id) => (id === file ? { code: code.replaceAll('é', '\\xE9'), map: { mappings: '' } } : null),
    };
    const { environments } = await serve(app, compiler);

    const code = (await environments.client.transformRequest(file))?.code;

    expect(code).toContain('dist/prix-\\xE9.js@');
    expect(probed(code)).toBe(1);
  });

  it.each([
    ['a plugin of the config', (client: Plugin): Plugin => client],
    ['a plugin made for each environment', (client: Plugin): Plugin => ({ name: 'each', applyToEnvironment: () => client })],
  ])('serves it where a step with a map put another module in its place, from %s', async (_from, given) => {
    const reference = 'export const price = registerClientReference("price");\n';
    const client: Plugin = {
      name: 'use-client',
      transform(_code, id) {
        return id === built && this.environment.name === 'ssr' ? { code: reference, map: { mappings: '' } } : null;
      },
    };
    const { environments } = await serve(app, given(client));

    const page = await environments.client.transformRequest(built);
    const ssr = await environments.ssr.transformRequest(built);

    expect(probed(page?.code)).toBe(1);
    expect(ssr?.code).toContain('registerClientReference');
  });

  it('probes it after the transforms in the environment where another plugin loads it', async () => {
    const loads: Plugin = {
      name: 'loads',
      enforce: 'pre',
      load(id) {
        return id === built && this.environment.name === 'ssr' ? { code: BUILT, map: null } : null;
      },
    };
    const { environments } = await serve(app, loads);

    const client = await environments.client.transformRequest(built);
    const ssr = await environments.ssr.transformRequest(built);

    expect([client, ssr].map((result) => probed(result?.code))).toEqual([1, 1]);
  });

  it('refuses a rewrite with no map of a file that names no map any more, while its earlier text is still transformed', async () => {
    let finish!: () => void;
    let started!: () => void;
    const finished = new Promise<void>((done) => (finish = done));
    const waiting = new Promise<void>((done) => (started = done));
    const hold: Plugin = {
      name: 'hold',
      async transform(code, id) {
        if (id !== built || code.includes('20')) return null;
        started();
        await finished;
        return null;
      },
    };
    const { environments } = await serve(app, banner(built), hold);
    const first = environments.client.transformRequest(built);
    await waiting;
    await writeFile(built, BUILT.replace('10', '20').replace(/\/\/#.*\n/, ''));
    environments.client.moduleGraph.onFileChange(built);

    const later = await environments.client.transformRequest(built).then((result) => result?.code, String);
    finish();

    expect(later).toContain(REFUSED);
    expect(probed((await first)?.code)).toBe(1);
  });
});

describe('a dev server that bundles its modules before it serves them', () => {
  /** The bundle of a page that imports the build, once the server has made one. */
  async function bundled(step: Plugin, first?: (made: ViteDevServer) => Promise<void>): Promise<string> {
    await writeFile(resolve(root, 'src/main.js'), 'import { price } from "../dist/price.js";\nglobalThis.paid = price(3);\n');
    await writeFile(resolve(root, 'index.html'), '<script type="module" src="/src/main.js"></script>');
    server = await createServer({
      root,
      configFile: false,
      logLevel: 'silent',
      plugins: [...app(), step],
      experimental: { bundledDev: true },
      // No port: Vite then takes the next free one, where for `port: 0` it gives up after three taken ones.
      server: { host: '127.0.0.1', ws: false },
      optimizeDeps: { noDiscovery: true },
    });
    await first?.(server);
    await server.listen();
    const { port } = server.httpServer!.address() as AddressInfo;
    const get = async (path: string): Promise<string> => (await fetch(`http://127.0.0.1:${port}${path}`, { headers: { accept: 'text/html' } })).text();
    return vi.waitFor(
      async () => {
        const script = /src="(\/assets\/[^"]+\.js)"/.exec(await get('/'))?.[1];
        expect(script, 'the page names its bundle').toBeDefined();
        return get(script!);
      },
      { timeout: 10_000, interval: 100 },
    );
  }

  it.each([
    ['compiled', (code: string) => `/* compiled */ ${code}`, 1],
    ['put another module in place of', () => 'export const price = () => "reference";\n', 0],
  ])('serves a build another plugin %s', async (_how, rewrite, times) => {
    const code = await bundled({ name: 'step', transform: (text, id) => (id === built ? { code: rewrite(text), map: { mappings: '' } } : null) });

    expect(code).toContain('globalThis.paid');
    expect(code.split('dist/price.js@').length - 1).toBe(times);
  });

  it('probes a build another plugin loads for the bundle, after the server environment loaded it probed', async () => {
    const code = await bundled(
      { name: 'reader', enforce: 'pre', load(id) { return id === built && this.environment.name === 'client' ? { code: BUILT.replace(/\/\/#.*\n/, ''), map: null } : null; } },
      async (made) => expect((await made.environments.ssr.transformRequest(built))?.code).toContain('dist/price.js@'),
    );

    expect(code.split('dist/price.js@').length - 1).toBe(1);
  });

  // The plugin's own hooks: after a failed build the server does not always start another.
  it('probes a build saved without its map comment after a step ahead of the probes failed on it', async () => {
    const plugin = testSelectionProbes({ root, include });
    plugin.configResolved({ command: 'serve', plugins: [] } as never);
    const context = { environment: { name: 'client' } };
    expect(plugin.load.call(context, built)?.code, 'its transform never comes').toContain('dist/price.js@');
    await writeFile(built, SOURCE);
    expect(plugin.load.call(context, built)).toBeNull();

    expect(plugin.transform.handler.call(context, SOURCE, built)?.code).toContain('dist/price.js@');
  });
});
