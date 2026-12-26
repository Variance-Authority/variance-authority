import { cp, mkdir, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { ARTIFACT_ROOT, BUILD, RUN_ROOT, reviewed, runMobileCase } from './run-case.mjs';

const { text } = await runMobileCase();

// Only the pictures a page shows; the run's report stays in `.variance/`.
await rm(ARTIFACT_ROOT, { recursive: true, force: true });
const images = join(ARTIFACT_ROOT, 'images');
await mkdir(images, { recursive: true });
for (const name of await readdir(join(RUN_ROOT, 'images'))) {
  if (/\.(before\.webp|after\.png)$/.test(name)) await cp(join(RUN_ROOT, 'images', name), join(images, name));
}

await reviewed(async (url) => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
    await page.goto(`${url}/builds/${BUILD}/subjects/${encodeURIComponent('checkout-pixel-7')}`);
    await page.getByRole('button', { name: 'side by side' }).click();
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: join(ARTIFACT_ROOT, 'tribunal.png') });
  } finally {
    await browser.close();
  }
});

process.stdout.write(text);
