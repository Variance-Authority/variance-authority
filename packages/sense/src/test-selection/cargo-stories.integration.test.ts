import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// The story writer is CommonJS beside ES modules, which the source tree does not resolve: the run is the build's.
const { readAmplifiers } = (await import('../../dist/story/amplifiers.js')) as typeof import('../story/amplifiers.js');
const { answerStory } = (await import('../../dist/story/answer.js')) as typeof import('../story/answer.js');
const { storyDirectory } = (await import('../../dist/story/directory.js')) as typeof import('../story/directory.js');
const { recordCargo } = (await import('../../dist/test-selection/cargo-recording.js')) as typeof import('./cargo-recording.js');

const repository = resolve(fileURLToPath(new URL('.', import.meta.url)), '../../../..');
const fixture = resolve(repository, 'packages/sense/test/fixtures/cargo-grows');
const lib = resolve(fixture, 'src/lib.rs');

describe.skipIf(process.platform === 'win32')('a Cargo suite recorded with stories', () => {
  const variables = ['VARIANCE_AUTHORITY_CACHE', 'CARGO_TARGET_DIR', 'VARIANCE_AUTHORITY_STORY'] as const;
  const previous = variables.map((name) => process.env[name]);
  let directory: string;
  let coverageFile: string;
  let failed: number | undefined;

  beforeAll(async () => {
    directory = await mkdtemp(resolve(tmpdir(), 'variance-authority-cargo-stories-'));
    process.env['VARIANCE_AUTHORITY_CACHE'] = directory;
    // A space in the path the tape's runtime is linked from, as a workspace's may hold.
    process.env['CARGO_TARGET_DIR'] = resolve(directory, 'a target');
    process.env['VARIANCE_AUTHORITY_STORY'] = '1';
    coverageFile = resolve(directory, 'coverage.bin');
    failed = await recordCargo({ cwd: fixture, coverageFile });
  }, 240_000);

  afterAll(async () => {
    variables.forEach((name, at) => {
      if (previous[at] === undefined) delete process.env[name];
      else process.env[name] = previous[at];
    });
    await rm(directory, { recursive: true, force: true });
  });

  it('writes a story of each test beside the record', async () => {
    expect(failed).toBe(0);
    expect((await readdir(storyDirectory(coverageFile))).filter((name) => name.endsWith('.story'))).toHaveLength(3);
  });

  // `dedupe` calls `contains` once an item, and `contains` walks what was kept: across 8, 16 and 32 items both grow.
  it('marks the call that does work growing with the square of the list as quadratic', async () => {
    const stories = storyDirectory(coverageFile);
    const entries = (await readdir(stories)).map((name) => ({ path: resolve(stories, name), file: lib, name, visits: 0 }));
    const { found, partial, unresolved } = readAmplifiers(repository, entries, 10);
    expect({ partial, unresolved }).toEqual({ partial: 0, unresolved: 0 });
    const quadratic = found.filter((row) => row.quadratic).map((row) => `${row.caller?.name} -> ${row.callee.name}`);
    expect(quadratic).toContain('dedupe -> contains');
  });

  it('lists the loop of `dedupe` as repeating, once at each size, with a round an item', async () => {
    const stories = storyDirectory(coverageFile);
    const rounds = (await readdir(stories))
      .flatMap((name) => {
        const answered = answerStory({ path: resolve(stories, name), root: repository, json: true, repeats: true });
        if ('refused' in answered) throw new Error(answered.refused);
        return (JSON.parse(answered.text) as { repeats: { found: { at: string; rounds: number }[] } }).repeats.found;
      })
      .map((repeated) => `${repeated.at} ${repeated.rounds}`)
      .sort();
    const body = 'packages/sense/test/fixtures/cargo-grows/src/lib.rs#dedupe/for#0/body';
    expect(rounds).toEqual([`${body} 16`, `${body} 32`, `${body} 8`]);
  });
});
