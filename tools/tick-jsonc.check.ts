/// <depends path="../packages/sense/dist/jsonc-blanked.js" />
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

/**
 * The tick action reads `variance.config.json` with nothing installed, so it
 * carries the CLI's own reading of comments and trailing commas, as built.
 * After `yarn build`, `yarn vitest run --config vitest.checks.config.ts tools/tick-jsonc -u`
 * writes it again.
 */
it('the tick action reads a config as the CLI does', async () => {
  const built = readFileSync(new URL('../packages/sense/dist/jsonc-blanked.js', import.meta.url), 'utf8');
  const code = built.replace(/^\/\/ compass:.*\n|^\/\/# sourceMappingURL=.*\n?/gmu, '');
  await expect(`// Written from packages/sense/src/jsonc-blanked.ts by tools/tick-jsonc.check.ts. Do not edit.\n${code}`)
    .toMatchFileSnapshot('../.github/actions/variance/tick/jsonc-blanked.mjs');
});
