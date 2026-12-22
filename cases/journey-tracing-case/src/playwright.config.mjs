import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';
import { withTestSelection } from '@variance-authority/playwright-test';

const port = process.env.VA_PORT;
// The case root, not the config's directory: a service started by `webServer`
// runs beside this file, and reads its source from here. Recorded paths are
// relative to the checkout that contains it, on both sides of the wire.
const root = dirname(dirname(fileURLToPath(import.meta.url)));

export default defineConfig(withTestSelection({
  testDir: '.',
  testMatch: process.env.VA_SPECS ?? 'spec/*.spec.mjs',
  // Playwright's guide saves the state in a project the others depend on, which
  // is also another worker.
  ...(process.env.VA_SETUP === '1' && {
    projects: [
      { name: 'setup', testMatch: 'saved-state/first.spec.mjs' },
      { name: 'app', testMatch: 'saved-state/second.spec.mjs', dependencies: ['setup'] },
    ],
  }),
  // The second project is another worker, which hears nothing from the service.
  ...(process.env.VA_SECOND !== undefined && {
    projects: ['first', process.env.VA_SECOND].map((name) => ({
      name,
      testMatch: 'two-projects/quote.spec.mjs',
      use: name === 'address' ? {} : { baseURL: `http://localhost:${port}` },
    })),
  }),
  outputDir: process.env.VA_RESULTS,
  workers: Number(process.env.VA_WORKERS ?? 2),
  fullyParallel: true,
  reporter: [['list']],
  use: {
    // Given here it is every project's, and one of the two is to have none.
    ...(process.env.VA_SECOND !== 'address' && { baseURL: `http://localhost:${port}` }),
    browserName: 'chromium',
  },
  webServer: {
    command: 'node server.mjs',
    url: `http://localhost:${port}`,
    reuseExistingServer: false,
    env: {
      VA_PORT: port,
      VA_ROOT: root,
      VA_TAIL_MS: process.env.VA_TAIL_MS ?? '0',
      // One block, both instruments. Neither value is a path.
      VARIANCE_AUTHORITY_EVENTS: '1',
      VARIANCE_AUTHORITY_JOURNEYS: '1',
      VARIANCE_AUTHORITY_HEAD: 'pricing',
    },
  },
}, {
  // The page is not instrumented, and nothing here pretends it is. Everything
  // this run records was executed in another process — one place to say it,
  // read by the fixtures in every worker and by the fold at the end.
  root,
  heads: ['pricing'],
  coverageFile: process.env.VA_COVERAGE,
  cases: process.env.VA_CASES === '1',
}));
