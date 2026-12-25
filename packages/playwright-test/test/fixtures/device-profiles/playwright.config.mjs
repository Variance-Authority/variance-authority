import { existsSync } from 'node:fs';
import { defineConfig, devices, webkit } from '@playwright/test';

// One spec on a desktop, a phone held both ways, and a phone of another engine
// where that engine is installed. `{project}` gives each a baseline of its own;
// a run that sets no path is the suite that forgot it.
const baselines = process.env['VARIANCE_AUTHORITY_BASELINES'];
if (baselines === undefined) throw new Error('VARIANCE_AUTHORITY_BASELINES is required');
const path = process.env['BASELINE_PATH'];

export default defineConfig({
  testDir: 'tests',
  workers: 2,
  reporter: [['line']],
  use: { varianceBaselines: baselines, ...(path === undefined ? {} : { varianceBaselinePath: path }) },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'pixel-7', use: { ...devices['Pixel 7'] } },
    { name: 'pixel-7-landscape', use: { ...devices['Pixel 7 landscape'] } },
    ...(existsSync(webkit.executablePath()) ? [{ name: 'iphone-15', use: { ...devices['iPhone 15'] } }] : []),
  ],
});
