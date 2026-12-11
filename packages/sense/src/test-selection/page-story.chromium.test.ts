import { execFile } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterEach, describe, expect, it } from 'vitest';

// Built, as the seam loads them: the format's own requires resolve only in `dist/`.
const stories = (await import('../../dist/story/format.cjs')).default as typeof import('../story/format.cjs');
const { readRoute } = (await import('../../dist/story/read.js')) as typeof import('../story/read.js');
const execute = promisify(execFile);
const here = dirname(fileURLToPath(import.meta.url));
const repository = resolve(here, '../../../..');
const fixtures = resolve(repository, 'packages/sense/test/fixtures');
const temporary: string[] = [];

afterEach(async () => {
  await Promise.all(temporary.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

// Each runner's browser mode, over the same file in its own fixture: Rstest
// bundles, serves and runs it in Chromium; Vitest serves it through Vite.
describe.each([
  ['Rstest', 'external-rstest', 'test/delta.browser.ts', 'test/grows.browser.ts', ['node_modules/@rstest/core/bin/rstest.js', 'run', '-c', 'rstest.browser.config.mjs']],
  ['Vitest', 'external-vitest', 'test/delta.page.ts', 'test/grows.page.ts', ['node_modules/vitest/vitest.mjs', 'run', '--config', 'vitest.browser.config.ts']],
] as const)('a file %s runs in a page, under `VARIANCE_AUTHORITY_STORY=1`', (_, name, spec, grows, [bin, ...args]) => {
  const fixture = resolve(fixtures, name);
  const at = (path: string): string => `${relative(repository, fixture)}/${path}`;

  it('writes each case a story read as a Node case\'s is: the code the page ran in order, what it printed, its test lines', async () => {
    const directory = await mkdtemp(resolve(tmpdir(), 'variance-authority-page-story-'));
    temporary.push(directory);
    await execute(process.execPath, [resolve(repository, bin), ...args], {
      cwd: fixture,
      env: {
        ...process.env,
        VARIANCE_AUTHORITY_COVERAGE: resolve(directory, 'coverage.bin'),
        VARIANCE_AUTHORITY_CACHE: directory,
        VARIANCE_AUTHORITY_STORY: '1',
      },
    });

    const written = (await readdir(directory, { recursive: true }))
      .filter((path) => path.endsWith('.story'))
      .map((path) => resolve(directory, path));
    const decoded = await Promise.all(written.map(async (path) => ({ path, story: stories.decodeStory(await readFile(path)) })));
    const named = (name: string) => decoded.find(({ story }) => story.name === name);
    expect(decoded.map(({ story }) => story.name).sort()).toEqual([
      'adds a node and reads it',
      'in a page > takes the alpha path',
      'in a page > takes the gamma path',
      'waits for a node',
    ]);

    const alpha = named('in a page > takes the alpha path')!;
    expect(alpha.story).toMatchObject({ file: resolve(fixture, spec), stopped: false });
    // The two statements of the test, in the order the page ran them, what the
    // first printed, the value the second handed the product, and what it gave back.
    expect(alpha.story.lines.map(([, line]) => line)).toEqual([6, 7]);
    expect(alpha.story.notes.map(([, text]) => text)).toEqual(['console.log deciding alpha', "handed value='alpha'", "gave decide='A'"]);
    expect(named('in a page > takes the gamma path')!.story.notes.map(([, text]) => text)).toEqual(["handed value='gamma'", "gave decide='G'"]);

    // Read as `variance story` reads it: every region named by its coordinate in the record beside it.
    const turn = (path: string) => {
      const route = readRoute(repository, path);
      expect(route.unresolved).toEqual([]);
      return route.route.map((step) => ('token' in step ? step.token : undefined))
        .find((token) => token !== undefined && 'place' in token && token.place.name === 'decide');
    };
    expect(turn(alpha.path)).toMatchObject({
      place: { file: at('src/decide.ts'), at: `${at('src/decide.ts')}#decide/entry` },
      arms: [{ path: 'if#0/then', at: `${at('src/decide.ts')}#decide/if#0/then` }],
    });
    // Past the first `if` by its `else`, and into the second.
    expect(turn(named('in a page > takes the gamma path')!.path)?.arms.map(({ path }) => path))
      .toEqual(['if#0/else', 'if#0/after', 'if#1/then']);

    // What each line did to the page: the line that added a node, or waited
    // while a timer added one, and nothing for the line that read it, nor for
    // the cleanup the file's hook, line 4, runs after each case. A line that
    // ran no recorded code and said nothing gives way to the next, so the
    // reading line is gone and the hook's is the case's last.
    const page = (name: string) => {
      const { story } = named(name)!;
      expect(story.file).toBe(resolve(fixture, grows));
      return story.lines.map(([, line, before], index) => [
        line,
        story.notes
          .slice(before, story.lines[index + 1]?.[2] ?? story.notes.length)
          .map(([, text]) => text)
          .filter((text) => text.startsWith('page ')),
      ]);
    };
    expect(page('adds a node and reads it')).toEqual([
      [11, ['page +1 −0 nodes, 0 attributes, 0 text']],
      [4, []],
    ]);
    expect(page('waits for a node')).toEqual([
      [18, ['page +1 −0 nodes, 0 attributes, 0 text']],
      [4, []],
    ]);
  }, 120_000);
});
