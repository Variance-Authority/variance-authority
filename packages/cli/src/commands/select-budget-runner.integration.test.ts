import { execFile } from 'node:child_process';
import { mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { indexOutput } from './index-command.js';
import { git } from './mainline-fixture.js';
import { recordedCheckout } from './select-edited-test.fixture.js';

const cwd = process.cwd();
let home: string;

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'variance-budget-runner-'));
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, 'ci-cache'));
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(home, { recursive: true, force: true });
});

it('leaves the budget for a new test that the runner actually collects', async () => {
  const { dir: root, first: since } = await recordedCheckout(home, true);
  const added = 'test/new.test.ts';
  const helper = 'test/a-helper.ts';
  await writeFile(join(root, added), "it('runs the new test', () => {});\n");
  await writeFile(join(root, helper), 'export const helper = 1;\n');
  await git(root, 'add', helper, added);
  await indexOutput({ cwd: root });

  await symlink(join(cwd, 'node_modules'), join(home, 'node_modules'), 'dir');
  const config = join(home, 'vitest.config.mjs');
  await writeFile(config, [
    "import { withTestSelection } from '@variance-authority/sense/vitest';",
    "export default withTestSelection({ test: { globals: true, include: ['test/*.test.ts'] } }, { record: false });",
  ].join('\n'));
  const {
    VARIANCE_AUTHORITY_AT_DISTANCE: _distance,
    VARIANCE_AUTHORITY_RAN_AT: _ranAt,
    VARIANCE_AUTHORITY_READING: _reading,
    ...inherited
  } = process.env;
  const { stderr, stdout } = await promisify(execFile)(process.execPath, [
    join(cwd, 'node_modules/vitest/vitest.mjs'), 'run', '--config', config,
  ], {
    cwd: root,
    env: { ...inherited, VARIANCE_AUTHORITY_SINCE: since, VARIANCE_AUTHORITY_BUDGET: '1' },
  });

  expect(stderr).toContain('selected 1 of 3');
  expect(stdout).toContain(added);
});
