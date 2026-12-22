import { execFileSync } from 'node:child_process';
import { mkdtemp, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { testCoverageFile } from '../test-selection/record-location.js';
import { askedForStories, storyDirectories, storyDirectory } from './directory.js';

/**
 * The reader as it ships: built, because the story format it reads `require`s
 * its neighbours by the names the build gives them.
 */
const { listStories } = (await import('../../dist/story/entries.js')) as typeof import('./entries.js');
const { answerStory } = (await import('../../dist/story/answer.js')) as typeof import('./answer.js');
const { encodeStory, labelOf, readingOf, READINGS, storyWriter } = (await import('../../dist/story/format.cjs')).default as typeof import('./format.cjs');

async function repository(config: object): Promise<string> {
  const at = await mkdtemp(resolve(tmpdir(), 'va-story-'));
  execFileSync('git', ['init', '--quiet', at]);
  await writeFile(resolve(at, 'variance.config.json'), JSON.stringify({ cacheRoot: 'cache', ...config }));
  return at;
}

/** One case's story over one module of two regions, visited in order. */
function story(root: string, name = 'removes the last item'): { key: string; bytes: Buffer } {
  const key = `${root}/src/cart.test.ts\u0000${name}\u00001`;
  const bytes = encodeStory(
    {
      tape: Int32Array.from([0, 1]), taped: 2, visits: 2, at: [0], keys: [key], notes: [], lines: [], unnoted: 0, held: new Map(),
      rows: { ids: ['src/cart.ts'], counts: [2], bases: [0] },
    },
    key,
  );
  return { key, bytes };
}

describe('where stories go', () => {
  it('beside the record the run writes', () => {
    expect(storyDirectory('/cache/suites/unit/coverage.bin')).toBe('/cache/suites/unit/coverage.stories');
  });

  it('only when the run asks for them', () => {
    expect(askedForStories('/cache/coverage.bin', {})).toBeUndefined();
    expect(askedForStories('/cache/coverage.bin', { VARIANCE_AUTHORITY_STORY: '0' })).toBeUndefined();
    expect(askedForStories('/cache/coverage.bin', { VARIANCE_AUTHORITY_STORY: '1' })).toBe('/cache/coverage.stories');
  });

  it('places the record only when the run asks for them', () => {
    const unplaceable = () => {
      throw new Error('the record has no place yet');
    };
    expect(askedForStories(unplaceable, {})).toBeUndefined();
    expect(() => askedForStories(unplaceable, { VARIANCE_AUTHORITY_STORY: '1' })).toThrow('no place yet');
  });

  it('are one directory beside the one record in a repository that declares no suites', async () => {
    const root = await repository({});
    expect(storyDirectories(root)).toEqual([storyDirectory(testCoverageFile(root))]);
  });

  it('are listed and read beside each declared suite\'s record, which names them', async () => {
    const root = await repository({ suites: { unit: { kind: 'unit' }, e2e: { kind: 'unit' } } });
    const unit = testCoverageFile(root, { suite: 'unit' });
    expect(storyDirectories(root)).toEqual([
      storyDirectory(testCoverageFile(root, { suite: 'e2e' })),
      storyDirectory(unit),
    ]);

    const { key, bytes } = story(root);
    storyWriter(storyDirectory(unit))(key, bytes);
    await writeFile(resolve(storyDirectory(unit), 'notes.txt'), 'a file beside the stories');
    const [listed, ...rest] = listStories(root);
    expect(rest).toEqual([]);
    expect(listed).toMatchObject({ file: 'src/cart.test.ts', name: 'removes the last item', visits: 2 });
    expect(dirname(listed!.path)).toBe(storyDirectory(unit));
    // No record beside it yet, so the module is on the route as its file.
    const answer = answerStory({ path: listed!.path, root, json: true, whole: true });
    expect(JSON.parse('text' in answer ? answer.text : answer.refused)).toMatchObject({ files: ['src/cart.ts'], unresolved: ['src/cart.ts'] });
  });

  it('keeps a case\'s last readings, each under the label its run gave, newest first', async () => {
    const root = await repository({});
    const directory = storyDirectory(testCoverageFile(root));
    const { key, bytes } = story(root);
    const write = storyWriter(directory, labelOf('slow run!'));
    for (let run = 0; run < READINGS + 2; run += 1) write(key, bytes);
    storyWriter(directory, labelOf('1'))(key, bytes);

    expect(await readdir(directory)).toHaveLength(READINGS);
    const listed = listStories(root);
    expect(listed).toHaveLength(READINGS);
    expect(listed[0]).not.toHaveProperty('label');
    expect(listed.slice(1).every((entry) => entry.label === 'slow-run')).toBe(true);
    expect(listed.every((entry, at) => at === 0 || entry.written! <= listed[at - 1]!.written!)).toBe(true);
  });

  it('marks a case at the story retention cap across labels and cycles, in its own directory only', async () => {
    const root = await repository({ suites: { unit: { kind: 'unit' }, other: { kind: 'unit' } } });
    const unit = storyDirectory(testCoverageFile(root, { suite: 'unit' }));
    const other = storyDirectory(testCoverageFile(root, { suite: 'other' }));
    const { key, bytes } = story(root);
    const earlier = storyWriter(unit, 'slow', 'earlier');
    const current = storyWriter(unit, 'fast', 'current');
    earlier(key, bytes);
    for (let at = 0; at < READINGS; at += 1) (at % 2 === 0 ? earlier : current)(key, bytes);
    storyWriter(other, 'fast', 'current')(key, bytes);
    const spare = story(root, 'under the cap');
    storyWriter(unit, 'fast', 'current')(spare.key, spare.bytes);

    const listed = listStories(root);
    const full = listed.filter((entry) => dirname(entry.path) === unit && entry.name !== 'under the cap');
    expect(full).toHaveLength(READINGS);
    expect(new Set(full.map(({ label }) => label))).toEqual(new Set(['slow', 'fast']));
    expect(new Set(full.map(({ storyRun }) => storyRun))).toEqual(new Set(['earlier', 'current']));
    expect(full.every((entry) => ({ ...entry }).retentionReached === true)).toBe(true);
    expect(listed.filter((entry) => entry.name === 'under the cap' || dirname(entry.path) === other)).toHaveLength(2);
    expect(listed.filter((entry) => 'retentionReached' in entry)).toEqual(full);
  });

  it('reads a reading\'s name back, and a story written before readings as one with no time', () => {
    expect(readingOf(`${'a'.repeat(32)}.1790000000000-41-2.slow.story`)).toEqual({ stem: 'a'.repeat(32), written: 1790000000000, label: 'slow', process: '41~', place: 2 });
    expect(readingOf(`${'a'.repeat(32)}.1790000000000-41-2~40-a.story`)).toMatchObject({ process: '41~40-a', place: 2, storyRun: '40-a' });
    expect(readingOf(`${'a'.repeat(32)}.story`)).toEqual({ stem: 'a'.repeat(32) });
    expect(readingOf('notes.txt')).toBeUndefined();
    expect([labelOf(undefined), labelOf('1'), labelOf('--'), labelOf('flag on')]).toEqual([undefined, undefined, undefined, 'flag-on']);
  });
});
