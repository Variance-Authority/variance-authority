import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { StoryEntry } from '@variance-authority/sense/story';
import type { ParsedStory } from '../story-args.js';
import { story } from './story.js';

/** Two cases whose file names and test names each hold the other's as text. */
const WRITTEN: StoryEntry[] = [
  { path: '/stories/a.story', file: 'a.test.ts', name: 'a > adds', visits: 3 },
  { path: '/stories/data.story', file: 'data.test.ts', name: 'data > adds one', visits: 4 },
];

// The store is cut at the reader: what the run wrote is the list above.
vi.mock('@variance-authority/sense/story', async (original) => ({
  ...(await original<typeof import('@variance-authority/sense/story')>()),
  listStories: () => WRITTEN,
}));

const root = await mkdtemp(join(tmpdir(), 'variance-story-select-'));
const ask = (asked: Partial<ParsedStory>) => story({ command: 'story', root, format: 'text', ...asked });
const fileOf = (answer: Awaited<ReturnType<typeof story>>) => ('told' in answer ? WRITTEN.find((each) => each.path === answer.told.path)!.file : answer);

describe('the story a file and a name select', () => {
  it('is the file at the path asked, never a file whose path holds it', async () => {
    expect(fileOf(await ask({ file: 'a.test.ts' }))).toBe('a.test.ts');
  });

  it('reads the path from the checkout, however it is spelled inside it', async () => {
    expect(fileOf(await ask({ file: './sub/../a.test.ts' }))).toBe('a.test.ts');
    expect(fileOf(await ask({ file: join(root, 'a.test.ts') }))).toBe('a.test.ts');
  });

  it('refuses a path outside the checkout as one', async () => {
    await expect(ask({ file: '../a.test.ts' })).rejects.toThrow(`../a.test.ts is outside the checkout at ${root}`);
  });

  it('is the case with the name asked, never a case whose name holds it', async () => {
    expect(fileOf(await ask({ name: 'a > adds' }))).toBe('a.test.ts');
    await expect(ask({ name: 'adds' })).rejects.toThrow('no story is written for --name adds; 2 are written here, and `variance story` alone lists them');
    await expect(ask({ file: 'A.test.ts' })).rejects.toThrow('no story is written for --file A.test.ts; 2 are written here');
  });

  it('reads the file `--in` names from the checkout, as `--file` is', async () => {
    expect(await ask({ file: 'a.test.ts', zoom: { in: './sub/../a.test.ts' } })).toMatchObject({ told: { inFile: 'a.test.ts' } });
    await expect(ask({ zoom: { in: '../a.test.ts' } })).rejects.toThrow(`../a.test.ts is outside the checkout at ${root}`);
  });
});
