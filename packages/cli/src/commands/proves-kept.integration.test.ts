import { EXTREME } from '@variance-authority/sense/janus-policy';
import { keptStrength, protectionOf, type KeptBreak } from '@variance-authority/sense/janus';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { EXIT_CLEAN } from '../exit.js';
import { run } from './ask-packages.fixture.js';
import { recorded, records, snapshot, SOURCES, useProvesEnvironment } from './proves.fixture.js';

/** `variance proves` asked again: a verdict is kept by what its run read, and only a break whose reads changed runs again. */

useProvesEnvironment();

/** `command` behind a shell that appends one byte to `count` each time it starts, so a test can say how many times the command ran. */
function counted(count: string, command: readonly string[]): string[] {
  return ['sh', '-c', 'printf x >> "$0"; exec "$@"', count, ...command];
}

/** A fresh file the counted command appends to, and how many times it has run so far. */
function counter(): { readonly file: string; readonly runs: () => number } {
  const file = join(mkdtempSync(join(tmpdir(), 'va-proves-count-')), 'runs');
  return { file, runs: () => (existsSync(file) ? readFileSync(file, 'utf8').length : 0) };
}

/** The answer's lines, the seconds it took left out. */
const lines = (out: string): string[] => out.split('\n').map((line) => line.replace(/[\d.]+ s$/, 'N s'));

/** Write `text` to `file` in `root`, commit it, and record the checkout again with `command`, as a person does between two asks. */
function changed(root: string, file: string, text: string, command: readonly string[]): void {
  writeFileSync(join(root, file), text);
  const author = ['-c', 'user.name=fixture', '-c', 'user.email=fixture@example.com'];
  execFileSync('git', [...author, 'commit', '--quiet', '-am', `change ${file}`], { cwd: root, stdio: 'pipe' });
  execFileSync(command[0]!, command.slice(1), { cwd: root, stdio: 'pipe' });
}

describe('variance proves, asked again', () => {
  it('over files as they were, answers as it did, runs the command not once, and says it reused the verdicts', async () => {
    const root = await recorded();
    const count = counter();
    const ask = ['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--', ...counted(count.file, records('adds', 'test/total.check.mjs'))];
    const first = await run(ask);
    const ran = count.runs();
    const before = snapshot(root);

    const second = await run(ask);

    expect([second.code, second.err]).toEqual([EXIT_CLEAN, '']);
    expect(count.runs()).toBe(ran);
    expect(lines(second.out)).toEqual(['test/total.check.mjs  adds  1 test, 2 regions, 2 breaks reused from earlier asks, N s', ...lines(first.out).slice(1)]);
    expect(snapshot(root)).toEqual(before);
  });

  it('over a break whose run left no record of the test, keeps no verdict for it, and runs the break again but not the unbroken runs when asked again', async () => {
    await recorded();
    const count = counter();
    const ask = ['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--source', 'src/log.mjs', '--', ...counted(count.file, records('adds', 'test/total.check.mjs', { unbrokenOnly: true }))];
    const first = await run(ask);
    const ran = count.runs();

    const second = await run(ask);

    const again = count.runs() - ran;
    expect([second.code, second.err, again > 0 && again < ran]).toEqual([EXIT_CLEAN, '', true]);
    expect(lines(second.out)).toEqual(lines(first.out));
    expect(first.out).toContain('\n  src/log.mjs:1-3  function log  returns nothing  0/1 failed; 1 not judged\n');
  });

  it('over a test its unbroken run left out, leaves it out again for the same reason, and runs the command not once when asked again', async () => {
    const root = await recorded();
    const count = counter();
    const command = records('left', 'test/left.check.mjs', { file: 'test/halves.check.mjs', exit: 0, also: [['right', 'test/right.check.mjs']] });
    changed(root, 'test/right.check.mjs', "import { right } from '../src/halves.mjs';\nright();\nprocess.exit(1);\n", command);
    const ask = ['proves', '--file', 'test/halves.check.mjs', '--', ...counted(count.file, command)];
    const first = await run(ask);
    const ran = count.runs();

    const second = await run(ask);

    expect([second.code, second.err, count.runs()]).toEqual([EXIT_CLEAN, '', ran]);
    expect(lines(second.out).slice(1)).toEqual(lines(first.out).slice(1));
    expect(first.out).toContain('\nTests left out of every break:\n  right: it stops with nothing broken');
  });

  it('over a run whose record says its file did not finish, keeps nothing, and runs the command as many times when asked again', async () => {
    await recorded();
    const count = counter();
    const ask = ['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--', ...counted(count.file, records('adds', 'test/total.check.mjs', { unfinished: true }))];
    const first = await run(ask);
    const ran = count.runs();

    const second = await run(ask);

    expect([first.code, second.code, second.err]).toEqual([EXIT_CLEAN, EXIT_CLEAN, '']);
    expect(count.runs()).toBe(2 * ran);
    expect(lines(second.out)).toEqual(lines(first.out));
  });

  it('keeps a witnessed shared-run stall when its retry falls past the standalone cap', async () => {
    const root = await recorded();
    const file = 'test/many.check.mjs';
    const source = 'src/many.mjs';
    const answer = await protectionOf({
      root, cwd: root, file, source, name: 'calls', function: 'f00',
      command: records('calls', file, { stallsShared: true }), policy: EXTREME, limit: 1,
    });
    expect(answer).toMatchObject({ pastCap: 1, runs: 1, regions: [{ operator: 'returnsNothing' }] });
    const kept: KeptBreak[] = [];
    await keptStrength(root, (one) => { if (one.file === source) kept.push(one); });
    expect(kept).toEqual([
      expect.objectContaining({ operator: 'returnsNothing', verdict: 'survived' }),
      expect.objectContaining({ operator: 'bumped', askedOnly: true }),
    ]);
  });

  it('asked until every break past the cap has a verdict, answers from them all and leaves none untried', async () => {
    const root = await recorded();
    const count = counter();
    const ask = ['proves', '--file', 'test/many.check.mjs', '--name', 'calls', '--', ...counted(count.file, records('calls', 'test/many.check.mjs'))];
    const first = await run(ask);
    const kept: KeptBreak[] = [];
    await keptStrength(root, (one) => kept.push(one));
    expect(kept.filter((one) => one.file === 'src/many.mjs')).toHaveLength(20);
    const asked = [first, await run(ask)];
    const ran = count.runs();

    const last = await run(ask);

    expect(asked.map(({ out }) => /(\d+) more breaks? not tried/.exec(out)?.[1])).toEqual(['1', undefined]);
    expect([last.code, last.err, count.runs()]).toEqual([EXIT_CLEAN, '', ran]);
    expect(lines(last.out)[0]).toBe('test/many.check.mjs  calls  1 test, 21 regions, 21 breaks reused from earlier asks, N s');
    expect(last.out).not.toMatch(/more breaks? not tried/);
  });

  it('once one region\'s text changed, runs that region\'s breaks again and reuses the rest', async () => {
    const root = await recorded();
    const command = records('left', 'test/left.check.mjs', { file: 'test/halves.check.mjs', also: [['right', 'test/right.check.mjs']] });
    execFileSync(command[0]!, command.slice(1), { cwd: root, stdio: 'pipe' });
    const ask = ['proves', '--file', 'test/halves.check.mjs', '--', ...command];
    const first = await run(ask);

    changed(root, 'src/halves.mjs', SOURCES['src/halves.mjs']!.replace('return 2;', 'return 1 + 1;'), command);
    const second = await run(ask);

    // The changed region holds two literals where it held one, so one fine break more is counted.
    expect([second.code, second.err]).toEqual([EXIT_CLEAN, '']);
    expect(lines(second.out)).toEqual([
      'test/halves.check.mjs  2 tests, 2 regions, 1 run, 1 break reused from earlier asks, N s',
      ...lines(first.out).slice(1).map((line) => line.replace(/^ {2}2 fine breaks/, '  3 fine breaks')),
    ]);
    expect(first.out).toContain('\n  2 fine breaks not tried');
  });

  it('once a region only another test of the same name entered changed, runs the breaks of that name again', async () => {
    const root = await recorded();
    const command = records('halves', 'test/left.check.mjs', { file: 'test/halves.check.mjs', also: [['halves', 'test/right.check.mjs']] });
    execFileSync(command[0]!, command.slice(1), { cwd: root, stdio: 'pipe' });
    const ask = ['proves', '--file', 'test/halves.check.mjs', '--name', 'halves', '--', ...command];
    const first = await run(ask);

    changed(root, 'src/halves.mjs', SOURCES['src/halves.mjs']!.replace('return 2;', 'return 1 + 1;'), command);
    const second = await run(ask);

    expect([second.code, second.err]).toEqual([EXIT_CLEAN, '']);
    expect(lines(second.out)).toEqual(lines(first.out));
    expect(lines(first.out)[0]).toBe('test/halves.check.mjs  halves  1 test, 1 region, 1 run in N s');
  });

  it('once a region the test entered but that was not broken changed, runs the test\'s breaks again', async () => {
    const root = await recorded();
    const command = records('adds', 'test/total.check.mjs');
    const ask = ['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--source', 'src/total.mjs', '--', ...command];
    const first = await run(ask);

    changed(root, 'src/log.mjs', SOURCES['src/log.mjs']!.replace('line];', 'line, line];'), command);
    const second = await run(ask);

    expect([second.code, second.err]).toEqual([EXIT_CLEAN, '']);
    expect(lines(second.out)).toEqual(lines(first.out));
    expect(lines(first.out)[0]).toBe('test/total.check.mjs  adds  in src/total.mjs  1 test, 1 region, 1 run in N s');
  });

  it('once a line outside every region of a module the test loaded changed, runs the test\'s breaks again', async () => {
    const root = await recorded();
    const command = records('adds', 'test/total.check.mjs');
    const ask = ['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--source', 'src/total.mjs', '--', ...command];
    const first = await run(ask);

    changed(root, 'src/log.mjs', `globalThis.lines = ['loaded'];\n${SOURCES['src/log.mjs']!}`, command);
    const second = await run(ask);

    expect([second.code, second.err]).toEqual([EXIT_CLEAN, '']);
    expect(lines(second.out)).toEqual(lines(first.out));
  });

  it('once a file the run ran under and entered no region of changed, runs the breaks of the tests it ran under again', async () => {
    const root = await recorded();
    const command = records('left', 'test/left.check.mjs', { file: 'test/halves.check.mjs', also: [['right', 'test/right.check.mjs']] });
    execFileSync(command[0]!, command.slice(1), { cwd: root, stdio: 'pipe' });
    const ask = ['proves', '--file', 'test/halves.check.mjs', '--', ...command];
    const first = await run(ask);

    changed(root, 'test/left.check.mjs', `// Asserts what left returns.\n${SOURCES['test/left.check.mjs']!}`, command);
    const second = await run(ask);

    expect([second.code, second.err]).toEqual([EXIT_CLEAN, '']);
    expect(lines(second.out)).toEqual(lines(first.out));
    expect(lines(first.out)[0]).toBe('test/halves.check.mjs  2 tests, 2 regions, 2 runs in N s');
  });

  it('once the test file changed, runs its breaks again', async () => {
    const root = await recorded();
    const command = records('adds', 'test/total.check.mjs');
    const ask = ['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--source', 'src/total.mjs', '--', ...command];
    const first = await run(ask);

    changed(root, 'test/total.check.mjs', `// Logs, and asserts only the total.\n${SOURCES['test/total.check.mjs']!}`, command);
    const second = await run(ask);

    expect([second.code, second.err]).toEqual([EXIT_CLEAN, '']);
    expect(lines(second.out)).toEqual(lines(first.out));
  });

  it('over a test whose runs recorded only another whose name holds its own, keeps none of its verdicts from that one\'s reads, and runs its breaks again when asked again', async () => {
    const root = await recorded();
    const count = counter();
    changed(root, 'test/halves.check.mjs', `// Both halves.\n${SOURCES['test/halves.check.mjs']!}`, records('left', 'test/left.check.mjs', { file: 'test/halves.check.mjs', also: [['right', 'test/right.check.mjs']] }));
    const ask = ['proves', '--file', 'test/halves.check.mjs', '--', ...counted(count.file, records('left', 'test/left.check.mjs', { file: 'test/halves.check.mjs', also: [['right twice', 'test/right.check.mjs']] }))];
    const first = await run(ask);

    const second = await run(ask);

    expect([second.code, second.err]).toEqual([EXIT_CLEAN, '']);
    expect(lines(second.out)).toEqual(['test/halves.check.mjs  2 tests, 2 regions, 1 run, 1 break reused from earlier asks, N s', ...lines(first.out).slice(1)]);
    expect(first.out).toContain('\nTests left out of every break:\n  right: the command leaves no record of how it ended');
  });
});
