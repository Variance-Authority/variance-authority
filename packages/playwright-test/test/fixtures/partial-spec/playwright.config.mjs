import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';
import { withTestSelection } from '@variance-authority/playwright-test';

// One worker at a time, so the order the tests run in is the order they stop in.
const root = fileURLToPath(new URL('.', import.meta.url));
const coverageFile = process.env['VARIANCE_AUTHORITY_COVERAGE'];
const cacheRoot = process.env['VARIANCE_AUTHORITY_CACHE'];
if (coverageFile === undefined || cacheRoot === undefined) {
  throw new Error('VARIANCE_AUTHORITY_COVERAGE and VARIANCE_AUTHORITY_CACHE are required');
}

// Two projects under one filter when the environment asks for them, one with no name otherwise.
const projects = process.env['FIXTURE_PROJECTS'] === undefined
  ? {}
  : { grepInvert: /@quarantine/, projects: [{ name: 'desktop' }, { name: 'mobile' }] };

export default defineConfig(
  withTestSelection({ testDir: 'tests', workers: 1, reporter: [['line']], ...projects }, { root, cacheRoot, coverageFile }),
);
