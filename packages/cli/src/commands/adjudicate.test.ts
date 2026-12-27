// compass: variance-authority.report.intent-adjudication
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readClaims } from './adjudicate.js';

describe('a claims file', () => {
  let folder: string;
  beforeEach(() => { folder = mkdtempSync(join(tmpdir(), 'va-claims-')); });
  afterEach(() => { rmSync(folder, { recursive: true, force: true }); });

  it('is refused by the number of the claim that is a list and not an object', async () => {
    const path = join(folder, 'claims.json');
    writeFileSync(path, JSON.stringify([{ root: 'component:Button', reason: 'tighter', maxSubjects: 3 }, ['component:Card']]));
    await expect(readClaims(path)).rejects.toThrow('claim 2 must be an object');
  });
});
