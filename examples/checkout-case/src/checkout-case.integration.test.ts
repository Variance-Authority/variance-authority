/// <depends path="../../../packages/cli/src/bin.ts" />
/// <depends path="../artifacts/change.txt" />
/// <depends path="../artifacts/coordination.txt" />
/// <depends path="../artifacts/execution.txt" />
/// <depends path="../artifacts/orientation.txt" />
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
// @ts-expect-error -- a plain ES module script with no declarations
import { ARTIFACT_ROOT, runCheckoutCase } from '../scripts/run-case.mjs';

/** The run's clock: the index snapshot time, the age of the recorded run, and where the window of `ask concurrent` starts. */
const shape = (text: string) =>
  text
    .replace(/Snapshot \S+ may miss/g, 'Snapshot TIME may miss')
    .replace(/landed [^,.]+ ago/g, 'landed AGO')
    .replace(/Work moved before \S+, [^,]+ ago/g, 'Work moved before TIME, AGO');

it('commits the answer each landing-page terminal shows, as a fresh run prints it', () => {
  const answers: Record<string, string> = runCheckoutCase();
  expect(Object.keys(answers).sort()).toEqual(['change', 'coordination', 'execution', 'orientation']);
  // Coordination asks about the lines the shop plans to change, before it edits them.
  expect(answers.coordination.split('\n')[0]).toBe('$ variance ask concurrent --files src/pricing/apply-discount.ts:21');
  for (const [name, text] of Object.entries(answers)) {
    expect(shape(readFileSync(join(ARTIFACT_ROOT, `${name}.txt`), 'utf8')), name).toBe(shape(text));
  }
}, 120_000);
