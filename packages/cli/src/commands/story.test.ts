import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseArgs } from '../parse.js';
import { story } from './story.js';

// What the addon answers for a route is tested in Rust beside it (`story_answer_tests.rs`); what is left here is what
// the command decides before the addon reads anything.
describe('variance story', () => {
  it('takes one of --in, --package, --around and --whole', () => {
    expect(parseArgs(['story', '--around', '4'])).toMatchObject({ command: 'story', zoom: { around: 4 } });
    expect(parseArgs(['story', '--package', '@acme/ui'])).toMatchObject({ command: 'story', zoom: { package: '@acme/ui' } });
    expect(() => parseArgs(['story', '--in', 'src/cart.ts', '--package', '@acme/ui'])).toThrow(
      '--in and --package each choose how much of the route to read; name one',
    );
    expect(() => parseArgs(['story', '--in', 'cart', '--whole'])).toThrow(
      '--in and --whole each choose how much of the route to read; name one',
    );
    expect(() => parseArgs(['story', '--around', 'first'])).toThrow('--around takes a step number from the route, not `first`');
  });

  it('takes --page as a pattern, and not beside another zoom', () => {
    expect(parseArgs(['story', '--page', 'role="dialog"'])).toMatchObject({ command: 'story', zoom: { page: 'role="dialog"' } });
    expect(() => parseArgs(['story', '--page', 'x', '--around', '2'])).toThrow('--around and --page each choose how much of the route to read; name one');
    expect(() => parseArgs(['story', '--page', ''])).toThrow('--page takes the text of a change to find, such as role="dialog"');
  });

  it('takes --repeats', () => {
    expect(parseArgs(['story', '--repeats'])).toMatchObject({ command: 'story', zoom: { repeats: true } });
  });

  it('refuses a checkout with no story by naming the variable that writes one', async () => {
    const root = await mkdtemp(join(tmpdir(), 'variance-story-'));
    try {
      await writeFile(join(root, 'variance.config.json'), JSON.stringify({ cacheRoot: 'cache' }));
      await expect(story({ command: 'story', root, format: 'text' })).rejects.toThrow(/VARIANCE_AUTHORITY_STORY=1/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
