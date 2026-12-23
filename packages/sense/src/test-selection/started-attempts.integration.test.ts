import childProcess, { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { closeStage } from './stage.js';
import { answerStarted, watchStarted } from './started-attempts.js';
import { startedByPath } from './started-run.js';
import started from './started-watch.cjs';

/**
 * Take off the watch this repository's own recorder holds over this file, which is
 * the built copy's: every start would go through its wrappers and not the source's.
 */
function withoutTheRecorders(): () => void {
  const open = Symbol.for('variance-authority.test-selection.started');
  const host = childProcess as typeof childProcess & { [open]?: { close(): void } };
  const recorders = host[open];
  if (recorders === undefined) return () => undefined;
  const { spawnSync, execFileSync, execSync } = childProcess;
  const { spawn } = childProcess.ChildProcess.prototype as unknown as { spawn: unknown };
  recorders.close();
  return () => {
    Object.assign(childProcess, { spawnSync, execFileSync, execSync, [open]: recorders });
    Object.assign(childProcess.ChildProcess.prototype, { spawn });
    syncBuiltinESMExports();
  };
}

describe('the starts of one process that runs several test files in turn', () => {
  let root: string;
  let stage: string;
  let runs = 0;
  const start = (name: string) => spawnSync(process.execPath, [join(root, `${name}.mjs`)]);
  /** The programs each file started, each of `ran` once for every attempt the runner made. */
  const programs = async (...ran: readonly string[]) => Object.fromEntries(
    [...await startedByPath(stage, root, ran.map((file) => join(root, file)))].map(([file, held]) => [file, held.map(({ program }) => program)]));

  beforeAll(() => withoutTheRecorders());
  beforeAll(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), 'started-attempts-')));
  });
  beforeEach(() => {
    stage = join(root, `.run-${++runs}`);
    watchStarted(stage);
    return () => started.end(stage);
  });
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it('gives every file the process answered for all the process started, whenever it did', async () => {
    start('first');
    answerStarted(stage, join(root, 'a.spec.ts'));
    start('between');
    answerStarted(stage, join(root, 'b.spec.ts'));
    start('last');
    const all = ['first.mjs', 'between.mjs', 'last.mjs'];
    expect(await programs('a.spec.ts', 'b.spec.ts')).toEqual({ 'a.spec.ts': all, 'b.spec.ts': all });
  });

  it('says a start with no repository module on its stack was asked for by the file that answered next, and no other', async () => {
    const outside = async (name: string) => {
      setImmediate(spawnSync, process.execPath, [join(root, `${name}.mjs`)]);
      await new Promise((done) => setImmediate(done));
    };
    await outside('first');
    answerStarted(stage, join(root, 'a.spec.ts'));
    await outside('second');
    answerStarted(stage, join(root, 'b.spec.ts'));
    await outside('last');
    const callers = [['first.mjs', 'a.spec.ts'], ['second.mjs', 'b.spec.ts'], ['last.mjs', 'b.spec.ts']];
    const held = await startedByPath(stage, root, []);
    expect([...held].map(([file, seen]) => [file, seen.map(({ program, caller }) => [program, caller])]))
      .toEqual([['a.spec.ts', callers], ['b.spec.ts', callers]]);
  });

  it('writes a start down once, however many files answer after it and however often the line that made it runs', () => {
    for (let file = 0; file < 20; file++) {
      start('first');
      answerStarted(stage, join(root, `${file}.spec.ts`));
    }
    const [written, ...others] = readdirSync(started.startedDirectory(stage));
    expect(others).toEqual([]);
    expect(readFileSync(join(started.startedDirectory(stage), written!), 'utf8').match(/first\.mjs/g)).toHaveLength(1);
  });

  it.each([
    ['a start', '{"stack":"Error'],
    ['an answer', '{"files":["b.spec.ts"]}'],
  ])('answers for no file where the process was cut off in writing %s, since what it started is not all there', async (_, cut) => {
    answerStarted(stage, join(root, 'a.spec.ts'));
    const [written] = readdirSync(started.startedDirectory(stage));
    appendFileSync(join(started.startedDirectory(stage), written!), cut);
    expect(await programs('a.spec.ts', 'b.spec.ts')).toEqual({});
  });

  it('keeps what was started before the configuration was read again', async () => {
    start('loaded');
    watchStarted(stage);
    answerStarted(stage, join(root, 'a.spec.ts'));
    expect(await programs('a.spec.ts')).toEqual({ 'a.spec.ts': ['loaded.mjs'] });
  });

  it('answers for no file where one of its attempts handed nothing over', async () => {
    answerStarted(stage, join(root, 'a.spec.ts'));
    expect(await programs('a.spec.ts', 'a.spec.ts')).toEqual({});
  });

  it('leaves nothing of the starts once the stage is closed', async () => {
    answerStarted(stage, join(root, 'a.spec.ts'));
    await closeStage(stage);
    expect(existsSync(started.startedDirectory(stage))).toBe(false);
  });
});
