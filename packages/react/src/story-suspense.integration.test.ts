import { execFile } from 'node:child_process';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { answerStory, compareReadings, type StoryEntry } from '@variance-authority/sense/story';
import { afterEach, describe, expect, it } from 'vitest';

const execute = promisify(execFile);
const here = dirname(fileURLToPath(import.meta.url));
const repository = resolve(here, '../../..');
const fixture = resolve(here, '../test/fixtures/story-suspense');
const vitest = resolve(repository, 'node_modules/vitest/vitest.mjs');
const temporary: string[] = [];

/** The reading of `name` one run of the fixture wrote, with the cart arriving or never. */
async function reading(name: string, arrives: boolean): Promise<string> {
  const directory = await mkdtemp(resolve(tmpdir(), 'variance-authority-react-suspense-'));
  temporary.push(directory);
  const run = execute(process.execPath, [vitest, 'run', '--config', resolve(fixture, 'vitest.config.ts'), '-t', name], {
    cwd: fixture,
    env: {
      ...process.env,
      CART_ARRIVES: arrives ? '1' : '0',
      VARIANCE_AUTHORITY_COVERAGE: resolve(directory, 'coverage.bin'),
      VARIANCE_AUTHORITY_CACHE: directory,
      VARIANCE_AUTHORITY_STORY: '1',
    },
  });
  await (arrives ? run : run.catch(() => undefined));
  const stories = resolve(directory, 'coverage.stories');
  const [story] = (await readdir(stories)).filter((file) => file.endsWith('.story'));
  return resolve(stories, story!);
}

/** What a story said, in order, opening included, as `variance story --whole --format json` reads it. */
function saidIn(path: string): string[] {
  const answer = answerStory({ path, root: repository, json: true, whole: true });
  if ('refused' in answer) throw new Error(answer.refused);
  const told = JSON.parse(answer.text) as { opening?: { before?: string[]; route?: string[] }; reading: { lines: { said?: string[] }[] } };
  return [...(told.opening?.before ?? []), ...(told.opening?.route ?? []), ...told.reading.lines.flatMap((line) => line.said ?? [])];
}

afterEach(async () => {
  await Promise.all(temporary.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

describe('a story of a React tree that suspends', () => {
  it('tells the boundary showing its fallback on the line that rendered it, and unlocking on the line its promise settled on', async () => {
    const lines = saidIn(await reading('waits on the cart', true)).filter((line) => !line.startsWith('handed ') && !line.startsWith('page ') && !line.startsWith('dom '));

    expect(lines.slice(lines.indexOf('test line 13'))).toEqual([
      'test line 13',
      'suspense CheckoutPage › Suspense shows its fallback',
      'test line 15',
      'suspense CheckoutPage › Suspense unlocks',
      'test line 16',
    ]);
  }, 60_000);

  it('tells the boundary unlocking only on the side that passed, though both sides saw it fall back', async () => {
    const entry = (path: string): StoryEntry => ({ path, file: '', name: 'shows the cart', visits: 0 });
    const passed = await Promise.all([reading('shows the cart', true), reading('shows the cart', true)]);
    const threw = await Promise.all([reading('shows the cart', false), reading('shows the cart', false)]);

    const comparison = compareReadings(repository, [
      { name: 'passed', readings: passed.map(entry) },
      { name: 'threw', readings: threw.map(entry) },
    ]);

    // Both sides see the boundary fall back on the render line, so that note is
    // shared: what tells them apart is whether it unlocked.
    const suspense = (side: string): string[] =>
      (comparison.only.find(({ sides }) => sides.join() === side)?.said ?? []).filter((line) => line.startsWith('suspense '));
    expect(suspense('threw')).toEqual([]);
    expect(suspense('passed')).toEqual(['suspense CheckoutPage › Suspense unlocks']);
  }, 60_000);
});
