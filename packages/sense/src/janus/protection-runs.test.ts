import { describe, expect, it } from 'vitest';
import { placedBy, unchecked } from './protection-runs.js';

describe('unchecked', () => {
  it('puts the pragma on a line of its own in front of a TypeScript text, whatever its extension', () => {
    for (const path of ['/r/a.ts', '/r/a.tsx', '/r/a.mts', '/r/a.cts']) {
      expect(unchecked(path, 'export const a: number = 1;\n')).toEqual({ text: '// @ts-nocheck\nexport const a: number = 1;\n', gained: 1 });
    }
  });

  it('puts it after a hashbang, which must stay first', () => {
    expect(unchecked('/r/bin.ts', '#!/usr/bin/env node\nrun();\n')).toEqual({ text: '#!/usr/bin/env node\n// @ts-nocheck\nrun();\n', gained: 2 });
  });

  it('turns a `@ts-check` the text holds, which would win as the later directive, into the same pragma, in place', () => {
    expect(unchecked('/r/a.ts', '// @ts-check\nrun();\n')).toEqual({ text: '// @ts-nocheck\n// @ts-nocheck\nrun();\n', gained: 1 });
  });

  it('leaves a JavaScript text and a hashbang alone as they are, gaining no line', () => {
    expect(unchecked('/r/a.js', 'run();\n')).toEqual({ text: 'run();\n' });
    expect(unchecked('/r/bin.ts', '#!/usr/bin/env node')).toEqual({ text: '#!/usr/bin/env node' });
  });
});

describe('placedBy', () => {
  const placed = placedBy(new Map([['src/a.ts', 1], ['bin.ts', 2]]));

  it('moves a stop in a served TypeScript text back over the line the pragma took', () => {
    expect(placed({ at: 'src/a.ts:3' })).toEqual({ at: 'src/a.ts:2' });
    expect(placed({ at: 'bin.ts:3' })).toEqual({ at: 'bin.ts:2' });
    expect(placed({ at: 'bin.ts:1' })).toEqual({ at: 'bin.ts:1' });
  });

  it('leaves a stop in a file that gained no line where it is', () => {
    expect(placed({ at: 'test/a.test.ts:7' })).toEqual({ at: 'test/a.test.ts:7' });
    expect(placed('timedOut')).toBe('timedOut');
    expect(placed(undefined)).toBeUndefined();
  });
});
