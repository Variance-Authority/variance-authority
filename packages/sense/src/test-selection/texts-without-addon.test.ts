// compass: variance-authority.reach
import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { keepText } from './kept-texts.js';
import { placeInTexts } from './placed.js';
import { diffTextPairs } from './text-diff.js';

vi.mock('../addon.js', () => ({ native: () => undefined, nativeRefusal: () => 'scan.node: not found' }));

describe('recorded texts with no addon', () => {
  it('keeps no text, and reports that it kept none', async () => {
    const top = mkdtempSync(join(tmpdir(), 'texts-without-addon-'));

    expect(await keepText(top, 'digest', 'text')).toBe(false);
    expect(readdirSync(top)).toEqual([]);
  });

  it('refuses to place a file, naming why the addon did not load', () => {
    expect(() => placeInTexts('snapshot', '.', new Map([['a.ts', 'text']])))
      .toThrow('the text at a recording is read by the native addon, which scan.node: not found');
  });

  it('refuses to compare two texts, naming why the addon did not load', () => {
    expect(() => diffTextPairs([['before', 'after']]))
      .toThrow('two texts are compared by the native addon, which scan.node: not found');
  });
});
