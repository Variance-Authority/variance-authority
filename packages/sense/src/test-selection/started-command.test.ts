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
  '/repo/bin/shimmed': { head: '#!/bin/sh\nbasedir=$(dirname "$0")\nexec node  "$basedir/../tool/cli.js" "$@"\n' },
  '/repo/bin/bare': { head: '#!/bin/sh\nexport NODE_PATH="/a/node_modules"\nif [ -x "$basedir/node" ]; then\n  exec "$basedir/node"  "$basedir/../tool/cli" "$@"\nfi\n' },
  '/repo/tool/cli': { head: '#!/usr/bin/env node\n' },
  '/repo/bin/batch.cmd': { head: '@ECHO off\r\nnode  "%~dp0\\..\\tool\\cli.js" %*\r\n' },
  '/repo/bin/quoted': { head: '#!/bin/sh\nexec node "$basedir_win"/\'../../tool/cli.js\' "$@"\n' },
  '/repo/bin/wrapped': { head: '#!/usr/bin/env bash\ncd tool\nnode cli.js\n' },
  '/repo/steps.sh': { head: 'cd tool\nnode cli.js\n', executable: false },
  '/repo/bin/variable': { head: '#!/bin/sh\n${NODE:-/opt/tool} cli.js\n' },
  '/repo/bin/renamed': { head: '#!/bin/sh\nnodejs cli.js\n' },
  '/repo/bin/native': { head: '#!/bin/sh\nexport NODE_PATH="/a/node_modules"\nexec "$basedir/../tool/built" "$@"\n' },
  '/repo/bin/launched': { head: '#!/usr/bin/env linked\n' },
  '/repo/bin/script': { head: '#!/bin/sh\necho done\n' },
  '/repo/tool/built': { head: '\x7fELF\0' },
  '/repo/bin/packaged': { head: '#!/bin/sh\nnpx --version\n' },
  '/repo/bin/itself': { head: '#!/bin/sh\nitself\ngit status\n' },
  '/repo/bin/untold': { head: 'linked --flag\n' },
  '/repo/bin/installed': { head: '#!/bin/sh\nPATH="/opt/bin:$PATH" tool "$@"\n', real: '/opt/shims/installed' },
  '/repo/bin/npm': { head: '\xcf\xfa\0' },
  '/repo/steps/linked.sh': { head: '# the tool\nlinked --flag\n', executable: false },
  '/repo/bin/set': { head: '#!/usr/bin/env -S MODE=1 node\n' },
  '/repo/packed/package.json': { executable: false },
  '/repo/main.js': { executable: false },
};

/** What the command starts, once every file it asks about was answered from {@link FILES}. */
function programs(file: string, ...args: string[]): string | null | undefined {
  const read = new Map<string, { executable: boolean; real: string; head: string; text?: string } | null>();
  for (;;) {
    const answer = started.programOf({ file, args, shell: false, cwd: root, path: '/repo/bin', node: NODE, root }, read);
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

  it.each(['quoted', 'wrapped', 'variable', 'renamed'])('says a shell script that calls Node may start it, where %s does not say on what', (file) => {
    expect(programs(file)).toBeNull();
    expect(programs('/bin/sh', '-c', `${file} --flag`)).toBeNull();
  });

  it.each([
    [['sh', './steps.sh']], [['sh', '-e', 'steps.sh', 'x']], [['sh', '-c', 'sh ./steps.sh']], [['sh', '-c', 'cd tool && sh ../steps.sh']],
  ])('says a shell handed a script that calls Node may start it: %j', ([file, ...args]) => {
    expect(programs(file!, ...args)).toBeNull();
  });

  it.each([
    ['env', './tool/cli.js'], ['env', 'linked'], ['nice', 'npx', 'tool'], ['env', 'PATH=tool', 'git'], ['env', 'sh'],
    ['packaged'], ['sh', './steps/linked.sh'], ['sh', '-e', './steps/linked.sh'], ['untold'], ['npm', 'test'], ['yarn'],
    ['sh', './bin/script', 'linked'],
  ])('says %s %s may start Node through a program it runs', (file, ...args) => {
    expect(programs(file, ...args)).toBeNull();
  });

  it('judges a script that runs itself once', () => {
    expect(programs('itself')).toBeUndefined();
  });

  it('does not judge what a shell script outside the checkout runs', () => {
    expect(programs('installed', 'status')).toBeUndefined();
  });

  it('asks for the text of no file but a script a shell runs', () => {
    const read = new Map(['/repo/bin/git', '/repo/data.csv', NODE].map((file) => [file, { executable: true, real: file, head: '\0' }]));
    const command = { file: '/repo/bin/git', args: ['/repo/data.csv'], shell: false, cwd: root, path: '', node: NODE, root };
    expect(started.programOf(command, read)).toEqual({ program: undefined });
  });

  it('names a script whose first line sets a variable for Node', () => {
    expect(programs('set')).toBe('/repo/bin/set');
  });

  it('names the script a launcher that is itself a Node program runs', () => {
    expect(programs('launched')).toBe('/repo/bin/launched');
  });

  it.each([
    ['git', 'main.js'], ['git', 'commit', '-m', 'bump node'], ['absent', 'main.js'], ['script'], ['./bin/script'], ['sh', './bin/script'], ['native'], ['git', 'add', './steps.sh'], ['sh', '-c', 'git add ./steps.sh'],
  ])('keeps no start of %s %s', (file, ...args) => {
    expect(programs(file, ...args)).toBeUndefined();
  });

  it.each([
    ['sh'], ['sh', '-s'], ['sh', '-es', './bin/script'], ['sh', '-c', 'sh'], ['sh', './gone.sh'],
    ['env', 'node', 'main.js'], ['timeout', '5', 'node', 'main.js'], ['sh', './bin/script', 'node', 'main.js'],
    ['nice', NODE, 'main.js'], ['nice', '/other/node.exe', 'main.js'], ['git', 'checkout', 'node'],
  ])('says %s handed %s may start Node, and never which program', (file, ...args) => {
    expect(programs(file, ...args)).toBeNull();
  });

  it('knows its own Node by its path, whatever the file is called', () => {
    const command = { file: 'env', args: ['/opt/runtime', 'main.js'], shell: false, cwd: root, path: '', node: '/opt/runtime' };
    expect(started.programOf(command, new Map([['/repo/env', null], ['/opt/runtime', { executable: true, real: '/opt/runtime', head: '' }]]))).toEqual({ program: null });
  });

  it('names no program for a directory whose manifest says what runs', () => {
    expect(programs('node', './packed')).toBeNull();
  });

  it.each([
    'node main.js', 'cd tool && ./cli.js', '(cd tool; node cli.js); node main.js', 'linked --flag', 'git log "$(node main.js)"',
    'git `node main.js`', '"$NODE" main.js', 'env MODE=1 node main.js', 'if true; then linked; fi', 'git log|linked>out.txt', NODE,
    'MODE=1 $NODE main.js', 'git log; "${NODE}" main.js', 'if $NODE main.js; then echo; fi', 'cd tool && MODE=1 ./cli.js',
    '"/my tools/cli.js" init', '/my\\ tools/cli.js', 'PATH="tool:$PATH" cli.js', 'export PATH=tool; git status', 'cd tool && bin/script',
    'pushd tool && ./cli.js', 'cd tool && env MODE=1 ./cli.js', 'eval "$RUN"', '. ./steps', '>out.txt gone', 'gone',
  ])('says the shell line %s may start Node, and never which program', (line) => {
    expect(programs('/bin/sh', '-c', line)).toBeNull();
  });

  it.each([
    'cd tool && git log', 'git log $BRANCH', 'MODE=1 git status', 'git log > out.txt', 'git add *', 'git add ~/file', 'git log "$BRANCH"', 'alias git=linked; git log',
  ])('says the shell line %j may start Node, for only a shell can read it', (line) => {
    expect(programs('/bin/sh', '-c', line)).toBeNull();
  });

  it.each(['git log --format="end"', "git log --format='%H of $1'", 'git status; git log', 'git log\ngit status', 'git init -q && git add .', 'echo node', 'git status', 'git log --format=%H -n 1', './bin/script', '', 'git add ./gone', 'git commit -m bump'])(
    'keeps no start of the shell line %s', (line) => {
      expect(programs('/bin/sh', '-c', line)).toBeUndefined();
    });
});
