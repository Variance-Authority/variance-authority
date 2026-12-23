import { delimiter } from 'node:path';
import { describe, expect, it } from 'vitest';
import started from './started-command.cjs';

const root = '/repo';
const NODE = '/opt/node/bin/node';

/** Each file by its path: what it says first, and whether it may be run or links to another. */
const FILES: Record<string, { head?: string; real?: string; executable?: false }> = {
  [NODE]: {},
  '/bin/sh': {},
  '/repo/bin/sh': {},
  '/repo/bin/git': { head: '\x7fELF\0' },
  '/repo/bin/node': { real: NODE },
  '/repo/tool/cli.js': { head: '#!/usr/bin/env node\n' },
  '/repo/bin/linked': { head: '#!/usr/bin/env node\n', real: '/repo/tool/cli.js' },
  '/repo/node_modules/.bin/shimmed': { head: '#!/bin/sh\nbasedir=$(dirname "$0")\nexec node  "$basedir/../../tool/cli.js" "$@"\n' },
  '/repo/node_modules/.bin/bare': { head: '#!/bin/sh\nexport NODE_PATH="/a/node_modules"\nif [ -x "$basedir/node" ]; then\n  exec "$basedir/node"  "$basedir/../../tool/cli" "$@"\nfi\n' },
  '/repo/tool/cli': { head: '#!/usr/bin/env node\n' },
  '/repo/node_modules/.bin/batch.cmd': { head: '@ECHO off\r\nnode  "%~dp0\\..\\..\\tool\\cli.js" %*\r\n' },
  '/repo/bin/quoted': { head: '#!/bin/sh\nexec node "$basedir_win"/\'../../tool/cli.js\' "$@"\n' },
  '/repo/bin/wrapped': { head: '#!/usr/bin/env bash\ncd tool\nnode cli.js\n' },
  '/repo/steps.sh': { head: 'cd tool\nnode cli.js\n', executable: false },
  '/repo/bin/variable': { head: '#!/bin/sh\n${NODE:-/opt/tool} cli.js\n' },
  '/repo/bin/renamed': { head: '#!/bin/sh\nnodejs cli.js\n' },
  '/repo/node_modules/.bin/native': { head: '#!/bin/sh\nexport NODE_PATH="/a/node_modules"\nexec "$basedir/../../tool/built" "$@"\n' },
  '/repo/bin/launched': { head: '#!/usr/bin/env linked\n' },
  '/repo/bin/script': { head: '#!/bin/sh\necho done\n' },
  '/repo/bin/prepares': { head: '#!/bin/sh\nbasedir=$(dirname "$0")\nnode "$basedir/../prepare.js"\nexec node "$basedir/../tool/cli.js" "$@"\n' },
  '/repo/tool/built': { head: '\x7fELF\0' },
  '/repo/bin/packaged': { head: '#!/bin/sh\nnpx --version\n' },
  '/repo/bin/itself': { head: '#!/repo/bin/itself\n' },
  '/repo/node_modules/.bin/circle': { head: '#!/bin/sh\nexec "$basedir/circle" "$@"\n' },
  '/repo/bin/untold': { head: 'linked --flag\n' },
  '/repo/bin/assigned': { head: '#!/bin/sh\nBIN=node\n$BIN cli.js\n' },
  '/repo/bin/defaulted': { head: '#!/bin/sh\nexec "${BIN:-node}" cli.js\n' },
  '/repo/bin/node22': { head: '\xcf\xfa\0' },
  '/repo/bin/bash.exe': { head: 'MZ\0' },
  '/my tools/cli.js': { head: '#!/usr/bin/env node\n' },
  '/repo/bin/npm': { head: '\xcf\xfa\0' },
  '/repo/steps/linked.sh': { head: '# the tool\nlinked --flag\n', executable: false },
  '/repo/bin/joined': { head: '#!/usr/bin/env -Snode --no-warnings\n' },
  '/repo/bin/set': { head: '#!/usr/bin/env -S MODE=1 node\n' },
  '/repo/packed/package.json': { executable: false },
  '/repo/main.js': { executable: false },
  '/repo/my cli.js': { head: '#!/usr/bin/env node\n' },
};

/** What the command starts, once every file it asks about was answered from {@link FILES}. */
function programs(file: string, ...args: string[]): string | null | undefined {
  const read = new Map<string, { executable: boolean; real: string; head: string; text?: string } | null>();
  for (;;) {
    const answer = started.programOf({ file, args, shell: false, cwd: root, path: ['/repo/bin', '/repo/node_modules/.bin'].join(delimiter), node: NODE }, read);
    if ('program' in answer) return answer.program;
    for (const asked of answer.unread) {
      expect(read.has(asked), `${asked} asked for twice`).toBe(false);
      const { head = '', real = asked, executable = true } = FILES[asked] ?? {};
      read.set(asked, asked in FILES ? { head, real, executable } : null);
    }
    for (const asked of answer.whole) read.set(asked, { ...read.get(asked)!, text: FILES[asked]!.head ?? '' });
  }
}

describe('the Node programs a command starts', () => {
  it.each([
    ['the program', ['main.js', 'other.js']],
    ['its extension left out', ['./main']],
    ['options before it', ['--no-warnings', '--import=x', '--require', './hook.js', '-C', 'source', 'main.js', '--eval']],
    ['the end of the options', ['--', 'main.js']],
  ])('reads %s from the arguments of node', (_what, args) => {
    expect(programs('node', ...args)).toBe('/repo/main.js');
    expect(programs(NODE, ...args)).toBe('/repo/main.js');
  });

  it.each([
    [['-e', '1']], [['--eval=1']], [['-p', '1', 'main.js']], [['-']], [[]],
    [['--test', 'main.js', 'other.js']], [['inspect', 'main.js']], [['--max-old-space-size', '4096', 'main.js']],
  ])('names no program for node %j', (args) => {
    expect(programs('node', ...args)).toBeNull();
  });

  it('knows Node by a name that holds its version', () => {
    expect(programs('node22', 'main.js')).toBe('/repo/main.js');
  });

  it('names a program that is not there as it was asked for', () => {
    expect(programs('node', 'gone.mjs')).toBe('/repo/gone.mjs');
  });

  it.each(['linked', 'shimmed', './tool/cli.js'])('names the script behind %s', (file) => {
    expect(programs(file, 'main.js')).toBe('/repo/tool/cli.js');
  });

  it('names the script behind a launcher whose target has no extension', () => {
    expect(programs('bare')).toBe('/repo/tool/cli');
  });

  it('names the script behind a launcher Windows runs', () => {
    expect(programs('batch.cmd')).toBe('/repo/tool/cli.js');
  });

  it.each([
    String.raw`./my\ cli.js`, `./tool/'cli.js'`, `./"my cli".js`, 'git status;./tool/cli.js|cat', './tool/cli.js\\\n --flag', `git status # don't stop`,
  ])('reads the words of %j as a shell does', (line) => {
    expect(programs('/bin/sh', '-c', line)).toBeNull();
  });

  it('keeps the backslashes of a line for a Windows shell, where they part a path', () => {
    expect(programs('cmd.exe', '/d', '/s', '/c', String.raw`".\tool\cli.js --flag"`)).toBeNull();
  });

  it.each(['quoted', 'wrapped', 'variable', 'renamed', 'assigned', 'defaulted', 'packaged', 'prepares'])('says a shell script that calls Node may start it, where %s does not say on what', (file) => {
    expect(programs(file)).toBeNull();
    expect(programs('/bin/sh', '-c', `${file} --flag`)).toBeNull();
  });

  it.each([
    [['sh', './steps.sh']], [['sh', '-e', 'steps.sh', 'x']], [['sh', '-c', 'sh ./steps.sh']], [['sh', './steps.sh', '-c', 'git']],
    [['sh', '-c', 'sh steps.sh -c git']], [['bash', '--rcfile', './bin/script', 'steps.sh']], [['bash.exe', 'steps.sh']], [['sh', './tool/cli.js']],
    [['bash', '-o', 'pipefail', '-c', './tool/cli.js init']], [['sh', '-ce', './tool/cli.js init']], [['bash', '-c', '--', './tool/cli.js init']],
    [['sh', '-c', "sh -c './tool/cli.js init'"]], [['cmd', '/d', '/s', '/c', '"./tool/cli.js init"']],
  ])('says a shell handed a script that Node runs or that calls Node may start it: %j', ([file, ...args]) => {
    expect(programs(file!, ...args)).toBeNull();
  });

  it.each([['npm', 'test'], ['yarn']])('says the package manager %s %s may start Node', (file, ...args) => {
    expect(programs(file, ...args)).toBeNull();
  });

  it.each(['itself', 'circle'])('judges the script %s, which names itself as what runs it, once', (file) => {
    expect(programs(file)).toBeUndefined();
  });

  it('asks for the text of no file but a script a shell runs', () => {
    const read = new Map(['/repo/bin/git', '/repo/data.csv', NODE].map((file) => [file, { executable: true, real: file, head: '\0' }]));
    const command = { file: '/repo/bin/git', args: ['/repo/data.csv'], shell: false, cwd: root, path: '', node: NODE };
    expect(started.programOf(command, read)).toEqual({ program: undefined });
  });

  it.each(['set', 'joined'])('names the script %s, whose first line hands env a line that calls Node', (file) => {
    expect(programs(file)).toBe(`/repo/bin/${file}`);
  });

  it('names the script a launcher that is itself a Node program runs', () => {
    expect(programs('launched')).toBe('/repo/bin/launched');
  });

  it.each([
    ['git', 'main.js'], ['git', 'add', './tool/cli.js'], ['git', 'checkout', '-b', 'linked'], ['git', 'add', './steps.sh'], ['git', 'commit', '-m', 'read node:fs'],
    ['absent', 'main.js'], ['script'], ['./bin/script'], ['sh', './bin/script'], ['native'], ['sh', './gone.sh'],
  ])('keeps no start of %s %s', (file, ...args) => {
    expect(programs(file, ...args)).toBeUndefined();
  });

  it.each([
    ['env', 'node', 'main.js'], ['timeout', '5', 'node', 'main.js'], ['nice', NODE, 'main.js'], ['nice', '/other/node.exe', 'main.js'],
    ['nice', 'npx', 'tool'], ['env', '-S', 'node main.js'], ['git', '-c', 'alias.x=!node main.js', 'x'], ['git', 'difftool', '--extcmd=node main.js'],
    ['perl', '-e', 'system("node main.js")'], ['powershell.exe', '-Command', 'node main.js'], ['ash', '-c', 'node main.js'], ['bash.exe', '-c', 'node main.js'],
    ['sh', './bin/script', 'node', 'main.js'], ['git', 'checkout', 'node'],
  ])('says %s handed text that names Node may start it, and never which program: %s', (file, ...args) => {
    expect(programs(file, ...args)).toBeNull();
  });

  it('reads a command Node hands to a shell as one line with its arguments', () => {
    const command = { args: ['main.js'], shell: true, cwd: root, path: '', node: NODE };
    expect(started.programOf({ ...command, file: 'cd tool && node' }, new Map())).toEqual({ program: null });
  });

  it.each([[['sh']], [['bash', '-i']]])('says a shell that reads its input may start Node: %j', ([file, ...args]) => {
    expect(programs(file!, ...args)).toBeNull();
  });

  it('names no program for a directory whose manifest says what runs', () => {
    expect(programs('node', './packed')).toBeNull();
  });

  it.each([
    'node main.js', '(cd tool; node cli.js); node main.js', 'linked --flag', './tool/cli.js init', 'git log "$(node main.js)"', 'git `node main.js`',
    '"$NODE" main.js', 'env MODE=1 node main.js', 'if true; then linked; fi', 'git log|linked>out.txt', NODE, 'MODE=1 $NODE main.js',
    'git log; "${NODE}" main.js', '"/my tools/cli.js" init', 'cd tool && npm test', 'MODE=1 ./tool/cli.js', '@node main.js', 'echo node',
    '. ./steps.sh', 'git status && source steps.sh', 'node\\\n main.js',
  ])('says the shell line %s may start Node, and never which program', (line) => {
    expect(programs('/bin/sh', '-c', line)).toBeNull();
  });

  it.each([
    'cd tool && git log', 'git log $BRANCH', 'MODE=1 git status', 'git log > out.txt', 'git rev-parse HEAD 2>/dev/null', 'git add *', 'git log "$BRANCH"',
    'git add steps.sh main.js', 'git add . steps.sh',
  ])('keeps no start of the shell line %j, whatever the shell does with it', (line) => {
    expect(programs('/bin/sh', '-c', line)).toBeUndefined();
  });

  it.each(['git log --format="end"', "git log --format='%H of $1'", 'git status; git log', 'git log\ngit status', 'git init -q && git add .', 'git status', 'git log --format=%H -n 1', './bin/script', '', 'git add ./gone', 'git commit -m bump'])(
    'keeps no start of the shell line %s', (line) => {
      expect(programs('/bin/sh', '-c', line)).toBeUndefined();
    });
});
