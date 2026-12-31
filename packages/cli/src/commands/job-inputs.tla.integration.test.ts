import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, expect, vi } from 'vitest';
import { replays } from '../../../../tools/tla-replay.js';
import cases from './__fixtures__/job-inputs.cases.json' with { type: 'json' };
import { runJob } from './job.js';
import { traced } from './job-recorder.fixture.js';
import { git } from './mainline-fixture.js';
import { selectSuite } from './select-command.js';
import { npmLock } from './select-install-fixture.js';

/** @spec TLA+ ../../../../tools/tla-test-plans/evidence/JobInputs.tla */

// `selectSuite` builds its own source index only outside CI, and these checkouts have no pipeline to publish one.
vi.mock('ci-info', () => ({ isCI: false }));

const ROOT_LOCK = 'package-lock.json';
const APP_LOCK = 'app/package-lock.json';
const FILE_OF = { 'nothing it read': 'README.md', source: 'src/main.js', 'root lockfile': ROOT_LOCK, 'app lockfile': APP_LOCK };
const AT_ROOT = 'node_modules/left-pad/index.js';
const IN_APP = 'app/node_modules/left-pad/index.js';
/** The installed files the command read, by the model's name for the install. */
const READ_OF: Record<string, readonly string[]> = {
  none: [], root: [AT_ROOT], workspace: [IN_APP], own: [IN_APP], two: [AT_ROOT, IN_APP], 'by the command': [AT_ROOT], unlocked: [AT_ROOT],
};

afterEach(() => {
  vi.unstubAllEnvs();
});

replays('a command that read an install of kind $installed, where $changed changed', cases, async ({ installed, changed }) => {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-job-inputs-cache-')));
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'va-job-inputs-')));
  const write = (name: string, text: string) => {
    mkdirSync(dirname(join(root, name)), { recursive: true });
    writeFileSync(join(root, name), text);
  };
  write('.gitignore', 'node_modules/\n');
  write('README.md', 'one\n');
  write('src/main.js', 'export const one = 1;\n');
  write('variance.config.json', JSON.stringify({ suites: { build: { kind: 'job', relations: false } } }));
  if (installed !== 'unlocked') write(ROOT_LOCK, npmLock('1.3.0'));
  if (installed !== 'unlocked' && installed !== 'workspace') write(APP_LOCK, npmLock('1.3.0'));
  for (const path of READ_OF[installed]!) write(path, 'module.exports = 1;\n');
  await git(root, 'init', '-q');
  await git(root, 'config', 'user.email', 'a@b.c');
  await git(root, 'config', 'user.name', 'a');
  await git(root, 'add', '.');
  await git(root, 'commit', '-qm', 'one');

  const call = (name: string, flags: string) => `1 openat(AT_FDCWD<${root}>, "${name}", ${flags}) = 3<${root}/${name}>`;
  const made = installed === 'by the command'
    ? [call(ROOT_LOCK, 'O_RDONLY'), call(AT_ROOT, 'O_WRONLY|O_CREAT|O_TRUNC, 0666')]
    : [];
  traced(call('src/main.js', 'O_RDONLY'), ...made, ...READ_OF[installed]!.map((name) => call(name, 'O_RDONLY')));
  expect(await runJob({ command: 'job', suite: 'build', run: ['sh', '-c', 'exit 0'] }, { err: () => {} }, root)).toBe(0);

  const file = FILE_OF[changed as keyof typeof FILE_OF];
  write(file, file.endsWith('.json') ? npmLock('1.4.0') : 'export const one = 2;\n');
  await git(root, 'commit', '-qam', 'two');
  return { run: !(await selectSuite({ root, suite: 'build' })).skip.has('build') };
});
