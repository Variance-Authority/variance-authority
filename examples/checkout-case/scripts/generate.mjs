// Regenerates artifacts/*.txt from a fresh run of the checkout case.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ARTIFACT_ROOT, runCheckoutCase } from './run-case.mjs';

mkdirSync(ARTIFACT_ROOT, { recursive: true });
for (const [name, text] of Object.entries(runCheckoutCase())) {
  writeFileSync(join(ARTIFACT_ROOT, `${name}.txt`), text);
  process.stdout.write(`--- ${name}\n${text}`);
}
