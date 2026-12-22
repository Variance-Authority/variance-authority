import { writeFileSync } from 'node:fs';
import { relative } from 'node:path';
import { explore } from './tla-plan-explorer.mjs';

try {
  for (const [file, expected] of explore('tla-plan-regenerate.mjs', process.argv.slice(2)).snapshots) {
    writeFileSync(file, expected);
    console.log(`Wrote ${relative(process.cwd(), file)}`);
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
