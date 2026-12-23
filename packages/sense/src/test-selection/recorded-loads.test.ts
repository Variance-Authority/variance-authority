import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { writeTestCoverage } from './coverage-snapshot.js';
import { lateLoads } from './recorded-loads.js';

const LATE = 'test/late.test.ts';
const EARLY = 'test/early.test.ts';

/** A module both tests entered, which `loadedBy` had entered before their first case. */
const module = (file: string, loadedBy: readonly string[]) => ({
  file, sourceDigest: 'v1:0', instrumented: true,
  blocks: [{ ordinal: 0, kind: 'module' as const, name: '<module>', path: '', digest: 'v1:0', startLine: 1, endLine: 1, source: true, testFiles: [EARLY, LATE], loadedBy }],
});

it('names every file a test loaded after its first case began, in the order of the record', async () => {
  const root = mkdtempSync(join(tmpdir(), 'va-late-'));
  mkdirSync(join(root, 'src'));
  for (const file of ['first.ts', 'imported.ts', 'second.ts']) writeFileSync(join(root, 'src', file), '');
  const recording = join(root, 'coverage.bin');
  await writeTestCoverage(recording, {
    version: 3, instrumentation: 'fixture-instrumentation',
    tests: [EARLY, LATE].map((file) => ({ file, complete: true, preconditions: [] })),
    // The checkout no longer holds `src/gone.ts`.
    modules: [module('src/first.ts', [EARLY]), module('src/gone.ts', [EARLY]), module('src/imported.ts', [EARLY, LATE]), module('src/second.ts', [EARLY])],
  });

  const late = lateLoads(recording, root, [join(root, EARLY), join(root, LATE), join(root, 'test/unrecorded.test.ts')]);

  expect([...late]).toEqual([[join(root, LATE), [join(root, 'src/first.ts'), join(root, 'src/second.ts')]]]);
});
