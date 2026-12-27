// compass: variance-authority.reach
import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { digestString } from '../digest.js';
import { diffLines } from '../git-plain.js';
import { newFileDiffs } from '../new-file-diff.js';
import type { CommitRuns } from './commit-runs.js';
import type { TestCoverageView } from './format-view.js';
import { arrivedFrame, frameOf } from './frame.js';
import { testsGovernedBy } from './lookup.js';
import { keepText, keptDigests, keptTexts } from './kept-texts.js';
import { ranOverNamed } from './place-text.js';
import { placeInTexts } from './placed.js';
import { withRanOver } from './ran-over.js';
import { reachOf, stateOf } from './range-state.js';
import { readingLines } from './reading-lines.js';
import { testPlaces } from './test-places.js';
import { diffTextPairs, rebasedChange } from './text-diff.js';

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

  it('refuses to read a change from a recorded text, and to say how a file was read', () => {
    expect(() => rebasedChange('a.ts', 'recorded', 'base', []))
      .toThrow('two texts are compared by the native addon, which scan.node: not found');
    expect(() => readingLines([{ file: 'a.ts', unread: 'parse' }]))
      .toThrow('how a changed file was read is said by the native addon, which scan.node: not found');
  });

  it('refuses to read a patch or a new file, naming why the addon did not load', () => {
    expect(() => diffLines('HEAD')).toThrow('a patch is read as the native addon reads one, which scan.node: not found');
    expect(() => newFileDiffs('.', ['new.ts'])).toThrow("a new file's diff is read by the native addon, which scan.node: not found");
  });

  it('refuses to read or list the kept texts, naming why the addon did not load', () => {
    const why = 'the texts a landing kept are read by the native addon, which scan.node: not found';

    expect(() => keptTexts('.')(digestString('text'))).toThrow(why);
    expect(() => keptDigests('.')()).toThrow(why);
  });

  it('refuses to choose the text a file was recorded from, naming why the addon did not load', () => {
    const cut = { commit: 'recorded', moduleSource: { at: () => 0 }, string: () => digestString('ran') } as unknown as TestCoverageView;

    expect(() => frameOf(cut, ['a.ts'], new Map([['a.ts', [0]]]), () => 'committed', () => 'ran'))
      .toThrow('the text a file was recorded from is chosen by the native addon, which scan.node: not found');
  });

  it('refuses to find the tests a file governs, naming why the addon did not load', () => {
    const declared = { strings: 1, string: () => 'a.ts' } as unknown as TestCoverageView;

    expect(() => testsGovernedBy(declared, ['a.ts']))
      .toThrow('the tests a file governs are found by the native addon, which scan.node: not found');
  });

  it('refuses to read what a change leaves of a file, and that a run was taken over it, naming why the addon did not load', () => {
    const cut = { commit: 'recorded' } as TestCoverageView;

    expect(() => arrivedFrame(cut, ['new.ts'], [], () => undefined))
      .toThrow('the text a change arrives at is read by the native addon, which scan.node: not found');
    expect(() => withRanOver([], new Set(['new.ts'])))
      .toThrow('the reading of a file a run was taken over is made by the native addon, which scan.node: not found');
  });

  it('refuses to say where a test last ran, and whether that run held a text, naming why the addon did not load', () => {
    const runs = { commit: 'recorded', landings: [{ files: ['a.test.ts'] }] } as unknown as CommitRuns;

    expect(() => testPlaces({ commit: 'recorded', runs, tests: ['a.test.ts'] }))
      .toThrow('where a test last ran is read by the native addon, which scan.node: not found');
    expect(() => ranOverNamed(null, [], () => undefined, []))
      .toThrow('whether a run held a text is said by the native addon, which scan.node: not found');
  });

  it('refuses to answer how far cases got, naming why the addon did not load', () => {
    const why = 'reading how far cases got requires the Sense native addon: scan.node: not found';

    expect(() => reachOf({ tests: [] })).toThrow(why);
    expect(() => stateOf({ tests: [] })).toThrow(why);
  });
});
