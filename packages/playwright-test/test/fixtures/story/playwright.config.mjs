import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';
import { withTestSelection } from '@variance-authority/playwright-test';

const root = fileURLToPath(new URL('.', import.meta.url));
const coverageFile = process.env['VARIANCE_AUTHORITY_COVERAGE'];
const cacheRoot = process.env['VARIANCE_AUTHORITY_CACHE'];
if (coverageFile === undefined || cacheRoot === undefined) {
  throw new Error('VARIANCE_AUTHORITY_COVERAGE and VARIANCE_AUTHORITY_CACHE are required');
}

// The specs of the runs that are read apart from the others, each run only when the test that reads it asks for it.
const apart = ['retried', 'ends', 'windows'];
const asked = apart.find((name) => process.env[`FIXTURE_${name.toUpperCase()}`] !== undefined);
const spec =
  asked === undefined
    ? { testIgnore: apart.map((name) => `**/${name}.spec.ts`) }
    : { testMatch: [`**/${asked}.spec.ts`] };

export default defineConfig(
  withTestSelection({ testDir: 'tests', workers: 1, reporter: [['line']], ...spec }, { root, cacheRoot, coverageFile }),
);
