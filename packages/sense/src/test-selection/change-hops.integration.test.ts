import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { updateSourceIndex } from '../published.js';
import { realPath } from '../resolve.js';
import { changeHops } from './change-hops.js';

describe('how far a test is from what changed since it was timed', () => {
  let root: string;
  let commit: string;

  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  const write = async (file: string, text: string) => {
    await mkdir(dirname(join(root, file)), { recursive: true });
    await writeFile(join(root, file), text);
  };
  const timedAt = (at?: string) => ({ recording: 'coverage.va', times: new Map<string, number>(), ...(at === undefined ? {} : { commit: at }) });

  beforeAll(async () => {
    root = realPath(await mkdtemp(join(tmpdir(), 'variance-change-hops-')));
    await write('package.json', '{ "name": "fixture" }');
    await write('.gitignore', '.variance-authority/\nnode_modules/\n');
    await write('src/unit.ts', 'export const unit = 1;\n');
    await write('src/panel.ts', "export { unit } from './unit.js';\n");
    await write('src/apart.ts', 'export const apart = 1;\n');
    await write('test/unit.test.ts', "import '../src/unit.js';\n");
    await write('test/panel.test.ts', "import '../src/panel.js';\n");
    await write('test/apart.test.ts', "import '../src/apart.js';\n");
    await write('test/own.test.ts', 'export {};\n');
    git('init', '--quiet');
    git('add', '.');
    git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '--quiet', '-m', 'fixture');
    commit = git('rev-parse', 'HEAD');
    await write('src/unit.ts', 'export const unit = 2;\n');
    await write('test/own.test.ts', 'export const own = 1;\n');
  });

  afterAll(() => rm(root, { recursive: true, force: true }));

  it('is not answered before a source index is published', async () => {
    expect(await changeHops(root, timedAt(commit))).toBeUndefined();
  });

  it('counts the imports from each test to the nearest changed file', async () => {
    await updateSourceIndex(root);

    const hops = (await changeHops(root, timedAt(commit)))!;

    expect(['own', 'unit', 'panel', 'apart'].map((name) => hops(`test/${name}.test.ts`))).toEqual([0, 1, 2, undefined]);
  });

  it('is not answered for times of no commit, or of one this clone does not hold', async () => {
    await updateSourceIndex(root);

    expect(await changeHops(root, timedAt())).toBeUndefined();
    expect(await changeHops(root, timedAt('a'.repeat(40)))).toBeUndefined();
  });
});
