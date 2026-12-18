import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { CrossingSets } from './crossing-sets.js';
import { encodeSetExecutionIndex } from './execution-set-format.js';
import { motionModulesOf } from './journey-native.js';

vi.mock('../addon.js', () => ({ native: () => undefined, nativeRefusal: () => 'scan.node: not found' }));

function written(name: string, bytes: Uint8Array): string {
  const file = join(mkdtempSync(join(tmpdir(), 'motion-without-addon-')), name);
  writeFileSync(file, bytes);
  return file;
}

describe('case motion with no addon', () => {
  it('refuses a record in the set spelling, naming why the addon did not load', async () => {
    const file = written(
      'journeys.bin',
      encodeSetExecutionIndex({ tests: [{ id: 'a > a', file: 'test/a.test.ts', name: 'a' }], modules: [], sets: new CrossingSets(1).pool() }),
    );
    await expect(motionModulesOf({ file }, { file })).rejects.toThrow(/did not load: scan\.node: not found/);
  });

  it('leaves a record in another spelling to the caller', async () => {
    const file = written('journeys.json', new TextEncoder().encode('{"tests":[],"modules":[]}'));
    await expect(motionModulesOf({ file }, { file })).resolves.toBeUndefined();
  });
});
