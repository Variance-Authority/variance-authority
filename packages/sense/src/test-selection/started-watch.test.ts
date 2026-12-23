import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import started from './started-watch.cjs';

/** Which Node programs a command starts, over a directory holding one of each kind of command. */
describe('the Node programs a command starts', () => {
  let root: string;
  let programs: (file: string, ...args: string[]) => string | null | undefined;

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
    executable('bin/set', '#!/usr/bin/env -S MODE=1 node\n');
    mkdirSync(join(root, 'packed'));
    writeFileSync(join(root, 'packed/package.json'), '{"main":"lib.js"}');
    writeFileSync(join(root, 'main.js'), '');
    const command = { cwd: root, path: join(root, 'bin') };
    programs = (file, ...args) => started.nodeProgram({ ...command, file, args });
  });
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it.each([
    ['the program', ['main.js', 'other.js']],
    ['its extension left out', ['./main']],
    ['options before it', ['--no-warnings', '--import=x', '--require', './hook.js', '-C', 'source', 'main.js', '--eval']],
    ['the end of the options', ['--', 'main.js']],
  ])('reads %s from the arguments of node', (_what, args) => {
    expect(programs('node', ...args)).toBe(join(root, 'main.js'));
    expect(programs(process.execPath, ...args)).toBe(join(root, 'main.js'));
  });

  it.each([
    [['-e', '1']], [['--eval=1']], [['-p', '1', 'main.js']], [['-']], [[]],
    [['--test', 'main.js', 'other.js']], [['inspect', 'main.js']], [['--max-old-space-size', '4096', 'main.js']],
  ])('names no program for node %j', (args) => {
    expect(programs('node', ...args)).toBeNull();
  });

  it('names a program that is not there as it was asked for', () => {
    expect(programs('node', 'gone.mjs')).toBe(join(root, 'gone.mjs'));
  });

  it.each(['linked', 'shimmed', './tool/cli.js'])('names the script behind %s', (file) => {
    expect(programs(file, 'main.js')).toBe(join(root, 'tool/cli.js'));
  });

  it('names a script whose first line sets a variable for Node', () => {
    expect(programs('set')).toBe(join(root, 'bin/set'));
  });

  it('names the script a launcher that is itself a Node program runs', () => {
    expect(programs('launched')).toBe(join(root, 'bin/launched'));
  });

  it.each([
    ['git', 'main.js'], ['git', 'checkout', 'node'], ['git', 'commit', '-m', 'bump node'], ['absent', 'main.js'], ['script'], ['./bin/script'], ['sh', './bin/script'], ['sh'],
  ])('keeps no start of %s %s', (file, ...args) => {
    expect(programs(file, ...args)).toBeUndefined();
  });

  it('names no program for a directory whose manifest says what runs', () => {
    expect(programs('node', './packed')).toBeNull();
  });

  it.each([
    'node main.js', 'cd tool && ./cli.js', '(cd tool; node cli.js); node main.js', 'linked --flag', 'git log "$(node main.js)"',
    'git `node main.js`', '"$NODE" main.js', 'env MODE=1 node main.js', 'if true; then linked; fi', 'git log|linked>out.txt', process.execPath,
    'MODE=1 $NODE main.js', 'git log; "${NODE}" main.js', 'if $NODE main.js; then echo; fi', 'cd tool && MODE=1 ./cli.js',
    '"/my tools/cli.js" init', '/my\\ tools/cli.js', 'PATH="tool:$PATH" cli.js', 'export PATH=tool; git status', 'cd tool && bin/script',
    'pushd tool && ./cli.js', 'cd tool && env MODE=1 ./cli.js', 'eval "$RUN"', '. ./steps', '>out.txt gone', 'gone',
  ])('says the shell line %s may start Node, and never which program', (line) => {
    expect(programs('/bin/sh', '-c', line)).toBeNull();
  });

  it.each(['git status', 'cd tool && git log --format="it\'s" 2>&1 >> out.txt', 'echo done; exit 1', './bin/script', '',
    'git log $BRANCH', 'git log --grep="end$"', 'MODE=$HOME git status', 'cd tool && git add ./gone',
    'MODE=1; git status', 'if [ -f main.js ]; then git log; fi', 'for one in a b; do git add $one; done', 'git log &> out.txt', '>out.txt git log &'])(
    'keeps no start of the shell line %s', (line) => {
      expect(programs('/bin/sh', '-c', line)).toBeUndefined();
    });
});
