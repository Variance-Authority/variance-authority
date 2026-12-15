import { describe, expect, it } from 'vitest';
import { placedIn, unchecked } from './protection-runs.js';

describe('unchecked', () => {
  it('puts the pragma on a line of its own in front of a TypeScript text, whatever its extension', () => {
    for (const path of ['/r/a.ts', '/r/a.tsx', '/r/a.mts', '/r/a.cts']) {
      expect(unchecked(path, 'export const a: number = 1;\n')).toBe('// @ts-nocheck\nexport const a: number = 1;\n');
    }
  });

  it('puts it after a hashbang, which must stay first', () => {
    expect(unchecked('/r/bin.ts', '#!/usr/bin/env node\nrun();\n')).toBe('#!/usr/bin/env node\n// @ts-nocheck\nrun();\n');
  });

  it('leaves a JavaScript text and a hashbang alone as they are', () => {
    expect(unchecked('/r/a.js', 'run();\n')).toBe('run();\n');
    expect(unchecked('/r/bin.ts', '#!/usr/bin/env node')).toBe('#!/usr/bin/env node');
  });
});

describe('placedIn', () => {
  const files = { '/r/src/a.ts': 'one\ntwo\n', '/r/bin.ts': '#!/usr/bin/env node\nrun();\n', '/r/src/b.js': 'one\n' };
  const placed = placedIn(files, '/r');

  it('moves a stop in a served TypeScript text back over the line the pragma took', () => {
    expect(placed({ at: 'src/a.ts:3' })).toEqual({ at: 'src/a.ts:2' });
    expect(placed({ at: 'bin.ts:3' })).toEqual({ at: 'bin.ts:2' });
    expect(placed({ at: 'bin.ts:1' })).toEqual({ at: 'bin.ts:1' });
  });

  it('leaves a stop in a file the run did not serve, or served as written, where it is', () => {
    expect(placed({ at: 'test/a.test.ts:7' })).toEqual({ at: 'test/a.test.ts:7' });
    expect(placed({ at: 'src/b.js:4' })).toEqual({ at: 'src/b.js:4' });
    expect(placed('timedOut')).toBe('timedOut');
    expect(placed(undefined)).toBeUndefined();
  });
});
