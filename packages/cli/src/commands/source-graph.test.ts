import { readdirSync, type Dirent } from 'node:fs';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sourceIndexPath } from '@variance-authority/sense/source-index';
import { describe, expect, it, vi } from 'vitest';
import { EXIT_OPERATOR, OperatorError } from '../exit.js';
import { relationsFor, sourceFiles } from './source-graph.js';

// `ci-info` decides CI once, when it loads, from the runner's environment, so a
// variable stubbed inside this process is never asked: the module is cut
// instead. The spawned counterpart, which sets `CI` for a real process, is in
// `index-command.integration.test.ts`.
vi.mock('ci-info', () => ({ isCI: true }));

// A directory of more files than a call takes as arguments costs seconds to write, so the walk reads a listing instead.
vi.mock('node:fs', async (actual) => {
  const fs = await actual<typeof import('node:fs')>();
  return { ...fs, readdirSync: vi.fn(fs.readdirSync) };
});

describe('relationsFor: the file graph a selection reads', () => {
  it("refuses in CI when no source index is published, naming the `variance index` step, as the operator's to fix", async () => {
    const root = await mkdtemp(join(tmpdir(), 'va-source-graph-'));

    const refused = relationsFor(root, ['src']);

    await expect(refused).rejects.toBeInstanceOf(OperatorError);
    await expect(refused).rejects.toMatchObject({
      exitCode: EXIT_OPERATOR,
      message: `no source index is published at ${sourceIndexPath(root)}. In CI the index is a step of the pipeline: ` +
        'restore the cache that holds it, then run `variance index` before this command.',
      cause: { name: 'SourceIndexUnpublished' },
    });
  });
});

describe('sourceFiles: the files a scan reads', () => {
  it('lists a directory holding more source files than a call takes as arguments', () => {
    const entry = (name: string, directory: boolean) => ({ name, isDirectory: () => directory }) as Dirent;
    const many = Array.from({ length: 200_000 }, (_, at) => entry(`part${at}.ts`, false));
    vi.mocked(readdirSync).mockImplementation(((dir: string) => (dir === '/repo/src' ? [entry('generated', true)] : many)) as typeof readdirSync);

    const files = sourceFiles('/repo', ['src']);

    expect(files).toHaveLength(200_000);
    expect(files.at(-1)).toBe('/repo/src/generated/part199999.ts');
  });
});
