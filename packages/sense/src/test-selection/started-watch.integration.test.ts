import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startedByPath } from './started-run.js';
import commands from './started-command.cjs';
import started from './started-watch.cjs';

describe('the program among the arguments of node', () => {
  it('takes no value of an option for the program, for every option Node lists', () => {
    const help = execFileSync(process.execPath, ['--help'], { encoding: 'utf8' });
    const options = [...help.matchAll(/^ {2}(-.*?)(?: {2}|$)/gm)].flatMap(([, spelled]) =>
      spelled!.split(', ').map((one) => ({ name: one.replace(/\[?=.*| .*/, ''), valued: /[^[]=/.test(spelled!) })));
    expect(options.length).toBeGreaterThan(50);
    const misread = options.filter(({ name, valued }) => {
      const args = [name, ...(valued ? ['value'] : []), '/main.js'];
      const files = new Map([[process.execPath, { executable: true, real: process.execPath, head: '' }], ...['/main.js', '/main.js.js', '/main.js.json', '/main.js/package.json', '/main.js/index.js', '/value', '/value.js', '/value.json', '/value/package.json', '/value/index.js'].map((file) => [file, null] as const)]);
      const answer = commands.programOf({ file: process.execPath, args, shell: false, cwd: '/', path: '', node: process.execPath }, files);
      return !('program' in answer) || (answer.program !== null && answer.program !== '/main.js');
    });
    expect(misread).toEqual([]);
  });
});

describe('the watch over one test file', () => {
  let root: string;
  const run = (name: string) => join(root, name);
  const watchRun = (directory: string) => started.install(directory, commands.programOf);
  const node = (code = '') => spawnSync(process.execPath, ['-e', code]);
  /** What a run wrote down, as how many starts each test file made. */
  const written = async (name: string) => Object.fromEntries([...await startedByPath(run(name), root, [])].map(([file, seen]) => [basename(file), seen.length]));

  beforeAll(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), 'started-watch-')));
  });
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it('names a program by its own path in the repository, and names none outside it', async () => {
    const programs = ['a/node_modules/tool/cli.js', 'b/node_modules/tool/cli.js'];
    watchRun(run('named'));
    for (const program of programs) spawnSync(process.execPath, [join(root, program)]);
    spawnSync(process.execPath, [join(tmpdir(), 'elsewhere/node_modules/tool/cli.js')]);
    started.handOver(run('named'), 'one', join(root, 'one.test.js'));
    expect((await startedByPath(run('named'), root, [])).get('one.test.js')?.map(({ program }) => program)).toEqual([...programs, null]);
  });

  it.runIf(process.platform !== 'win32')('looks a command up where the system does when its environment has no PATH', async () => {
    mkdirSync(join(root, 'parent'));
    writeFileSync(join(root, 'parent/only-here'), '#!/usr/bin/env node\n', { mode: 0o755 });
    const { PATH } = process.env;
    process.env['PATH'] = `${join(root, 'parent')}:${PATH}`;
    watchRun(run('no-path'));
    try {
      expect(spawnSync('only-here', [], { env: {} }).error).toMatchObject({ code: 'ENOENT' });
    } finally {
      process.env['PATH'] = PATH;
    }
    started.handOver(run('no-path'), 'one', join(root, 'one.test.js'));
    expect(await written('no-path')).toEqual({ 'one.test.js': 0 });
  });

  it('reads the files a command names as they are at the start', async () => {
    mkdirSync(join(root, 'bin'));
    mkdirSync(join(root, 'node_modules/.bin'), { recursive: true });
    writeFileSync(join(root, 'cli.js'), '#!/usr/bin/env node\n', { mode: 0o755 });
    writeFileSync(join(root, 'bin/script'), '#!/bin/sh\necho done\n', { mode: 0o755 });
    writeFileSync(join(root, 'bin/sealed'), '#!/bin/sh\n', { mode: 0o111 });
    writeFileSync(join(root, 'node_modules/.bin/long'), `#!/bin/sh\nexport NODE_PATH="${'/a'.repeat(4000)}"\nexec node "$basedir/../../late.js" "$@"\n`, { mode: 0o755 });
    writeFileSync(join(root, 'bin/steps'), `# ${'a'.repeat(4000)}\nnode late.js\n`);
    symlinkSync('../cli.js', join(root, 'bin/linked'));
    const options = { cwd: root, env: { PATH: `${join(root, 'bin')}:${join(root, 'node_modules/.bin')}:${process.env['PATH']}` } };
    watchRun(run('files'));
    for (const command of ['linked', 'script', 'sealed', 'long', 'git', 'gone']) spawnSync(command, [], options);
    spawnSync('sh', ['bin/steps'], options);
    rmSync(join(root, 'bin'), { recursive: true });
    rmSync(join(root, 'node_modules'), { recursive: true });
    started.handOver(run('files'), 'one', join(root, 'one.test.js'));
    expect((await startedByPath(run('files'), root, [])).get('one.test.js')?.map(({ program }) => program)).toEqual(['cli.js', 'late.js', null]);
  });

  it('has no answer once it does not watch, and not that nothing was started', async () => {
    watchRun(run('ended'));
    started.handOver(run('ended'), 'one', join(root, 'one.test.js'));
    started.end(run('ended'));
    started.handOver(run('ended'), 'two', join(root, 'two.test.js'));
    expect(await written('ended')).toEqual({ 'one.test.js': 0 });
  });

  it('joins every run of a file, and has no answer for one that ran once more than it was watched', async () => {
    watchRun(run('joined'));
    node();
    started.handOver(run('joined'), 'b', join(root, 'one.test.js'));
    watchRun(run('joined'));
    node();
    started.handOver(run('joined'), 'c', join(root, 'one.test.js'));
    expect(await written('joined')).toEqual({ 'one.test.js': 2 });
    expect(await startedByPath(run('joined'), root, Array.from({ length: 3 }, () => join(root, 'one.test.js')))).toEqual(new Map());
  });

  it('keeps what it saw while a run inside the test file watches its own', async () => {
    watchRun(run('outer'));
    node();
    watchRun(run('inner'));
    started.handOver(run('inner'), 'one', join(root, 'inner.test.js'));
    started.handOver(run('outer'), 'one', join(root, 'outer.test.js'));
    expect([await written('outer'), await written('inner')]).toEqual([{ 'outer.test.js': 1 }, { 'inner.test.js': 0 }]);
  });

  it('adds what the file starts after it was handed over, until the next file of the run', async () => {
    watchRun(run('late'));
    started.handOver(run('late'), 'one', join(root, 'one.test.js'));
    node();
    watchRun(run('late'));
    node();
    started.handOver(run('late'), 'two', join(root, 'two.test.js'));
    expect(await written('late')).toEqual({ 'one.test.js': 1, 'two.test.js': 1 });
  });

  it('writes nothing for a run that was read and removed', () => {
    watchRun(run('gone'));
    started.handOver(run('gone'), 'one', join(root, 'one.test.js'));
    rmSync(started.startedDirectory(run('gone')), { recursive: true });
    node();
    expect(readdirSync(root).filter((name) => name.startsWith('gone'))).toEqual([]);
  });

  it.each([
    ['throws', () => { throw new Error('the test\'s own'); }],
    ['answers no text', (_error: Error, sites: unknown) => sites],
  ])('leaves a test whose Error.prepareStackTrace %s as it was', async (_what, prepare) => {
    const { prepareStackTrace, stackTraceLimit } = Error;
    watchRun(run('prepared'));
    Error.prepareStackTrace = prepare as typeof prepareStackTrace;
    let status: number | null;
    let after: unknown;
    try {
      ({ status } = node());
      after = Error.prepareStackTrace;
    } finally {
      Error.prepareStackTrace = prepareStackTrace;
    }
    expect([status, after, Error.stackTraceLimit]).toEqual([0, prepare, stackTraceLimit]);
    const own = join(import.meta.dirname, 'started-watch.integration.test.ts');
    started.handOver(run('prepared'), 'one', join(root, 'one.test.js'));
    expect([...(await startedByPath(run('prepared'), import.meta.dirname, [])).values()].flat().map(({ caller }) => join(import.meta.dirname, caller))).toEqual([own]);
    rmSync(started.startedDirectory(run('prepared')), { recursive: true });
  });
});
