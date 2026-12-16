import { execFileSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const NATIVE = 'packages/sense/native';
const made: string[] = [];
afterEach(() => { for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true }); });

/**
 * Cargo, as far as the build script sees it: both artifacts in the target
 * directory, holding the host and flags they were compiled with. It keeps an
 * artifact Cargo would call fresh, which is one of the same flags: Cargo does
 * not see a changed glibc. `DURING` runs before the artifacts are written and
 * `AFTER` between Cargo's exit and the script's copy.
 */
const CARGO = `#!/usr/bin/env node
const { execSync } = require('node:child_process');
const { existsSync, mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const args = process.argv.slice(2);
if (args[0] === '--version') process.exit(0);
if (args[0] === 'zigbuild') process.exit(1);
const { DURING, AFTER, HOST = 'host', RUSTFLAGS = '', ...env } = process.env;
if (DURING) execSync(DURING, { env: { ...env, HOST }, stdio: 'inherit' });
const at = args.indexOf('--target-dir');
const out = join(at === -1 ? 'target' : args[at + 1], 'release');
mkdirSync(out, { recursive: true });
const flags = join(out, 'flags');
if (!existsSync(flags) || readFileSync(flags, 'utf8') !== RUSTFLAGS) {
  for (const name of ['libsense_native.so', 'variance']) writeFileSync(join(out, name), (HOST + ' ' + RUSTFLAGS).trim());
  writeFileSync(flags, RUSTFLAGS);
}
if (AFTER) execSync(AFTER, { env: { ...env, HOST }, stdio: 'inherit' });
`;

/** A Linux x64 host on the glibc `GLIBC` names, or on musl when it names none. */
const HOST = `
Object.defineProperty(process, 'platform', { value: 'linux' });
Object.defineProperty(process, 'arch', { value: 'x64' });
const header = process.env.GLIBC ? { glibcVersionRuntime: process.env.GLIBC } : {};
process.report.getReport = () => ({ header });
`;

/** A repository holding the real build scripts, a second worktree of it, and a build in either. */
function fixture() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'va-native-build-')));
  made.push(root);
  const main = join(root, 'main');
  const branch = join(root, 'branch');
  const native = join(main, NATIVE);
  mkdirSync(native, { recursive: true });
  for (const name of ['build.mjs', 'borrow.mjs', 'build-inputs.mjs', 'targets.mjs']) cpSync(resolve(NATIVE, name), join(native, name));
  writeFileSync(join(native, '.gitignore'), 'target\n');
  writeFileSync(join(main, 'packages/sense/record-layout.json'), '{}\n');
  const git = (...args: string[]) => execFileSync('git', args, { cwd: main, stdio: 'pipe' });
  git('init', '-q');
  git('add', '.');
  git('-c', 'user.email=test@example.invalid', '-c', 'user.name=Test', 'commit', '-qm', 'base');
  git('worktree', 'add', '-q', branch, '-b', 'branch');
  const cargo = join(root, 'cargo.cjs');
  writeFileSync(cargo, CARGO);
  chmodSync(cargo, 0o755);
  const host = join(root, 'host.cjs');
  writeFileSync(host, HOST);

  const command = (tree: string) => `"${process.execPath}" --require "${host}" "${join(tree, NATIVE, 'build.mjs')}"`;
  const build = (tree: string, env: Record<string, string> = {}, args: string[] = []) => {
    const { CI: _ci, RUSTFLAGS: _flags, CARGO_ENCODED_RUSTFLAGS: _encoded, SENSE_TARGET_CPU: _cpu, ...rest } = process.env;
    return execFileSync(process.execPath, ['--require', host, join(tree, NATIVE, 'build.mjs'), ...args], {
      env: { ...rest, CARGO: cargo, ...env }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    });
  };
  const holds = (tree: string, artifact = 'scan.node') => readFileSync(join(tree, 'packages/sense/npm/linux-x64-gnu', artifact), 'utf8');
  return { main, branch, command, build, holds };
}

const ARTIFACTS: [string, string[]][] = [['scan.node', []], ['variance.exe', ['--cli']]];

describe.each(ARTIFACTS)('a worktree takes %s only when a build of its own would make it', (artifact, args) => {
  it('takes the one a worktree on the same host built', () => {
    const { main, branch, build, holds } = fixture();
    const glibc = { GLIBC: '2.39', HOST: 'glibc 2.39' };
    build(main, glibc, args);
    expect(build(branch, glibc, args)).toContain(`taken from ${main}`);
    expect(holds(branch, artifact)).toBe('glibc 2.39');
    expect(existsSync(join(branch, NATIVE, 'target'))).toBe(false);
    expect(build(branch, glibc, args)).toContain('not rebuilt');
  });

  it.each([
    ['musl', { HOST: 'musl' }],
    ['an older glibc', { GLIBC: '2.31', HOST: 'glibc 2.31' }],
  ])('builds its own on %s, in a second worktree and in the same one', (_name, other) => {
    const { main, branch, build, holds } = fixture();
    build(main, { GLIBC: '2.39', HOST: 'glibc 2.39' }, args);
    build(branch, other, args);
    expect(holds(branch, artifact)).toBe(other.HOST);
    build(main, other, args);
    expect(holds(main, artifact)).toBe(other.HOST);
  });

  it('refuses the binary of a custom build that replaced the one the stamp names', () => {
    const { main, branch, command, build, holds } = fixture();
    build(main, { RUSTFLAGS: '-C custom', DURING: [command(main), ...args].join(' ') }, args);
    expect(holds(main, artifact)).toBe('host -C custom');
    build(branch, {}, args);
    expect(holds(branch, artifact)).toBe('host');
    build(main, {}, args);
    expect(holds(main, artifact)).toBe('host');
  });

  it.each(['RUSTFLAGS', 'CARGO_BUILD_RUSTFLAGS', 'CARGO_TARGET_X86_64_UNKNOWN_LINUX_GNU_RUSTFLAGS', 'CARGO_PROFILE_RELEASE_OPT_LEVEL'])('leaves a binary compiled under %s where it is', (variable) => {
    const { main, branch, build } = fixture();
    build(main, { [variable]: '1' }, args);
    expect(build(branch, {}, args)).not.toContain('taken from');
    expect(build(main, {}, args)).not.toContain('not rebuilt');
  });

  it('leaves a binary whose inputs were edited and committed while it compiled', () => {
    const { main, branch, build } = fixture();
    const crate = join(main, NATIVE);
    const edit = `cd "${crate}" && echo edited > lib.rs && git add . && git -c user.email=test@example.invalid -c user.name=Test commit -qm edit`;
    build(main, { DURING: edit }, args);
    expect(existsSync(join(main, 'packages/sense/npm/linux-x64-gnu', `${artifact}.tree`))).toBe(false);
    expect(build(branch, {}, args)).not.toContain('taken from');
  });

  it('lays down its own compile when a custom build ends before the copy', () => {
    const { main, branch, command, build, holds } = fixture();
    build(main, { AFTER: `RUSTFLAGS="-C custom" ${[command(main), ...args].join(' ')}` }, args);
    expect(holds(main, artifact)).toBe('host');
    build(branch, {}, args);
    expect(holds(branch, artifact)).toBe('host');
  });
});
