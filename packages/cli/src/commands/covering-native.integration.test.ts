/// <depends path="../bin.ts" />
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { digestString } from '@variance-authority/core/format';
import { INSTRUMENTATION_ID } from '@variance-authority/sense/instrument';
import { encodeAsSetExecutionIndex } from '@variance-authority/sense/execution';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { localRecordOf } from '@variance-authority/sense/commit-runs';
import { writeTestCoverage } from '@variance-authority/sense/coverage';
import { expect, it } from 'vitest';
import { checkout, run } from './ask-packages.fixture.js';

const manifest = new URL('../../package.json', import.meta.url);
const { bin } = JSON.parse(readFileSync(manifest, 'utf8')) as { bin: { variance: string } };
const executable = fileURLToPath(new URL(bin.variance, manifest));
const nodeEntry = fileURLToPath(new URL('../../dist/bin.js', import.meta.url));

it.each([[], ['--format', 'refs'], ['--format', 'json']])('refuses a test file as one through the package bin %s %s', (...flags) => {
  const previous = process.cwd();
  const test = 'packages/lib/src/greet.test.ts';
  const root = checkout({});
  try {
    const recording = join(root, 'record.bin');
    writeFileSync(recording, encodeAsSetExecutionIndex({
      tests: [{ id: 'greets', file: test, name: 'greets by name', stopped: false }],
      modules: [{ file: 'packages/lib/src/greet.ts', blocks: [
        { kind: 'function', name: 'greet', path: 'entry', startLine: 1, endLine: 3, source: true, crossings: [{ test: 0, distance: 0 }] },
      ] }],
    }));
    const said = spawnSync(executable, ['covering', '--file', test, '--execution', recording, ...flags], { cwd: root, encoding: 'utf8' });
    expect(said.status).toBe(2);
    expect(`${said.stdout}${said.stderr}`).toContain(`\`${test}\` is a test file: the record holds its 1 case`);
    expect(`${said.stdout}${said.stderr}`).not.toContain('never loaded');
  } finally {
    process.chdir(previous);
    rmSync(root, { recursive: true, force: true });
  }
});

it.each([
  { flags: ['--format', 'refs'], contains: 'recorded ranges' },
  { flags: ['--line', '2', '--format', 'refs'], contains: 'line 2' },
  { flags: ['--line', '1-3', '--format', 'refs'], contains: 'lines 1-3' },
  { flags: ['--function', 'greet', '--format', 'refs'], contains: 'function greet' },
  { flags: ['--format', 'json'], contains: '"ranges": [' },
  { flags: [], contains: 'named tests in 2 test files' },
  { flags: ['--limit', '1'], contains: 'the next 1:' },
  { flags: ['--format', 'refs'], recording: 'local', contains: 'recorded ranges' },
  { flags: ['--suite', 'unit', '--line', '2', '--format', 'refs'], recording: 'suite', contains: 'line 2' },
  { flags: ['--line', '5', '--format', 'refs'], runState: true, contains: 'inside only while the module evaluated' },
  { flags: ['--function', 'greet', '--format', 'refs'], runState: true, contains: 'stopped first' },
  { flags: ['--format', 'refs'], runState: true, contains: 'hole, stopped first' },
  { flags: ['--line', '5', '--format', 'json'], runState: true, contains: '"state": "loaded"' },
  { flags: ['--format', 'json'], runState: true, contains: '"loaded": true' },
  { flags: ['--line', '5'], runState: true, contains: 'ran only while the module evaluated' },
  { flags: ['--function', 'greet'], runState: true, contains: 'No case ran a part' },
  { flags: [], runState: true, contains: 'ran it only while their file imported it' },
  { flags: ['--line', '5', '--format', 'refs'], runState: true, mocks: 'one', contains: 'line 5 loaded: 1*' },
  { flags: ['--line', '5', '--format', 'refs'], runState: true, mocks: 'both', contains: 'line 5: none' },
  { flags: ['--offset', '1'], runState: true, mocks: 'one', contains: '`--offset` 1 is past the last of 1 row.' },
])('covers $flags from $recording with run state $runState and mocks $mocks through the package bin with Node absent from PATH', async ({ flags, contains, recording: kind, runState, mocks }) => {
  const previous = process.cwd();
  const file = 'packages/lib/src/greet.ts';
  const a = 'packages/lib/src/greet.test.ts';
  const b = 'apps/app/src/hello.test.ts';
  const c = 'packages/lib/src/type-only.test.ts';
  const root = checkout({
    ...(kind === 'suite' ? { 'variance.config.json': JSON.stringify({ suites: { unit: { kind: 'unit' } } }) } : {}),
    ...(runState ? {
      [a]: "import { greet } from './greet.js';\nexport const message = greet('a');\n" + (mocks === 'both' ? "vi.mock('./greet.js');\n" : ''),
      [b]: "import { greet } from '@acme/lib';\nexport const message = greet('b');\n" + (mocks === undefined ? '' : "vi.mock('@acme/lib');\n"),
      [c]: "import type { greet } from './greet.js';\nexport type Greeting = typeof greet;\n",
    } : {}),
  });
  try {
    const recording = kind === undefined ? join(root, 'record.bin') : testCoverageFile(root, kind === 'suite' ? { suite: 'unit' } : {});
    if (runState) expect((await run(['index', '--wait'])).code).toBe(0);
    const index = encodeAsSetExecutionIndex({
      tests: [
        { id: `${a} > greets by name`, file: a, name: 'greets by name', stopped: false },
        { id: 'other', file: b, name: 'says hello', stopped: runState === true },
        ...(runState ? [{ id: 'typed', file: c, name: 'only uses the type', stopped: true }] : []),
      ],
      modules: [{ file, blocks: [
        { kind: 'function', name: 'greet', path: 'entry', startLine: 1, endLine: 3, source: true, crossings: [
          { test: 0, distance: 0 }, ...(runState ? [] : [{ test: 1, distance: 0 }]),
        ] },
        { kind: 'branch', name: 'greet', path: 'if#0/then', startLine: 2, endLine: 2, source: true, crossings: [] },
        ...(runState ? [{ kind: 'branch' as const, name: 'load', path: 'load', startLine: 5, endLine: 5, source: true, loaded: true, crossings: [] }] : []),
      ] }],
    });
    if (kind === undefined) writeFileSync(recording, index);
    else {
      mkdirSync(dirname(recording), { recursive: true });
      await writeTestCoverage(recording, {
        version: 3,
        instrumentation: INSTRUMENTATION_ID,
        commit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
        tests: [a, b].map((file) => ({ file, complete: true, preconditions: [] })),
        modules: [{ file, instrumented: true, sourceDigest: digestString(readFileSync(file, 'utf8')), blocks: [
          { ordinal: 0, kind: 'module', name: file, path: 'module', digest: digestString(file), startLine: 1, endLine: 3, source: true, testFiles: [a, b] },
        ] }],
      }, { index });
    }
    const empty = join(root, 'empty-path');
    mkdirSync(empty);
    const env = { ...process.env, npm_config_user_agent: '' };
    const args = ['covering', '--file', file, ...(kind === undefined ? ['--execution', recording] : []), ...flags];
    const expected = spawnSync(process.execPath, [nodeEntry, ...args], { cwd: root, env, encoding: 'utf8' });
    expect(expected.error).toBeUndefined();
    expect(expected.status, expected.stderr).toBe(0);
    expect(expected.stdout).toContain(contains);
    const actual = spawnSync(executable, args, { cwd: root, env: { ...env, PATH: empty }, encoding: 'utf8' });
    expect(actual.error).toBeUndefined();
    expect([actual.status, actual.stdout, actual.stderr]).toEqual([expected.status, expected.stdout, expected.stderr]);
    if (kind !== undefined) {
      // A run over uncommitted edits stands over the record, and only Node lays the two together.
      writeFileSync(localRecordOf(recording), '');
      expect(spawnSync(executable, args, { cwd: root, env: { ...env, PATH: empty }, encoding: 'utf8' }).status).toBe(127);
    }
  } finally {
    process.chdir(previous);
    rmSync(root, { recursive: true, force: true });
  }
});

it.each([
  ['--line', '3', '--format', 'refs'],
  ['--line', '2-4', '--format', 'refs'],
  ['--function', 'greet', '--format', 'refs'],
  ['--line', '3', '--format', 'json'],
  ['--line', '3'],
])('answers through the package bin for a file whose comment leaves a function out, %s %s %s %s', async (...flags) => {
  const previous = process.cwd();
  const file = 'packages/lib/src/greet.ts';
  const root = checkout({ [file]: "export const greet = () => 'a';\n// variance-disable\nexport const quiet = () => 'b';\n// variance-enable\n" });
  try {
    expect((await run(['index', '--wait'])).code).toBe(0);
    const recording = join(root, 'record.bin');
    writeFileSync(recording, encodeAsSetExecutionIndex({
      tests: [{ id: 'greets', file: 'packages/lib/src/greet.test.ts', name: 'greets by name', stopped: false }],
      modules: [{ file, blocks: [
        { kind: 'module', name: '', path: 'module', startLine: 1, endLine: 4, source: true, loaded: true, crossings: [] },
        { kind: 'function', name: 'greet', path: 'greet', startLine: 1, endLine: 1, source: true, crossings: [{ test: 0, distance: 0 }] },
      ] }],
    }));
    const args = ['covering', '--file', file, '--execution', recording, ...flags];
    const expected = spawnSync(process.execPath, [nodeEntry, ...args], { cwd: root, encoding: 'utf8' });
    const actual = spawnSync(executable, args, { cwd: root, encoding: 'utf8' });
    expect(expected.status, expected.stderr).toBe(0);
    expect(expected.stdout).not.toMatch(/left out|leftOut/);
    expect([actual.status, actual.stdout]).toEqual([expected.status, expected.stdout]);
  } finally {
    process.chdir(previous);
    rmSync(root, { recursive: true, force: true });
  }
});

it.each([
  { flags: [], contains: '0 named tests, and 1 more that ran it only while their file imported it' },
  { flags: ['--line', '5'], contains: 'e2e/smoke.spec.ts' },
  { flags: ['--format', 'json'], contains: '"file": "e2e/smoke.spec.ts"' },
  { flags: ['--format', 'refs'], contains: '5 loaded: 1*' },
  // A file the walk finds importing the module is no loader where the record names the loaders and not it.
  { flags: ['--format', 'refs'], importer: true, contains: '5 loaded: 1*\n' },
  { flags: ['--format', 'json'], importer: true, contains: '"file": "e2e/smoke.spec.ts"', lacks: '"file": "e2e/greet.spec.ts"' },
  // A file that mocks the module leaves the spec's load where the record names the spec as its loader.
  { flags: ['--format', 'refs'], importer: 'mocks', contains: '5 loaded: 1*\n' },
  { flags: ['--format', 'json'], importer: 'mocks', contains: '"file": "e2e/smoke.spec.ts"', lacks: '"file": "e2e/greet.spec.ts"' },
  // A file the record names as a loader that mocks the module ran the mock, not the module.
  { flags: ['--format', 'refs'], importer: 'mocks', loadedBy: 'both', contains: '5 loaded: 1*\n' },
  { flags: ['--format', 'json'], importer: 'mocks', loadedBy: 'both', contains: '"file": "e2e/smoke.spec.ts"', lacks: '"file": "e2e/greet.spec.ts"' },
  // A region names the files its own loaded set holds, not every file that loaded the module.
  { flags: ['--format', 'refs'], loadedBy: 'region', contains: '5 loaded: 1*\n' },
  { flags: ['--format', 'json'], loadedBy: 'region', contains: '"file": "e2e/smoke.spec.ts"', lacks: '"file": "e2e/other.spec.ts"' },
  // Two functions of one line are two regions, each with the loaders of its own.
  { flags: ['--function', 'load', '--format', 'refs'], loadedBy: 'twin', contains: 'loaded: 1*\n', lacks: '2*' },
  { flags: ['--function', 'load', '--format', 'json'], loadedBy: 'twin', contains: '"file": "e2e/smoke.spec.ts"', lacks: '"file": "e2e/other.spec.ts"' },
  // A mock anywhere in the graph copies the regions, which leaves each with the loaders of its own.
  { flags: ['--function', 'load', '--format', 'refs'], loadedBy: 'twin', stranger: true, contains: 'loaded: 1*\n', lacks: '2*' },
  { flags: ['--function', 'load', '--format', 'json'], loadedBy: 'twin', stranger: true, contains: '"file": "e2e/smoke.spec.ts"', lacks: '"file": "e2e/other.spec.ts"' },
  // `--where` lists the kept cases of the same answer: the case it keeps here loaded the module, not this region.
  { flags: ['--function', 'load', '--where', 'flags:open=no', '--format', 'json'], loadedBy: 'twin', contains: '"tests": []', lacks: '"file": "e2e/other.spec.ts"' },
  { flags: ['--line', '5', '--where', 'flags:open=no', '--format', 'json'], loadedBy: 'region', contains: '"tests": []', lacks: '"file": "e2e/other.spec.ts"' },
])('names the e2e spec whose run loaded a module it never imported, $flags, importer $importer, loaded by $loadedBy, mocked elsewhere $stranger', async ({ flags, contains, importer, lacks, loadedBy, stranger }) => {
  const previous = process.cwd();
  const file = 'packages/lib/src/greet.ts';
  const spec = 'e2e/smoke.spec.ts';
  const importing = 'e2e/greet.spec.ts';
  const other = 'e2e/other.spec.ts';
  const extra = importer ? importing : loadedBy === 'region' || loadedBy === 'twin' ? other : undefined;
  const [kind, named] = loadedBy === 'twin' ? ['function' as const, ['load', 'twin']] : ['branch' as const, ['load']];
  // The spec reaches the module through the page it opens, never through an import, so no walk of the graph finds it.
  const root = checkout({
    'variance.config.json': JSON.stringify({ suites: { e2e: { kind: 'e2e' } } }),
    [spec]: "export const opened = 'the page';\n",
    [other]: "export const opened = 'another page';\n",
    ...(stranger ? { 'e2e/stranger.ts': 'export const met = 1;\n', 'e2e/stranger.spec.ts': "import { met } from './stranger.js';\nvi.mock('./stranger.js');\nexport const seen = met;\n" } : {}),
    ...(importer ? { [importing]: "import { greet } from '../packages/lib/src/greet.js';\nexport const message = greet('a');\n" + (importer === 'mocks' ? "vi.mock('../packages/lib/src/greet.js');\n" : '') } : {}),
  });
  try {
    expect((await run(['index', '--wait'])).code).toBe(0);
    const recording = testCoverageFile(root, { suite: 'e2e' });
    const open = (value: string) => (flags.includes('--where') ? { said: JSON.stringify({ said: [['flags:open', JSON.stringify(value), `${spec}:1`, 1]] }) } : {});
    const index = encodeAsSetExecutionIndex({
      tests: [
        { id: `${spec} > opens the page`, file: spec, name: 'opens the page', stopped: false, ...open('yes') },
        ...(extra === undefined ? [] : [{ id: `${extra} > greets`, file: extra, name: 'greets', stopped: false, ...open('no') }]),
      ],
      modules: [{ file, blocks: named.map((name) => (
        { kind, name, path: 'load', startLine: 5, endLine: 5, source: true, loaded: true, crossings: [] })) }],
    });
    mkdirSync(dirname(recording), { recursive: true });
    await writeTestCoverage(recording, {
      version: 3,
      instrumentation: INSTRUMENTATION_ID,
      commit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
      tests: [spec, ...(extra === undefined ? [] : [extra])].map((one) => ({ file: one, complete: true, preconditions: [] })),
      modules: [{ file, instrumented: true, sourceDigest: digestString(readFileSync(file, 'utf8')), blocks: [
        { ordinal: 0, kind: 'module', name: file, path: 'module', digest: digestString(file), startLine: 1, endLine: 3, source: true, testFiles: [spec], loadedBy: extra === undefined || loadedBy === undefined ? [spec] : [extra, spec] },
        ...(loadedBy === 'region' || loadedBy === 'twin' ? named.map((name, at) => (
          { ordinal: at + 1, kind, name, path: 'load', digest: digestString(name), startLine: 5, endLine: 5, source: true, testFiles: [at === 0 ? spec : other], loadedBy: [at === 0 ? spec : other] })) : []),
      ] }],
    }, { index });
    const env = { ...process.env, npm_config_user_agent: '' };
    const args = ['covering', '--file', file, '--suite', 'e2e', ...flags];
    const expected = spawnSync(process.execPath, [nodeEntry, ...args], { cwd: root, env, encoding: 'utf8' });
    expect(expected.status, expected.stderr).toBe(0);
    expect(expected.stdout).toContain(contains);
    if (lacks !== undefined) expect(expected.stdout).not.toContain(lacks);
    // Of a local record the native binary answers refs alone; text and json are Node's.
    if (!flags.includes('refs')) return;
    const empty = join(root, 'empty-path');
    mkdirSync(empty);
    const actual = spawnSync(executable, args, { cwd: root, env: { ...env, PATH: empty }, encoding: 'utf8' });
    expect([actual.status, actual.stdout, actual.stderr]).toEqual([expected.status, expected.stdout, expected.stderr]);
  } finally {
    process.chdir(previous);
    rmSync(root, { recursive: true, force: true });
  }
});
