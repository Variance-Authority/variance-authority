import type { JourneyPart, TestGroups } from '@variance-authority/sense/journeys';
import { describe, expect, it } from 'vitest';
import { formatTestGroups } from './test-groups-format.js';

const fn = (file: string, line: number, end: number, name: string) => ({ kind: 'function', file, line, end, function: name });
const part = (regions: number, ...named: JourneyPart['named']): JourneyPart => ({ regions, places: named.length, named });

const ask = (file: string) => `ask about ${file}`;

const answer: TestGroups = {
  path: 'cart.test.ts',
  cases: 4,
  tests: 4,
  idle: 0,
  folder: false,
  shared: part(3, fn('src/setup.ts', 1, 9, 'setup')),
  grouped: 3,
  groups: [
    { tests: 2, names: ['adds 3', 'adds 5'], regions: 4, beyond: part(1, fn('src/cart.ts', 1, 9, 'add')), without: part(0) },
    { tests: 1, names: ['opens'], regions: 3, beyond: part(0), without: part(0) },
    { tests: 1, names: ['is empty'], regions: 2, beyond: part(0), without: part(1, { kind: 'branch', file: 'src/setup.ts', line: 3, end: 4, function: 'setup' }) },
  ],
  declared: 0,
  files: [],
};

describe('the tests of a file, grouped, as text', () => {
  it('tells the shared part once, then each group by where it parts, and says what was not compared', () => {
    expect(formatTestGroups(answer, ask).split('\n')).toEqual([
      'cart.test.ts: 4 tests in 3 groups. The tests of a group ran exactly the same regions.',
      'Inputs and assertions were not compared: a group of several is a candidate for one parameterised test, not a set of duplicates.',
      '',
      'Shared part, run by more than half of the tests (3 regions):',
      '  src/setup.ts:1-9  function setup',
      '',
      '2 tests, 4 regions each:',
      '  adds 3',
      '  adds 5',
      'beyond the shared part (1 region):',
      '  src/cart.ts:1-9  function add',
      '',
      '1 test, 3 regions:',
      '  opens',
      'runs the shared part and nothing else',
      '',
      '1 test, 2 regions:',
      '  is empty',
      'does not run, of the shared part (1 region):',
      '  src/setup.ts:3-4  branch in setup',
    ]);
  });

  it('counts the names, places, groups and idle tests it does not list', () => {
    const [first] = answer.groups;
    const long = { ...answer, tests: 100, idle: 1, grouped: 81, shared: part(0), groups: [{ ...first!, tests: 20, beyond: { ...first!.beyond, places: 7 } }] };
    expect(formatTestGroups(long, ask).split('\n').slice(3)).toEqual([
      'Shared part: no region was run by more than half of the 99 that ran recorded code.',
      '',
      '20 tests, 4 regions each:',
      '  adds 3',
      '  adds 5',
      '  and 18 more',
      'beyond the shared part (1 region):',
      '  src/cart.ts:1-9  function add',
      '  and 6 more',
      '',
      'and 80 more groups',
      '',
      '1 test ran no recorded region, and is in no group.',
    ]);
  });

  it('counts the groups and the shared part over the tests that ran recorded code', () => {
    const [first] = answer.groups;
    const lines = formatTestGroups({ ...answer, tests: 9, idle: 7, grouped: 1, groups: [first!] }, ask).split('\n');
    expect(lines[0]).toBe('cart.test.ts: 9 tests, 2 of which ran recorded code, in 1 group. The tests of a group ran exactly the same regions.');
    expect(lines[3]).toBe('Shared part, run by more than half of the 2 that ran recorded code (3 regions):');
  });

  it('says a file whose tests ran nothing recorded has no group', () => {
    expect(formatTestGroups({ ...answer, path: 'idle.test.ts', tests: 2, idle: 2, shared: part(0), grouped: 0, groups: [] }, ask))
      .toBe('idle.test.ts: 2 tests, and none ran a recorded region.');
  });

  it('answers a folder by file and names the file to ask next', () => {
    const files = [{ file: 't/b.test.ts', tests: 3, groups: 1, largest: 3 }, { file: 't/a.test.ts', tests: 1, groups: 1, largest: 1 }];
    expect(formatTestGroups({ ...answer, path: 't', folder: true, tests: 9, idle: 2, declared: 5, files, groups: [], grouped: 0 }, ask).split('\n')).toEqual([
      't: 9 tests in 5 test files, the file with the largest group first. The tests of a group ran exactly the same regions; inputs and assertions were not compared.',
      '  t/b.test.ts  3 tests, 1 group, largest 3',
      '  t/a.test.ts  1 test, 1 group, largest 1',
      '  and 3 more',
      '2 tests ran no recorded region, and are in no group.',
      '',
      'Next: ask about t/b.test.ts',
    ]);
  });

  it('names no file to ask next when no two tests of a file ran the same regions', () => {
    const files = [{ file: 't/a.test.ts', tests: 2, groups: 2, largest: 1 }];
    expect(formatTestGroups({ ...answer, path: 't', folder: true, tests: 2, declared: 1, files, groups: [], grouped: 0 }, ask)).not.toContain('Next:');
  });
});
