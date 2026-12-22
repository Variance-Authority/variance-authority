import { readFileSync, writeFileSync } from 'node:fs';
import { relative } from 'node:path';
import { explore } from './tla-plan-explorer.mjs';

try {
  const { snapshots, policies, values } = explore('tla-plan.mjs', process.argv.slice(2), { 'wrong-cases': { type: 'string' } });
  for (const [file, expected] of snapshots) {
    const name = relative(process.cwd(), file);
    if (!readFileSync(file).equals(expected)) {
      throw new Error(`${name}: cases differ from TLC output; run tools/tla-plan-regenerate.mjs`);
    }
    console.log(`Verified ${name}`);
  }
  if (values['wrong-cases'] !== undefined) writeFileSync(values['wrong-cases'], JSON.stringify(policies));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
