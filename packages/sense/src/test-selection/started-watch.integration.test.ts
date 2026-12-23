import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startedByPath } from './started-run.js';
import started from './started-watch.cjs';

describe('the program among the arguments of node', () => {
  it('takes no value of an option for the program, for every option Node lists', () => {
    const help = execFileSync(process.execPath, ['--help'], { encoding: 'utf8' });
    const options = [...help.matchAll(/^ {2}(-.*?)(?: {2}|$)/gm)].flatMap(([, spelled]) =>
      spelled!.split(', ').map((one) => ({ name: one.replace(/\[?=.*| .*/, ''), valued: /[^[]=/.test(spelled!) })));
    expect(options.length).toBeGreaterThan(50);
    const misread = options.filter(({ name, valued }) => {
      const named = started.nodeProgram({ file: process.execPath, args: [name, ...(valued ? ['value'] : []), '/main.js'], cwd: '/', path: '' });
      return named !== null && named !== '/main.js';
    });
    expect(misread).toEqual([]);
  });
});

describe('the watch over one test file', () => {
  let root: string;
  const run = (name: string) => join(root, name);
  const node = (code = '') => spawnSync(process.execPath, ['-e', code]);
  /** What a run wrote down, as how many starts each test file made. */
  const written = (name: string) => Object.fromEntries([...startedByPath(run(name), root)].map(([file, seen]) => [basename(file), seen.length]));

  beforeAll(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), 'started-watch-')));
  });
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it('names a program by its own path in the repository, and names none outside it', () => {
    const programs = ['a/node_modules/tool/cli.js', 'b/node_modules/tool/cli.js'];
    started.install(run('named'));
    for (const program of programs) spawnSync(process.execPath, [join(root, program)]);
    spawnSync(process.execPath, [join(tmpdir(), 'elsewhere/node_modules/tool/cli.js')]);
    started.handOver(run('named'), 'one', join(root, 'one.test.js'));
    expect(startedByPath(run('named'), root).get('one.test.js')?.map(({ program }) => program)).toEqual([...programs, null]);
  });

  it('keeps what it saw while a run inside the test file watches its own', () => {
    started.install(run('outer'));
    node();
    started.install(run('inner'));
    started.handOver(run('inner'), 'one', join(root, 'inner.test.js'));
    started.handOver(run('outer'), 'one', join(root, 'outer.test.js'));
    expect([written('outer'), written('inner')]).toEqual([{ 'outer.test.js': 1 }, { 'inner.test.js': 0 }]);
  });

  it('adds what the file starts after it was handed over, until the next file of the run', () => {
    started.install(run('late'));
    started.handOver(run('late'), 'one', join(root, 'one.test.js'));
    node();
    started.install(run('late'));
    node();
    started.handOver(run('late'), 'two', join(root, 'two.test.js'));
    expect(written('late')).toEqual({ 'one.test.js': 1, 'two.test.js': 1 });
  });

  it('writes nothing for a run that was read and removed', () => {
    started.install(run('gone'));
    started.handOver(run('gone'), 'one', join(root, 'one.test.js'));
    rmSync(started.startedDirectory(run('gone')), { recursive: true });
    node();
    expect(readdirSync(root).filter((name) => name.startsWith('gone'))).toEqual([]);
  });

  it.each([
    ['throws', () => { throw new Error('the test\'s own'); }],
    ['answers no text', (_error: Error, sites: unknown) => sites],
  ])('leaves a test whose Error.prepareStackTrace %s as it was', (_what, prepare) => {
    const { prepareStackTrace, stackTraceLimit } = Error;
    started.install(run('prepared'));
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
    expect([...startedByPath(run('prepared'), import.meta.dirname).values()].flat().map(({ caller }) => join(import.meta.dirname, caller))).toEqual([own]);
    rmSync(started.startedDirectory(run('prepared')), { recursive: true });
  });
});
