import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';
import { withTestSelection } from '@variance-authority/playwright-test';

// One worker, so every spec shares the process each start is made in, unless a test asks for more.
const root = fileURLToPath(new URL('.', import.meta.url));
const coverageFile = process.env['VARIANCE_AUTHORITY_COVERAGE'];
const cacheRoot = process.env['VARIANCE_AUTHORITY_CACHE'];
if (coverageFile === undefined || cacheRoot === undefined) {
  throw new Error('VARIANCE_AUTHORITY_COVERAGE and VARIANCE_AUTHORITY_CACHE are required');
}

const config = withTestSelection({
  testDir: 'tests',
  workers: 1,
  reporter: [['line']],
  projects: [
    { name: 'on' },
    { name: 'off', testMatch: 'g-both.spec.ts' },
    { name: 'second', testMatch: ['i-second.spec.ts', 'q-skip-in-hook.spec.ts'] },
  ],
}, { root, cacheRoot, coverageFile });

// The second project's worker is not watched, and still records through the additive helper.
export default defineConfig(config, { projects: [{ name: 'off', use: { varianceExecution: false } }] });
