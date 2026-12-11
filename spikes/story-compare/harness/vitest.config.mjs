// The project's own settings, with type tests and coverage off, and the recorder in front when STORY_MODE is set.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { transform } from '../transform.mjs';

const root = process.cwd();
const project = process.env.STORY_PROJECT;
const { STORY_MODE: mode, STORY_PLANT: plant, STORY_TABLES: tables } = process.env;
const SOURCE = { hono: /^src\//, excalidraw: /^(packages\/[^/]+|excalidraw-app)\//, actual: /^packages\/loot-core\/src\// }[project];
const NOT_SOURCE = /\.d\.ts$|\.(test|spec|stories)\.tsx?$|(^|\/)(tests?|__tests__|__mocks__|fixtures|node_modules|test-utils)\//;

const plugin = {
  name: 'story-compare',
  enforce: 'pre',
  transform(code, id) {
    const file = relative(root, id.split('?')[0]);
    if (!SOURCE.test(file) || !/\.tsx?$/.test(file) || NOT_SOURCE.test(file) || id.includes('?raw')) return undefined;
    if (!mode) return undefined;
    const told = transform(code, file);
    if (!told) return undefined;
    if (tables) { mkdirSync(tables, { recursive: true }); writeFileSync(join(tables, `${told.hash}.json`), JSON.stringify({ file, source: code, functions: told.functions })); }
    return { code: told.code, map: told.map };
  },
};

const here = (file) => fileURLToPath(new URL(file, import.meta.url));
// Today's recorder records every file outside node_modules, so a setup file anywhere else would be read as a difference.
const setup = process.env.STORY_TODAY ? [join(root, 'node_modules/story-plant/setup.mjs')] : mode || plant ? [here('./runtime.mjs')] : [];
const common = { globals: true, watch: false, reporters: ['json'], outputFile: process.env.STORY_REPORT, coverage: { enabled: false }, maxWorkers: 4, ...(project === 'excalidraw' ? { minWorkers: 1 } : {}) };
const configs = {
  hono: {
    plugins: [plugin],
    oxc: { jsx: { runtime: 'automatic', importSource: './src/jsx' } },
    test: { ...common, setupFiles: setup, include: ['src/**/*.{spec,test}.{ts,tsx}'], exclude: ['**/node_modules/**', '**/sandbox/**', '**/*.case.test.*'] },
  },
  excalidraw: {
    plugins: [plugin],
    resolve: { conditions: ['excalidraw-source'] },
    test: { ...common, sequence: { hooks: 'parallel' }, setupFiles: [...setup, join(root, 'setupTests.ts')], environment: 'jsdom' },
  },
  // Actual's own loot-core settings: its subpath imports, its grammar loader and its mocks.
  ...(project === 'actual' ? {
    actual: {
      root: join(root, 'packages/loot-core'),
      plugins: [plugin, (await import(join(root, 'packages/vite-plugin-peggy/index.js'))).peggyLoader()],
      ssr: { resolve: { conditions: ['electron', 'module', 'node', 'development'] } },
      resolve: { conditions: ['electron', 'module', 'browser', 'development'] },
      // Vitest 5 keeps transforms on disk by a key that misses this plugin's mode, so a plain run would read recorded code.
      test: { ...common, fsModuleCache: false, setupFiles: [...setup, join(root, 'packages/loot-core/src/mocks/setup.ts')], include: ['src/**/*.test.ts'], exclude: ['src/platform/client/browser-preload/worker-bridge.test.ts', 'src/platform/server/sqlite/index.test.ts', 'src/platform/server/sqlite/storage/*.test.ts', 'src/platform/client/browser-preload/storage-backend.test.ts', 'src/platform/server/fs/index.test.ts', 'src/platform/server/fs/fs.web.test.ts', '**/node_modules/**'] },
    },
  } : {}),
};
let config = configs[project];
if (process.env.STORY_TODAY) {
  // A literal specifier is bundled with the config by some Vitest versions, and the bundle cannot require Node's modules.
  const selection = new URL('../../../packages/sense/dist/test-selection/vitest.js', import.meta.url).href;
  const { withTestSelection } = await import(selection);
  config = withTestSelection(config);
}
export default { root, server: { fs: { strict: false } }, ...config };
