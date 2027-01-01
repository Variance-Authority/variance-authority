/// <depends path="../packages/sense/src/jsonc-blanked.ts" />
import { readFileSync } from 'node:fs';
import { transformSync } from 'esbuild';
import { expect, it } from 'vitest';

/**
 * The tick action reads `variance.config.json` with nothing installed, so it
 * carries the CLI's own reading of comments and trailing commas, written from it.
 * `yarn vitest run --config vitest.checks.config.ts tools/tick-jsonc -u` writes it again.
 */
it('the tick action reads a config as the CLI does', async () => {
  const source = readFileSync(new URL('../packages/sense/src/jsonc-blanked.ts', import.meta.url), 'utf8');
  const { code } = transformSync(source, { loader: 'ts', format: 'esm', target: 'node20' });
  await expect(`// Written from packages/sense/src/jsonc-blanked.ts by tools/tick-jsonc.check.ts. Do not edit.\n${code}`)
    .toMatchFileSnapshot('../.github/actions/variance/tick/jsonc-blanked.mjs');
});
