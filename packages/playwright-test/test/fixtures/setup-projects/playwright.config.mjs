import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';
import { withTestSelection } from '@variance-authority/playwright-test';

// `main` depends on `auth`, which depends on `seed` and is torn down by `out`;
// `other` depends on nothing. `FIXTURE_SKIP` is the files the selection skips, as JSON.
const skip = new Set(JSON.parse(process.env['FIXTURE_SKIP'] ?? '[]'));

export default defineConfig(
  withTestSelection(
    {
      testDir: 'tests',
      workers: 1,
      reporter: [['line']],
      projects: [
        { name: 'seed', testMatch: 'seed.setup.ts' },
        { name: 'auth', testMatch: 'auth.setup.ts', dependencies: ['seed'], teardown: 'out' },
        { name: 'out', testMatch: 'out.teardown.ts' },
        { name: 'main', testMatch: 'main.spec.ts', dependencies: ['auth'] },
        { name: 'other', testMatch: 'other.spec.ts' },
      ],
    },
    {
      root: fileURLToPath(new URL('.', import.meta.url)),
      cacheRoot: process.env['VARIANCE_AUTHORITY_CACHE'],
      coverageFile: process.env['VARIANCE_AUTHORITY_COVERAGE'],
      selection: async () => ({ whole: skip, skip, notes: [] }),
    },
  ),
);
