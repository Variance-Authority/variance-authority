import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { ARTIFACT_ROOT, BUILD, RUN_ROOT, reviewed, runMobileCase } from './run-case.mjs';

const { text } = await runMobileCase();

// The run's own files, in the layout `variance run` wrote them, so the paths
// in `run.json` resolve inside `artifacts/`.
await rm(ARTIFACT_ROOT, { recursive: true, force: true });
await mkdir(ARTIFACT_ROOT, { recursive: true });
await cp(join(RUN_ROOT, 'run.json'), join(ARTIFACT_ROOT, 'run.json'));
await cp(join(RUN_ROOT, 'images'), join(ARTIFACT_ROOT, 'images'), { recursive: true });
// The last line names the render cache by its path on this machine.
await writeFile(join(ARTIFACT_ROOT, 'report.txt'), text.replace(/^renders: .*\n/m, ''), 'utf8');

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
