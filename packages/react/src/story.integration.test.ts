import { execFile } from 'node:child_process';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { answerStory } from '@variance-authority/sense/story';
import { afterEach, describe, expect, it } from 'vitest';

const execute = promisify(execFile);
const here = dirname(fileURLToPath(import.meta.url));
const repository = resolve(here, '../../..');
const fixture = resolve(here, '../test/fixtures/story-provider');
const vitest = resolve(repository, 'node_modules/vitest/vitest.mjs');
const temporary: string[] = [];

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

describe('a story of a React tree', () => {
  it('names the value a provider was given and the one its consumer read by the same ref', async () => {
    const directory = await mkdtemp(resolve(tmpdir(), 'variance-authority-react-story-'));
    temporary.push(directory);
    const coverageFile = resolve(directory, 'coverage.bin');
    await execute(process.execPath, [vitest, 'run', '--config', resolve(fixture, 'vitest.config.ts')], {
      cwd: fixture,
      env: { ...process.env, VARIANCE_AUTHORITY_COVERAGE: coverageFile, VARIANCE_AUTHORITY_CACHE: directory, VARIANCE_AUTHORITY_STORY: '1' },
    });

    const stories = resolve(directory, 'coverage.stories');
    const [story] = (await readdir(stories)).filter((name) => name.endsWith('.story'));
    const said = saidIn(resolve(stories, story!));

    expect(said.find((line) => line.startsWith('holds '))).toMatch(
      /^holds .*ThemeContext=ref\d+ react\.context, Panel=ref\d+ function Panel, Shown=ref\d+ react\.memo, App=ref\d+ function App$/,
    );
    // `App`'s own line says its instance and render; the consumer's callback is no component, so its line does not.
    const handed = said.filter((line) => /^handed (#\d+\.\d+ )?theme=/.test(line));
    expect(handed.map((line) => line.replace(/ref\d+/, 'ref'))).toEqual(['handed #1.1 theme=ref Object', 'handed theme=ref Object']);
    expect(new Set(handed.map((line) => /ref\d+/.exec(line)![0])).size).toBe(1);
  });
});
