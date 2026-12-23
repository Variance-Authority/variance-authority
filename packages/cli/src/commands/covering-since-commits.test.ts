import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { StatedChange } from './covering.js';
import { withCommits } from './covering-since.js';

const FILES = 10;

describe('the commits that changed each file, as history grows', () => {
  const roots: string[] = [];
  afterEach(async () => {
    await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
  });

  /** A line of `length` commits after its first, each changing one of `FILES` files in turn. */
  async function history(length: number): Promise<string> {
    const root = await mkdtemp(join(tmpdir(), 'variance-covering-since-commits-'));
    roots.push(root);
    const step = (at: number): string =>
      `commit refs/heads/main\ncommitter F <f@example.test> ${1_700_000_000 + at} +0000\ndata <<END\nstep ${at}\nEND\nM 100644 inline src/file${at % FILES}.ts\ndata <<END\n${at}\nEND\n\n`;
    execFileSync('git', ['init', '--quiet', '--initial-branch', 'main'], { cwd: root });
    execFileSync('git', ['fast-import', '--quiet'], { cwd: root, input: Array.from({ length: length + 1 }, (_, at) => step(at)).join('') });
    return root;
  }

  /** How often a changed file's name is read to find its commits, and the subjects found. */
  async function asked(length: number): Promise<{ reads: number; subjects: readonly string[][] }> {
    const root = await history(length);
    const base = execFileSync('git', ['rev-list', '--max-parents=0', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
    let reads = 0;
    const names = Array.from({ length: FILES }, (_, at) => `src/file${at}.ts`);
    const changed = names.map((name): StatedChange => ({
      get file() {
        reads += 1;
        return name;
      },
      recorded: true, regions: [], cases: [],
    }));
    const listed = { base, lines: new Map(names.map((name) => [name, []])), hunks: new Map(), inRecords: new Map() };
    const found = await withCommits(listed, root, changed);
    return { reads, subjects: found.map((file) => file.commits!.map(({ subject }) => subject)) };
  }

  it('reads a changed file as often over a long history as over a short one', async () => {
    const [short, long] = await Promise.all([asked(20), asked(80)]);

    expect(short.subjects[3]).toEqual(['step 13', 'step 3']);
    expect(long.subjects[3]).toEqual([73, 63, 53, 43, 33, 23, 13, 3].map((at) => `step ${at}`));
    expect(long.reads).toBe(short.reads);
  });
});
