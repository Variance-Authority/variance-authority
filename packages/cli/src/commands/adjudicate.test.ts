import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readClaims } from './adjudicate.js';

let root = '';

beforeEach(() => void (root = mkdtempSync(join(tmpdir(), 'variance-claims-'))));
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('a file of claims', () => {
  it('names a claim written as a list as no object, not as one without a root', async () => {
    const path = join(root, 'claims.json');
    writeFileSync(path, '[["component:Button", "why"]]');
    await expect(readClaims(path)).rejects.toThrow(`${path} claim 1 must be an object`);
  });
});
