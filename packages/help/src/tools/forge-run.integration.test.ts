import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { failure, ran } from './forge-run.js';

describe('a forge CLI that did not answer', () => {
  const root = mkdtempSync(join(tmpdir(), 'va-forge-'));

  it('says how long it waited when the CLI outlived its timeout', () => {
    // `execFileSync` stops a CLI that outlives its timeout and throws with `ETIMEDOUT`; 30 s is too long to wait for in a case.
    expect(failure(Object.assign(new Error('spawnSync gh ETIMEDOUT'), { code: 'ETIMEDOUT', status: null, stderr: '' }))).toEqual({ failed: 'timed out after 30 s' });
  });

  it('names the exit and the first line the CLI wrote to stderr', () => {
    expect(ran('sh', ['-c', 'printf "\\n  HTTP 401: Bad credentials\\nTry gh auth login\\n" >&2; exit 4'], root, process.env)).toEqual({ failed: 'failed (exit 4): HTTP 401: Bad credentials' });
  });

  it('names the exit alone when the CLI wrote nothing to stderr', () => {
    expect(ran('sh', ['-c', 'exit 1'], root, process.env)).toEqual({ failed: 'failed (exit 1)' });
  });

  it('says it is missing when the CLI is not installed', () => {
    expect(ran('va-no-such-cli', [], root, process.env)).toEqual({ missing: true });
  });
});
