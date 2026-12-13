import { appendFile, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import standalone from '../test-selection/standalone-ends.cjs';
import { standaloneEndEnv, stoppedEnds } from './standalone-ends.js';

const FILE = 'test/ready.test.ts';
let root: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'va-standalone-'));
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

it('keeps complete outcomes from the asked file and leaves a duplicate name unjudged', async () => {
  const directory = standaloneEndEnv(root)[standalone.ENDS_VARIABLE]!;
  const write = standalone.failureWriter(directory);
  const file = join(root, FILE);
  write({ file, name: 'first', invocation: 1 });
  write({ file, name: 'twice', invocation: 1 });
  write({ file: join(root, 'other', FILE), name: 'first', invocation: 1 });
  const [stream] = await readdir(directory);
  await appendFile(join(directory, stream!), '{"file":');
  standalone.failureWriter(directory)({ file, name: 'twice', invocation: 1 });

  expect(await stoppedEnds(root, root, FILE)).toEqual(new Map([
    ['first', { stopped: true, entered: false, last: { case: 'first', attempt: 1, ended: 'failed' }, asked: FILE }],
    ['twice', undefined],
  ]));
});

it('has no outcomes when the runner never opens the directory', async () => {
  expect(await stoppedEnds(root, root, FILE)).toEqual(new Map());
});

it('surfaces a scratch path occupied by a file', async () => {
  await writeFile(standaloneEndEnv(root)[standalone.ENDS_VARIABLE]!, 'not a directory');

  await expect(stoppedEnds(root, root, FILE)).rejects.toMatchObject({ code: 'ENOTDIR' });
});
