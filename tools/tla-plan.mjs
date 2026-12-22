import { readFileSync } from 'node:fs';
import { relative } from 'node:path';
import { explore } from './tla-plan-explorer.mjs';

try {
  for (const [file, expected] of await explore('tla-plan.mjs', process.argv.slice(2))) {
    const name = relative(process.cwd(), file);
    if (!readFileSync(file).equals(expected)) {
      throw new Error(`${name}: cases differ from TLC output; run tools/tla-plan-regenerate.mjs`);
    }
    console.log(`Verified ${name}`);
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
