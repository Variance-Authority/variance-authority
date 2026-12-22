import { appendFile, mkdir, mkdtemp, readdir, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import caseBreaks from '../test-selection/case-breaks.cjs';
import standalone from '../test-selection/standalone-ends.cjs';
import { standaloneEndEnv, stoppedEnds } from './standalone-ends.js';

/** The rows Jest's seam writes, through the one line writer every seam uses. */
type Row = Parameters<ReturnType<typeof standalone.failureWriter>>[0];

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
  const write = caseBreaks.lineWriter<Row>(directory);
  const file = join(root, FILE);
  write({ file, name: 'first', invocation: 1 });
  write({ file, name: 'twice', invocation: 1 });
  write({ file: join(root, 'other', FILE), name: 'first', invocation: 1 });
  const [stream] = await readdir(directory);
  await appendFile(join(directory, stream!), '{"file":');
  caseBreaks.lineWriter<Row>(directory)({ file, name: 'twice', invocation: 1 });

  expect(await stoppedEnds(root, root, FILE, true)).toEqual(new Map([
    ['first', { stopped: true, entered: false, over: true, last: { case: 'first', attempt: 1, ended: 'failed' }, asked: FILE }],
    ['twice', undefined],
  ]));
});

it('reads an outcome Jest names by the real path when the root is asked through a link', async () => {
  const real = await realpath(root);
  await mkdir(join(real, 'checkout'));
  const linked = join(real, 'linked');
  await symlink(join(real, 'checkout'), linked);
  caseBreaks.lineWriter<Row>(standaloneEndEnv(root)[standalone.ENDS_VARIABLE]!)({ file: join(real, 'checkout', FILE), name: 'first', invocation: 1 });

  expect(await stoppedEnds(root, linked, FILE, true)).toEqual(new Map([
    ['first', { stopped: true, entered: false, over: true, last: { case: 'first', attempt: 1, ended: 'failed' }, asked: FILE }],
  ]));
});

it('takes no outcome of a run beside others as about its own text, since nothing in it names one', async () => {
  caseBreaks.lineWriter<Row>(standaloneEndEnv(root)[standalone.ENDS_VARIABLE]!)({ file: join(root, FILE), name: 'first', invocation: 1 });

  expect((await stoppedEnds(root, root, FILE, false)).get('first')).toMatchObject({ stopped: true, over: false });
});

it('has no outcomes when the runner never opens the directory', async () => {
  expect(await stoppedEnds(root, root, FILE, true)).toEqual(new Map());
});

it('surfaces a scratch path occupied by a file', async () => {
  await writeFile(standaloneEndEnv(root)[standalone.ENDS_VARIABLE]!, 'not a directory');

  await expect(stoppedEnds(root, root, FILE, true)).rejects.toMatchObject({ code: 'ENOTDIR' });
});
