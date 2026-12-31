import { writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { declaration, unlinked } from './tla-plan-declaration.mjs';
import { explore } from './tla-plan-explorer.mjs';

try {
  const { values, positionals } = parseArgs({ options: { java: { type: 'string' } }, allowPositionals: true });
  if (!values.java || positionals.length === 0) {
    throw new Error('Usage: node tools/tla-plan-regenerate.mjs --java <command> <declaration.json>...');
  }
  const java = /[/\\]/.test(values.java) ? resolve(values.java) : values.java;
  const plans = positionals.map(declaration);
  for (const line of unlinked(plans.map((plan) => plan.promises))) console.warn(line);
  for (const [file, expected] of (await explore(java, plans, availableParallelism())).snapshots) {
    writeFileSync(file, expected);
    console.log(`Wrote ${relative(process.cwd(), file)}`);
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
