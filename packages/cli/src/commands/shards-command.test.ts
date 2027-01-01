import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { updateSourceIndex } from '@variance-authority/sense/published';
import { kept } from '@variance-authority/sense/suites';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { writeTestCoverage } from '@variance-authority/sense/coverage';
import { parseArgs } from '../parse.js';
import { git } from './mainline-fixture.js';
import { selectSuite } from './select-command.js';
import { DEV } from './select-tested.fixture.js';
import { shardsOutput } from './shards-command.js';
import * as timing from './suite-times.js';

async function unrecordedQueue() {
  const root = mkdtempSync(join(tmpdir(), 'va-shards-unrecorded-'));
  await git(root, 'init', '--quiet', '--initial-branch=main');
  mkdirSync(join(root, 'src'));
  writeFileSync(join(root, 'src/changed.ts'), 'export const changed = 1;\n');
  writeFileSync(join(root, 'unrecorded.test.ts'), "import './src/changed';\nit('runs', () => {});\n");
  await git(root, 'add', '-A');
  await git(root, ...DEV, 'commit', '--quiet', '-m', 'queue');
  const since = await git(root, 'rev-parse', 'HEAD');
  writeFileSync(join(root, 'src/changed.ts'), 'export const changed = 2;\n');
  return { root, since, ranAt: 'f'.repeat(40), hand: join(root, 'reading.json') };
}

describe('variance shards', () => {
  beforeEach(() => {
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-shards-cache-')));
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('counts the shards from the record every shard places its files by', async () => {
    const root = mkdtempSync(join(tmpdir(), 'va-shards-'));
    await writeTestCoverage(testCoverageFile(root), {
      version: 3,
      instrumentation: 'fixture',
      commit: 'a'.repeat(40),
      tests: ['a', 'b', 'c', 'd'].map((name) => ({ file: `${name}.test.ts`, complete: true, preconditions: [], duration: 60_000 })),
      modules: [],
    });

    const answer = JSON.parse(await shardsOutput({ cwd: root, setup: 10_000, format: 'json' }));

    expect(answer).toMatchObject({ shards: 4, matrix: ['1/4', '2/4', '3/4', '4/4'], why: 'slowest group', wall: 70_000 });
  });

  it('plans the soonest count for a budget the setup alone takes, and names the setup, never a file', async () => {
    const root = mkdtempSync(join(tmpdir(), 'va-shards-setup-'));
    await writeTestCoverage(testCoverageFile(root), {
      version: 3,
      instrumentation: 'fixture',
      commit: 'a'.repeat(40),
      tests: ['a', 'b', 'c', 'd'].map((name) => ({ file: `${name}.test.ts`, complete: true, preconditions: [], duration: 60_000 })),
      modules: [],
    });

    const answer = JSON.parse(await shardsOutput({ cwd: root, setup: 20_000, budget: 5_000, format: 'json' }));
    const text = await shardsOutput({ cwd: root, setup: 20_000, budget: 5_000, format: 'text' });

    expect(answer).toMatchObject({ shards: 4, why: 'setup over budget', setup: 20_000, budget: 5_000, wall: 80_000 });
    expect(answer).not.toHaveProperty('slowest');
    expect(text.split('\n')[2]).toBe('The 5.0 s budget is out of reach: each shard spends 20.0 s of setup alone before its first test.');
  });

  it('answers one shard with nothing recorded, and names the flag that sets the count', async () => {
    const root = mkdtempSync(join(tmpdir(), 'va-shards-bare-'));

    expect(await shardsOutput({ cwd: root, setup: 30_000, format: 'text' })).toBe(
      `1 shard: nothing is recorded there (${testCoverageFile(root)}). \`--unrecorded <n>\` sets the count until the suite is recorded.\n`,
    );
    expect(await shardsOutput({ cwd: root, setup: 30_000, unrecorded: 2, format: 'text' }))
      .toBe(`2 shards, as --unrecorded says: nothing is recorded there (${testCoverageFile(root)}).\n`);
  });

  it.each([{ from: 0, to: 2 }, { from: 3, to: Number.MAX_SAFE_INTEGER }])(
    'hands a runnable reading of an unrecorded queue to shards with leg $from-$to',
    async (atDistance) => {
      const { root, since, ranAt, hand } = await unrecordedQueue();
      const plan = JSON.parse(await shardsOutput({
        cwd: root, since, ranAt, hand, atDistance, unrecorded: 2, format: 'json',
      }));

      expect(plan).toMatchObject({ by: 'unrecorded', matrix: ['1/2', '2/2'] });
      const selection = await selectSuite({ root, since, ranAt, atDistance, reading: hand, beneath: true });
      expect(kept(selection, ['unrecorded.test.ts'])).toEqual(['unrecorded.test.ts']);
      expect(selection.reading.ground).toBe('no-journal');
      expect(selection.read).toBeUndefined();
      expect(selection.handed).toBe(true);
    },
  );
  it.each([false, true])('refuses a queue handoff when the record changes after pricing (had record: %s)', async (held) => {
    const { root, since, ranAt, hand } = await unrecordedQueue();
    expect((await updateSourceIndex(root)).refused).toBeUndefined();
    const publish = (duration: number) => writeTestCoverage(testCoverageFile(root), {
      version: 3, instrumentation: 'fixture', commit: since,
      tests: [{ file: 'a.test.ts', complete: true, preconditions: [], duration }], modules: [],
    });
    if (held) await publish(40);
    const suiteTimes = timing.suiteTimes;
    const replaced = vi.spyOn(timing, 'suiteTimes').mockImplementationOnce(async (request) => {
      const earlier = await suiteTimes(request);
      await publish(900);
      return earlier;
    });

    try {
      await expect(shardsOutput({ cwd: root, since, ranAt, hand, format: 'json' }))
        .rejects.toThrow('placement and selection must read the same record');
      expect(existsSync(hand)).toBe(false);
    } finally {
      replaced.mockRestore();
    }
  });

  it('refuses an ordinary handoff when the shard asks for a merge queue decision', async () => {
    const { root, hand } = await unrecordedQueue();
    await shardsOutput({ cwd: root, since: 'main', hand, format: 'json' });

    await expect(selectSuite({ root, since: 'main', ranAt: 'checked', reading: hand }))
      .rejects.toThrow("lacks the planner's merge queue decision");
  });

  it.each([
    ['no identity', { identity: null }],
    ['no answer', { reading: null }],
    ['no skip list', { reading: { notes: [], because: 'missing skip' } }],
    ['a reversed range', { reading: { skip: [], notes: [], because: 'invalid range', leg: { from: 3, to: 2 } } }],
    ['no whole set', { whole: null }],
  ])('refuses a queue handoff with %s', async (_title, invalid) => {
    const { root, since, ranAt, hand } = await unrecordedQueue();
    await shardsOutput({ cwd: root, since, ranAt, hand, format: 'json' });
    const data = JSON.parse(readFileSync(hand, 'utf8'));
    writeFileSync(hand, JSON.stringify({ ...data, queue: { ...data.queue, ...invalid } }));

    await expect(selectSuite({ root, since, ranAt, reading: hand })).rejects.toThrow(`${hand}, is not a reading this build writes`);
  });

  it('refuses a legacy tested handoff without checkout identity', async () => {
    const { root, since, ranAt, hand } = await unrecordedQueue();
    writeFileSync(hand, JSON.stringify({ version: 2, input: { at: root, ground: { kind: 'no-journal' } } }));
    await expect(selectSuite({ root, since, ranAt, reading: hand })).rejects.toThrow('version 2');
  });

  it('hands shards a reading in a folder it makes', async () => {
    const { root, since } = await unrecordedQueue();
    const hand = join(root, 'handed/readings/unit.json');

    await shardsOutput({ cwd: root, since, hand, format: 'json' });

    expect(await selectSuite({ root, since, reading: hand })).toMatchObject({ handed: true });
  });

  it('cannot hand off a tested plan without a readable HEAD', async () => {
    const cwd = mkdtempSync(join(tmpdir(), 'va-shards-no-head-'));
    const hand = join(cwd, 'reading.json');
    await expect(shardsOutput({ cwd, since: 'a'.repeat(40), ranAt: 'b'.repeat(40), hand, format: 'json' }))
      .rejects.toThrow('needs a checkout with a readable HEAD');
  });

  it('needs the queue commit IDs even when the artifact is present', async () => {
    const { root, since, ranAt, hand } = await unrecordedQueue();
    await expect(shardsOutput({ cwd: root, since: 'main', ranAt, hand, format: 'json' }))
      .rejects.toThrow('needs full Git commit IDs');
    await shardsOutput({ cwd: root, since, ranAt, hand, format: 'json' });
    await expect(selectSuite({ root, reading: hand })).rejects.toThrow('needs full Git commit IDs');
  });
});

describe('parsing variance shards', () => {
  it('reads seconds into milliseconds', () => {
    expect(parseArgs(['shards', '--setup', '90', '--budget', '600.5', '--max', '8', '--unrecorded', '0', '--format', 'json']))
      .toEqual({ command: 'shards', setup: 90_000, budget: 600_500, max: 8, unrecorded: 0, format: 'json' });
  });

  it('takes no setup as none given, and refuses only one that is not seconds', () => {
    expect(parseArgs(['shards'])).toEqual({ command: 'shards', format: 'text' });
    expect(() => parseArgs(['shards', '--setup', '1m'])).toThrow(/--setup is .* in seconds, not `1m`/);
  });

  it('takes a budget the setup alone takes, since the answer says why no count meets it', () => {
    expect(parseArgs(['shards', '--setup', '20', '--budget', '5'])).toMatchObject({ setup: 20_000, budget: 5_000 });
    expect(parseArgs(['shards', '--setup', '20', '--budget', '20'])).toMatchObject({ setup: 20_000, budget: 20_000 });
    expect(parseArgs(['shards', '--setup', '20', '--budget', '0'])).toMatchObject({ setup: 20_000, budget: 0 });
    expect(() => parseArgs(['shards', '--setup', '20', '--budget', 'five'])).toThrow(/--budget is .* in seconds, not `five`/);
  });

  it('writes the reading only of a change it was asked to read', () => {
    expect(parseArgs(['shards', '--since', 'main', '--hand', 'unit.json'])).toMatchObject({ since: 'main', hand: 'unit.json' });
    expect(() => parseArgs(['shards', '--hand', 'unit.json'])).toThrow(/`--hand` writes the reading `--since` makes/);
  });

  it('counts a change with or without the files the runner collects', () => {
    expect(parseArgs(['shards', '--setup', '1', '--since', 'origin/main'])).toMatchObject({ since: 'origin/main' });
    expect(parseArgs(['shards', '--setup', '1', '--since', 'origin/main', '--collected', 'files.txt']))
      .toMatchObject({ since: 'origin/main', collected: 'files.txt' });
  });

  it('counts from the selection a merge queue narrows by its tested commit, which needs a base', () => {
    expect(parseArgs(['shards', '--since', 'main', '--ran-at', 'abc123'])).toMatchObject({ since: 'main', ranAt: 'abc123' });
    expect(() => parseArgs(['shards', '--ran-at', 'abc123']))
      .toThrow('`--ran-at` names the pull request a merge queue merged onto `--since`, and no `--since` was passed');
  });

  it('takes --at-distance without --since, which the answer says cuts nothing', () => {
    expect(parseArgs(['shards', '--setup', '1', '--at-distance', '0-2'])).toMatchObject({ atDistance: '0-2' });
  });

  it('takes no --config, because it reads a record and no project', () => {
    expect(() => parseArgs(['shards', '--setup', '1', '--config', 'x.json'])).toThrow(/--config/);
  });
});
