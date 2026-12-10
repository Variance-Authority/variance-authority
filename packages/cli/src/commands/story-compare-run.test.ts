import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Comparison, Only, Side, StoryEntry } from '@variance-authority/sense/story';
import { parseArgs } from '../parse.js';
import { formatStory, story } from './story.js';

const FILE = 'src/pay.test.ts';

/** What the run wrote, and what the comparison says of each case, set by each test. */
let written: StoryEntry[] = [];
let answers: Record<string, Partial<Comparison>> = {};

const entry = (name: string, label: string, at = 0, stopped = false): StoryEntry =>
  ({ path: `/stories/${name}.${label}.${at}.story`, file: FILE, name, visits: 2, written: 100 - at, label, stopped });
const both = (name: string): StoryEntry[] => [entry(name, 'head'), entry(name, 'base')];
const rate = (side: string, value: number): Only => ({ sides: [side], places: [], said: [`handed rate=${value}`] });

// Cut at the reader, as in story-cases.test.ts: the stories and each case's comparison are the lists above.
vi.mock('@variance-authority/sense/story', async (original) => ({
  ...(await original<typeof import('@variance-authority/sense/story')>()),
  listStories: () => written,
  compareReadings: (_root: string, sides: readonly Side[]): Comparison => {
    const { file, name } = sides[0]!.readings[0]!;
    return {
      file, name,
      sides: sides.map((side) => ({ name: side.name, readings: side.readings.length, stopped: side.readings.filter((reading) => reading.stopped === true).length })),
      only: [], orders: [], unsteady: { places: 0, said: 0, order: 0 }, leftOut: [], incomplete: 0,
      single: sides.some((side) => side.readings.length < 2),
      ...answers[name],
    };
  },
}));

const root = await mkdtemp(join(tmpdir(), 'variance-story-run-'));
const ask = (...argv: string[]) => story(parseArgs(['story', '--compare', 'head,base', ...argv, '--root', root]) as Parameters<typeof story>[0]);
const text = async (...argv: string[]) => formatStory(await ask(...argv), 'text');
const json = async () => JSON.parse(formatStory(await ask(), 'json')).run;

beforeEach(() => {
  written = [...both('charges'), ...both('refunds'), ...both('lists')];
  answers = {};
});

describe('two labels compared with no case named', () => {
  it('counts every case, and makes one entry of the cases whose first difference is the same', async () => {
    answers = {
      charges: { only: [rate('head', 2), rate('base', 1)] },
      refunds: { only: [{ ...rate('head', 2), said: ['handed rate=2', 'handed total=9'] }, rate('base', 1)] },
    };

    expect(await text()).toBe(`${[
      'compare  3 cases with a reading under head and base',
      '  2 parted, nothing separates 1, cannot tell 0',
      '  one reading on a side in 3 cases: what differs there may be a run that went another way, not the side',
      '',
      '  2 cases, none threw',
      '    only under head: said » handed rate=2',
      '    only under base: said » handed rate=1',
      `    variance story --file ${FILE} --name charges --compare head,base`,
    ].join('\n')}\n`);
  });

  it('says what one side holds against the first difference only when every case of the entry holds it', async () => {
    answers = {
      charges: { only: [rate('head', 2), rate('base', 1)] },
      refunds: { only: [rate('head', 2), rate('base', 5)] },
    };

    const [group] = (await json()).entries;
    expect(group).toMatchObject({ cases: 2, first: { sides: ['head'], said: 'handed rate=2' } });
    expect(group).not.toHaveProperty('against');
  });

  it('says how many cases of an entry threw on each side', async () => {
    written = [...both('charges'), entry('refunds', 'head', 0, true), entry('refunds', 'base')];
    answers = { charges: { only: [rate('head', 2)] }, refunds: { only: [rate('head', 2)] } };

    expect(await text()).toContain('  2 cases, 1 threw under head and 0 under base\n');
    expect((await json()).entries[0].threw).toEqual({ head: 1, base: 0 });
  });

  it('says how many cases of an entry have an incomplete story, since what one side lacks may only be lost', async () => {
    answers = { charges: { only: [rate('head', 2)], incomplete: 1 }, refunds: { only: [rate('head', 2)] } };

    expect(await text()).toContain('    1 of them has an incomplete story: what one side lacks may be in the part not recorded\n');
    expect((await json()).entries[0]).toMatchObject({ cases: 2, incomplete: 1 });
  });

  it('does not say none threw of a case whose end was not seen', async () => {
    const { stopped: _, ...unseen } = entry('refunds', 'head');
    written = [...both('charges'), unseen, entry('refunds', 'base')];
    answers = { charges: { only: [rate('head', 2)] }, refunds: { only: [rate('head', 2)] } };

    expect(await text()).toContain('  2 cases, none seen to throw, the end of 1 not seen\n');
    expect((await json()).entries[0]).toMatchObject({ threw: { head: 0, base: 0 }, endNotSeen: 1 });
  });

  it('lists the entry with the most cases first', async () => {
    written = [...written, ...both('voids')];
    answers = { charges: { only: [rate('head', 9)] }, refunds: { only: [rate('head', 2)] }, voids: { only: [rate('head', 2)] } };

    expect((await json()).entries.map((group: { cases: number }) => group.cases)).toEqual([2, 1]);
  });

  it('cannot tell a case nothing separates when a file was left out or a story is incomplete, and says which', async () => {
    answers = { charges: { leftOut: ['src/rate.ts'] }, refunds: { incomplete: 1 }, lists: { leftOut: ['src/rate.ts'], only: [rate('head', 2)] } };

    expect(await text()).toContain([
      '  cannot tell, because nothing separates the sides in what was compared:',
      '    1 case left out src/rate.ts, run at a text whose regions the record cannot name',
      '    1 case has an incomplete story',
      '',
    ].join('\n'));
    expect(await json()).toMatchObject({ parted: 1, same: 0, cannotTell: { cases: 2, leftOut: [{ file: 'src/rate.ts', cases: 1 }], incomplete: 1 } });
  });

  it('names the files most cases left out first, and counts the files and entries past the twelfth', async () => {
    const files = Array.from({ length: 13 }, (_, at) => `src/${at}.ts`);
    const parted = files.map((_, at) => `parted ${at}`);
    written = [...written, ...parted.flatMap(both)];
    answers = {
      charges: { leftOut: files }, refunds: { leftOut: ['src/12.ts'] },
      ...Object.fromEntries(parted.map((name, at) => [name, { only: [rate('head', at)] }])),
    };

    expect((await json()).cannotTell.leftOut.slice(0, 2)).toEqual([{ file: 'src/12.ts', cases: 2 }, { file: 'src/0.ts', cases: 1 }]);
    const said = await text();
    expect(said).toContain('    and 1 more file left out; --format json lists them\n');
    expect(said).toContain('  and 1 more entry; --format json lists them, and --file narrows to one test file\n');
  });

  it('makes an entry of the first order the sides hold differently, when neither did anything alone', async () => {
    answers = { charges: { orders: [{ pair: [{ said: 'reserve' }, { said: 'charge' }], before: ['head'], after: ['base'] }] } };

    expect(await text()).toContain('  1 case, none threw\n    » reserve\n      before » charge under head, after it under base\n');
  });

  it('counts a case with one of the labels apart, and leaves a case with neither out', async () => {
    written = [...both('charges'), entry('refunds', 'head'), entry('lists', 'other')];

    expect(await text()).toContain('  not compared, with no reading under base: 1 case\n');
    expect(await json()).toMatchObject({ cases: 1, same: 1, missing: { head: 0, base: 1 } });
  });

  it('counts what differs between readings of one side, and says nothing of noise with two on each', async () => {
    written = ['charges', 'refunds'].flatMap((name) => [...both(name), entry(name, 'head', 1), entry(name, 'base', 1)]);
    answers = { charges: { unsteady: { places: 0, said: 2, order: 0 } }, refunds: { unsteady: { places: 1, said: 1, order: 0 } } };

    const said = await text();
    expect(said).toContain('  left out, because they differ between readings of one side as well: 1 place, 3 lines said\n');
    expect(said).not.toContain('one reading on a side');
  });

  it('refuses labels no case holds together, naming the labels kept', async () => {
    written = [entry('charges', 'head'), entry('refunds', 'other')];

    await expect(ask()).rejects.toThrow('no case has a reading under head and base; the labels kept are head, other');
  });

  it('answers for the run when one case is recorded, and refuses it without both labels', async () => {
    written = both('charges');
    expect(await ask()).toHaveProperty('run.cases', 1);

    written = [entry('charges', 'head')];
    await expect(ask()).rejects.toThrow('no case has a reading under head and base; the labels kept are head');
  });

  it('still opens the one case --name names', async () => {
    expect(await ask('--name', 'charges')).toHaveProperty('comparison');
  });
});
