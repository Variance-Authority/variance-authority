/// <depends path="../../native/src/nearest-directory-cases.json" />
// compass: variance-authority.reach
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { nearestDirectory } from './nearest-directory.js';

const CASES = JSON.parse(readFileSync(new URL('../../native/src/nearest-directory-cases.json', import.meta.url), 'utf8')) as readonly { readonly directories: readonly string[]; readonly path: string; readonly nearest: string | null }[];

describe('the directory nearest above a file', () => {
  it.each(CASES)('is $nearest for $path under $directories, as the addon answers', ({ directories, path, nearest }) => {
    expect(nearestDirectory(directories)(path) ?? null).toBe(nearest);
  });

  it('is the root by the name it was given, `.` or nothing', () => {
    expect(nearestDirectory(['.', 'packages/a'])('tools/x.ts')).toBe('.');
  });
});
