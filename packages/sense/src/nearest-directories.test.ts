// compass: variance-authority.reach.relations
import { describe, expect, it } from 'vitest';
import { nearestDirectories } from './code-map.js';

/** The directory each of `paths` is under, through the strings a record stores them in. */
function under(directories: readonly string[], paths: readonly string[]): readonly (string | undefined)[] {
  const held = paths.map((path) => Buffer.from(path));
  const offsets = Uint32Array.from([0, ...held.map((_, at) => held.slice(0, at + 1).reduce((sum, { length }) => sum + length, 0))]);
  return [...nearestDirectories(directories, { blob: Buffer.concat(held), offsets }, Uint32Array.from(paths, (_, at) => at))].map((at) => directories[at]);
}

describe('the directory a path is under', () => {
  it('is the nearest one above it, told by whole names', () => {
    expect(under(['', 'packages/a', 'packages/a/src/b'], ['packages/a/src/b/x.ts', 'packages/a/src/x.ts', 'packages/a/src/b', 'packages/ab/é.ts', 'x.ts'])).toEqual(['packages/a/src/b', 'packages/a', 'packages/a', '', '']);
  });

  it('is none where no directory holds it, and the root may be written as a dot', () => {
    expect(under(['packages/a'], ['tools/x.ts', 'x.ts'])).toEqual([undefined, undefined]);
    expect(under(['packages/a', '.'], ['tools/x.ts'])).toEqual(['.']);
  });

  it('refuses a path the strings do not hold', () => {
    expect(() => nearestDirectories([''], { blob: new Uint8Array(), offsets: Uint32Array.of(0) }, Uint32Array.of(3))).toThrow('the strings hold no string 3');
  });
});
