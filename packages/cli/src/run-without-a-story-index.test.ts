import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import './bin.fixture.js';
import { main } from './bin.js';
import { EXIT_OPERATOR } from './exit.js';

/**
 * `variance run` over a Storybook that was not built, or that found no stories.
 *
 * The first mistake on the Storybook path is a run before a build. That is a
 * statement about the project, so it must not be printed as a defect in the tool.
 */
const running = async (index?: string): Promise<{ code: number; err: string; path: string }> => {
  const root = await mkdtemp(join(tmpdir(), 'variance-no-story-index-'));
  const path = join(root, 'index.json');
  if (index !== undefined) await writeFile(path, index, 'utf8');
  const config = join(root, 'variance.config.json');
  await writeFile(
    config,
    JSON.stringify({
      project: 'checkout-ui',
      profile: 'chromium',
      viewport: { width: 1280, height: 800 },
      retention: 'ephemeral',
      subjects: { kind: 'storybook', index: 'index.json', collector: 'storybook.mjs' },
      fonts: [],
    }),
    'utf8',
  );
  let err = '';
  const code = await main(['run', '--config', config], {
    out: () => {},
    err: (text) => {
      err += text;
    },
  });
  return { code, err, path };
};

describe('run with a story index it cannot use', () => {
  it.each([
    ['is missing', undefined, 'cannot read a Storybook story index at'],
    ['is not JSON', '<!doctype html>', 'is not JSON'],
    ['declares no entries', '{"v":5,"entries":{}}', 'declares no entries at all'],
  ])('refuses an index that %s by naming the file, and blames no defect in the tool', async (_title, index, why) => {
    const { code, err, path } = await running(index);

    expect(code).toBe(EXIT_OPERATOR);
    expect(err).toContain(path);
    expect(err).toContain(why);
    expect(err).not.toContain('does not have a code for');
    expect(err).not.toMatch(/^\s+at /mu);
  });
});
