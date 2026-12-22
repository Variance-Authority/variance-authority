import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, onTestFinished } from 'vitest';
import { caseSectionsAt } from '@variance-authority/sense/cases';
import { commitRunsFile } from '@variance-authority/sense/commit-runs';
import { readTestCoverage, recordDigestAt, writeTestCoverage } from '@variance-authority/sense/coverage';
import { distinct, replays } from '../../../../tools/tla-replay.js';
import cases from './__fixtures__/shard-fold.cases.json' with { type: 'json' };
import { landJourneys } from './land.js';
import { shardOf } from './shard.fixture.js';

const digests = new Map([
  ['one', `sha256:${'1'.repeat(64)}`],
  ['two', `sha256:${'2'.repeat(64)}`],
  ['held', `sha256:${'3'.repeat(64)}`],
]);
const names = new Map([...digests].map(([name, digest]) => [digest, name]));
const record = (name: string) => digests.get(name) ?? name;
const story = 'story:';
const refusals: Readonly<Record<string, string>> = { 'duplicate-file': 'A test file belongs to one shard' };

/** @spec TLA+ ../../../../tools/tla-test-plans/evidence/ShardFold.tla */
replays('keeps the expected observations after $scenario', cases, async ({ scenario, inputs }) => {
  const home = await realpath(await mkdtemp(join(tmpdir(), 'variance-shard-fold-')));
  onTestFinished(() => rm(home, { recursive: true, force: true }));
  const into = join(home, 'coverage.bin');
  const earlier = join(home, 'earlier.bin');
  await writeTestCoverage(earlier, shardOf(`${story}held`, '0dd'), { base: Buffer.from(`${record('held')} over none`) });
  await landJourneys(home, [earlier], into);
  const runsAt = commitRunsFile(into);
  const destination = recordDigestAt(into);
  const before = await Promise.all([readFile(into), readFile(runsAt)]);
  const shards = await Promise.all(inputs.map(async (input, index) => {
    const path = join(home, `shard-${index + 1}.bin`);
    const snapshot = shardOf(story + input.file, input.commit === 'same' ? 'c0ffee' : 'decaf0');
    await writeTestCoverage(path, snapshot, { base: Buffer.from(`${record(input.read)} over ${record(input.base)}`) });
    return path;
  }));

  const landed = await landJourneys(home, [...shards].reverse(), into).catch((error: Error) => error);
  const [read, over] = Buffer.from(caseSectionsAt(into).base ?? []).toString().split(' over ');
  if (landed instanceof Error) {
    expect(landed.message).toContain(refusals[scenario] ?? 'the sharding was unstable');
    expect(await Promise.all([readFile(into), readFile(runsAt)])).toEqual(before);
  } else {
    expect(landed.commit).toBe('c0ffee');
    expect(over).toBe(destination);
  }
  return {
    status: landed instanceof Error ? 'refused' : 'landed',
    files: distinct((await readTestCoverage(into)).tests.map(({ file }) => file.replace(story, ''))),
    unchecked: landed instanceof Error ? [] : (landed.unchecked ?? []).map((path) => shards.indexOf(path) + 1),
    read: names.get(read!) ?? read!,
  };
});
