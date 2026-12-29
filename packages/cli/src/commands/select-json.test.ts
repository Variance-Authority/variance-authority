import { describe, expect, it } from 'vitest';
import type { SelectionReason } from '@variance-authority/sense/narrowing';
import { formatSelection, type TestSelection } from './select.js';

/**
 * `variance select --format json`, read by a program deciding what to run.
 *
 * The skip list says what may be left out. A reader holding it also needs why
 * each test stayed in, and why the whole suite did when it did, without
 * parsing the sentences written for a person.
 */

const WHOLE = ['test/alpha.test.ts', 'test/beta.test.ts', 'test/gamma.test.ts', 'test/delta.test.ts'];

const PAD: SelectionReason = { kind: 'region', file: 'src/pad.ts', name: 'pad', path: 'pad', startLine: 1, endLine: 3 };
const TRAIL: SelectionReason = { kind: 'importer', trail: ['src/pad.css', 'src/pad.ts'] };

function json(selection: TestSelection): Record<string, unknown> {
  return JSON.parse(formatSelection(selection, 'json', '/repo')) as Record<string, unknown>;
}

function read(entered: readonly string[], over: Partial<TestSelection> = {}): TestSelection {
  return {
    ground: 'read',
    skip: WHOLE.filter((test) => !entered.includes(test)),
    because: '',
    notes: [],
    at: '/cache/coverage.bin',
    unread: [],
    stale: [],
    ...over,
  };
}

describe('why `--format json` selected each test', () => {
  it('names each reason once and has every selected test point at its own', () => {
    const said = json(
      read(['test/beta.test.ts', 'test/gamma.test.ts'], {
        causes: [
          { test: 'test/beta.test.ts', via: [PAD] },
          { test: 'test/gamma.test.ts', via: [{ ...PAD }, TRAIL] },
        ],
      }),
    );

    expect(said['ground']).toBe('read');
    expect(said['reasons']).toEqual([PAD, TRAIL]);
    expect(said['selected']).toEqual([
      { test: 'test/beta.test.ts', reasons: [0] },
      { test: 'test/gamma.test.ts', reasons: [0, 1] },
    ]);
    expect(said['skip']).toEqual(['test/alpha.test.ts', 'test/delta.test.ts']);
  });

  it('names the recorded tests whose observation was not whole, which run whatever changed', () => {
    const said = json(read([], { causes: [], incomplete: ['test/epsilon.test.ts'] }));

    expect(said['incomplete']).toEqual(['test/epsilon.test.ts']);
    expect(said['selected']).toEqual([]);
    expect(said['reasons']).toEqual([]);
  });

  // A leg leaves in `skip` tests the change reached; it does not run them.
  it('names in no other list a test the selection skips', () => {
    const selection = read(['test/beta.test.ts', 'test/gamma.test.ts'], {
      incomplete: ['test/epsilon.test.ts'],
      causes: [
        { test: 'test/beta.test.ts', via: [PAD] },
        { test: 'test/gamma.test.ts', via: [TRAIL] },
      ],
    });
    const left = { ...selection, skip: [...selection.skip, 'test/gamma.test.ts', 'test/epsilon.test.ts'] };
    const said = json(left);

    expect(said['selected']).toEqual([{ test: 'test/beta.test.ts', reasons: [0] }]);
    expect(said['reasons']).toEqual([PAD]);
    expect(said['incomplete']).toEqual([]);
  });

  it('names the stage that kept the whole suite, and the files that moved what it rests on', () => {
    const said = json(read(WHOLE, { ground: 'before', widened: 'the suite unit rests on test/setup.ts', rests: ['test/setup.ts'] }));

    expect(said).toMatchObject({ ground: 'before', rests: ['test/setup.ts'], skip: [] });
    expect(said).not.toHaveProperty('selected');
    expect(said).not.toHaveProperty('reasons');
  });

  it('says which reading could not be made when there is no record to select from', () => {
    const said = json(read(WHOLE, { ground: 'no-journal', widened: 'no execution journal at /cache/coverage.bin' }));

    expect(said).toMatchObject({ ground: 'no-journal', skip: [], widened: 'no execution journal at /cache/coverage.bin' });
    expect(said).not.toHaveProperty('selected');
  });
});
