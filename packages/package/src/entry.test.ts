import { describe, expect, it } from 'vitest';
import { type ImportTargets, landing } from './entry.js';
import { requested } from './exports.js';

/**
 * Where an import between packages lands, the one rule both usage readers
 * follow: the TypeScript walk and the join over the scan's parses.
 */

/** `@acme/lib` is published with an entry, `@acme/kit` with none, and `@acme/app` is private and declares one. */
const TARGETS: ImportTargets = {
  published: new Set(['@acme/lib', '@acme/kit']),
  unentered: new Set(['@acme/kit']),
  declared: new Set([requested('@acme/lib')]),
};
const OPENED = new Set([requested('@acme/lib')]);

describe('where an import between packages lands', () => {
  it('names a specifier an entry opens, a file past a declared entry, and a file of a package that declares none', () => {
    expect(landing(requested('@acme/lib'), OPENED, TARGETS)).toBe('opened');
    expect(landing(requested('@acme/lib/src/internal'), OPENED, TARGETS)).toBe('deep');
    expect(landing(requested('@acme/kit/src/money'), OPENED, TARGETS)).toBe('byPath');
  });

  it('follows no import into a private package that declares an entry, nor into anything outside the workspace', () => {
    expect(landing(requested('@acme/app/src/screen'), OPENED, TARGETS)).toBeUndefined();
    expect(landing(requested('react'), OPENED, TARGETS)).toBeUndefined();
  });

  it('names an entry the manifest declares and the reading could not follow to a file, and keeps a file past it deep', () => {
    expect(landing(requested('@acme/lib'), new Set(), TARGETS)).toBe('unfollowed');
    expect(landing(requested('@acme/lib/src/internal'), new Set(), TARGETS)).toBe('deep');
  });
});
