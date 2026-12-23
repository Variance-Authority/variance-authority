import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import started from './started-watch.cjs';

/** Which Node programs a command starts, over a directory holding one of each kind of command. */
describe('the Node programs a command starts', () => {
  let root: string;
  let programs: (file: string, ...args: string[]) => (string | null)[];
  let line: (text: string) => (string | null)[];

  beforeAll(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), 'started-command-')));
    mkdirSync(join(root, 'bin'));
    mkdirSync(join(root, 'tool'));
    const executable = (name: string, text: string) => {
      writeFileSync(join(root, name), text);
      chmodSync(join(root, name), 0o755);
    };
    symlinkSync(process.execPath, join(root, 'bin/node'));
    executable('tool/cli.js', '#!/usr/bin/env node\n');
    symlinkSync('../tool/cli.js', join(root, 'bin/linked'));
    executable('bin/shimmed', '#!/bin/sh\nbasedir=$(dirname "$0")\nexec node  "$basedir/../tool/cli.js" "$@"\n');
    executable('bin/git', '\x7fELF');
    executable('bin/launched', '#!/usr/bin/env linked\n');
    executable('bin/sh', '');
    executable('bin/script', '#!/bin/sh\necho done\n');
    writeFileSync(join(root, 'main.js'), '');
    const command = { cwd: root, path: join(root, 'bin') };
    programs = (file, ...args) => started.nodePrograms({ ...command, file, args });
    line = (text) => started.linePrograms(text, command);
  });
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it.each([
    ['the program', ['main.js', 'other.js']],
    ['its extension left out', ['./main']],
    ['options before it', ['--no-warnings', '--import=x', '--require', './hook.js', '-C', 'source', 'main.js', '--eval']],
    ['the end of the options', ['--', 'main.js']],
  ])('reads %s from the arguments of node', (_what, args) => {
    expect(programs('node', ...args)).toEqual([join(root, 'main.js')]);
    expect(programs(process.execPath, ...args)).toEqual([join(root, 'main.js')]);
  });

  it.each([
    [['-e', '1']], [['--eval=1']], [['-p', '1', 'main.js']], [['-']], [[]],
    [['--test', 'main.js', 'other.js']], [['inspect', 'main.js']], [['--max-old-space-size', '4096', 'main.js']],
  ])('names no program for node %j', (args) => {
    expect(programs('node', ...args)).toEqual([null]);
  });

  it('names a program that is not there as it was asked for', () => {
    expect(programs('node', 'gone.mjs')).toEqual([join(root, 'gone.mjs')]);
  });

  it.each(['linked', 'shimmed', './tool/cli.js'])('names the script behind %s', (file) => {
    expect(programs(file, 'main.js')).toEqual([join(root, 'tool/cli.js')]);
  });

  it('names the script a launcher that is itself a Node program runs', () => {
    expect(programs('launched')).toEqual([join(root, 'bin/launched')]);
  });

  it.each([
    ['script'], ['./bin/script'], ['git', 'node', 'main.js'], ['git', '-k', '5', 'linked'], ['git', './bin/script'], ['sh', 'main.js'], ['sh'],
  ])('says a start of %s %s may be of Node, and names no program', (file, ...args) => {
    expect(programs(file, ...args)).toEqual([null]);
  });

  it.each(['git', 'absent'])('starts no Node with %s', (file) => {
    expect(programs(file, 'main.js')).toEqual([]);
  });

  it.each([
    ['node main.js', ['main.js']],
    ['cd tool && MODE=1 node "cli.js" | git log; linked', ['tool/cli.js', 'tool/cli.js']],
    ["exec node 'main.js' > out.txt", ['main.js']],
    ['env MODE=1 node main.js', ['main.js']],
    ['(node main.js) || git status', ['main.js']],
    ['git commit -m "node main.js; node other.js"', []],
    ['git log --format="it\'s" 2>&1 >> out.txt < in.txt', []],
    ['cd tool && echo done; exit 1', []],
    ['if true; then node main.js 2>&1; else git log; fi', ['main.js']],
    ['! time node main.js', ['main.js']],
    ['2>/dev/null node main.js>out.txt', ['main.js']],
    ['{ node main.js; }', ['main.js']],
    ['case x in x) node main.js;; esac', ['main.js']],
    ['git log $(node main.js)', ['main.js']],
    ['', []],
  ])('reads the shell line %s', (text, expected) => {
    expect(line(text)).toEqual(expected.map((name) => join(root, name)));
  });

  it.each([
    'for f in a b; do node $f.js; done', 'git "$(node main.js)"', 'git `node main.js`',
    '"$NODE" main.js', '$(which node) main.js', 'env -i node main.js', '. ./env.sh', './bin/script', 'cd "$DIR" && node main.js',
    'cd ~ && node main.js', 'node $FLAGS main.js',
  ])('names no program where only the shell can: %s', (text) => {
    const started = line(text);
    expect(started.length).toBeGreaterThan(0);
    expect(new Set(started)).toEqual(new Set([null]));
  });

  it('reads the line handed to a shell', () => {
    expect(programs('/bin/sh', '-c', 'node main.js')).toEqual([join(root, 'main.js')]);
  });
});
