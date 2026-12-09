import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ran } from './forge.js';

describe('a forge CLI that did not answer', () => {
  const root = mkdtempSync(join(tmpdir(), 'va-forge-'));

  it('says how long it waited when the CLI outlived its timeout', () => {
    expect(ran('sh', ['-c', 'sleep 5'], root, process.env, 100)).toEqual({ failed: 'timed out after 0.1 s' });
  });

  it('names the exit and the first line the CLI wrote to stderr', () => {
    expect(ran('sh', ['-c', 'printf "\\n  HTTP 401: Bad credentials\\nTry gh auth login\\n" >&2; exit 4'], root)).toEqual({ failed: 'failed (exit 4): HTTP 401: Bad credentials' });
  });

  it('names the exit alone when the CLI wrote nothing to stderr', () => {
    expect(ran('sh', ['-c', 'exit 1'], root)).toEqual({ failed: 'failed (exit 1)' });
  });
});
