// compass: variance-authority.reach.source-index

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, onTestFinished } from 'vitest';
import { withChangedMatches } from './changed-globs.js';

it('refuses to answer when the index the records came from is gone, rather than report no glob', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'changed-globs-'));
  onTestFinished(() => rmSync(directory, { recursive: true, force: true }));

  await expect(withChangedMatches(join(directory, 'source-index'), [], ['src/a.ts'])).rejects.toThrow(
    /could not be asked which globs match the changed files/,
  );
});
