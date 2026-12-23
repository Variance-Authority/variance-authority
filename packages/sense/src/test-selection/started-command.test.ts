import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import started from './started-command.cjs';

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

  it.each([[['-e', '1']], [['--eval=1']], [['-p', '1', 'main.js']], [['-']], [[]]])('names no program for node %j', (args) => {
    expect(programs('node', ...args)).toEqual([null]);
  });

  it('names a program that is not there as it was asked for', () => {
    expect(programs('node', 'gone.mjs')).toEqual([join(root, 'gone.mjs')]);
  });

  it.each(['linked', 'shimmed', './tool/cli.js'])('names the script behind %s', (file) => {
    expect(programs(file, 'main.js')).toEqual([join(root, 'tool/cli.js')]);
  });

  it.each(['git', 'script', 'absent'])('starts no Node with %s', (file) => {
    expect(programs(file, 'main.js')).toEqual([]);
  });

  it.each([
    ['node main.js', ['main.js']],
    ['cd tool && MODE=1 node "cli.js" | git log; linked', ['tool/cli.js', 'tool/cli.js']],
    ["exec node 'main.js' > out.txt", ['main.js']],
    ['env MODE=1 node main.js', ['main.js']],
    ['(node main.js) || git status', ['main.js']],
    ['git commit -m "node main.js; node other.js"', []],
    ['', []],
  ])('reads the shell line %s', (text, expected) => {
    expect(line(text)).toEqual(expected.map((name) => join(root, name)));
  });

  it('reads the line handed to a shell', () => {
    expect(programs('/bin/sh', '-c', 'node main.js')).toEqual([join(root, 'main.js')]);
    expect(programs('/bin/sh', 'main.js')).toEqual([]);
  });
});
