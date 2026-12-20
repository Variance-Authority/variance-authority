#!/usr/bin/env node

/**
 * Build the addon, or with `--cli` the `variance` command, and put it where the
 * loader looks. `--target <triple>` cross-compiles one for a release.
 *
 * Both are artifacts of one crate. A build that is not `--published` asks Cargo
 * for the two at once, so the second call finds its artifact compiled; outside
 * CI that compile is incremental.
 *
 * Nothing is compiled when the binary in place was built from the inputs git
 * holds, nor when another worktree of this repository has that binary
 * (`borrow.mjs`).
 */

import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LINKER, PUBLISHED, TARGETS, hostTarget, linkedAt, linkedHere } from './targets.mjs';
import { borrowed, holds, stampOf } from './borrow.mjs';
import { nativeBuildInputs } from './build-inputs.mjs';

const here = dirname(fileURLToPath(import.meta.url));

/** What `cargo` calls the artifact on this host, for a target nobody named. */
const HOST_ARTIFACT = {
  darwin: 'libsense_native.dylib',
  linux: 'libsense_native.so',
  win32: 'sense_native.dll',
}[process.platform];

const at = process.argv.indexOf('--target');
const asked = at === -1 ? undefined : process.argv[at + 1];
const cli = process.argv.includes('--cli');
/** `--published` compiles as the release does, with `PUBLISHED`'s profile, and keeps no binary already on disk. */
const asPublished = process.argv.includes('--published');

if (at !== -1 && (asked === undefined || !(asked in TARGETS))) {
  console.error(`sense: no such target \`${asked}\` — one of ${Object.keys(TARGETS).join(', ')}`);
  process.exit(1);
}

// A host build lands in its own package under `npm/` when we publish one for this
// host: the directory a package manager unpacks, so a checkout and an install
// load the addon by one path. Any other host, such as a musl Linux, gets
// `dist/native/`, the loader's second attempt.
const host = hostTarget();
const published = asked === undefined ? host?.package : TARGETS[asked].package;
const into =
  published === undefined ? join(here, '..', 'dist', 'native') : join(here, '..', 'npm', published);
const artifact = cli ? 'variance.exe' : 'scan.node';
const stamp = join(into, `${artifact}.tree`);

/**
 * Git's identity of the compiled inputs, or nothing when git cannot vouch for it.
 *
 * A change git has not committed to any compiled input — edited,
 * staged or untracked — means the files on disk are not that tree, so the
 * answer is nothing rather than an id that describes something else. A build
 * narrowed by flags, or one that lost the grammars, leaves no stamp either.
 */
function builtFrom() {
  const inputs = nativeBuildInputs(resolve(here, '../../..'));
  return inputs?.clean ? inputs.identity : undefined;
}

/** The glibc a build links against when its subcommand can: the target's floor. */
const wanted = asked === undefined ? host?.glibc : TARGETS[asked].glibc;
const tree = builtFrom();
/** What a build of this tree linked at `glibc`, or against this host, is stamped with. */
const identityAt = (glibc) => tree === undefined ? undefined : `${tree} ${glibc === undefined ? linkedHere() : linkedAt(glibc)}`;
const identity = identityAt(wanted);
/** Every variable Cargo or this script reads that changes what the same inputs compile to. */
const FLAGS = /^(SENSE_TARGET_CPU|(CARGO_(ENCODED_|BUILD_|TARGET_.+_))?RUSTFLAGS|CARGO_PROFILE_RELEASE_.+)$/u;
const plain =
  asked === undefined &&
  !asPublished &&
  !Object.entries(process.env).some(([name, value]) => FLAGS.test(name) && value !== '');
/** Whether the binary in place is the one a stamp of `inputs` was written for. */
const current = (inputs) => plain && inputs !== undefined && holds(join(into, artifact), inputs);

/**
 * `--compiles` answers whether this build would run cargo in CI, as `true` or
 * `false`, and builds nothing. CI asks it before installing the linker: the
 * stamp is this script's, and a binary left on disk by an earlier lookup is
 * not one this build keeps.
 */
if (process.argv.includes('--compiles')) {
  process.stdout.write(`${!current(identity)}\n`);
  process.exit(0);
}

const ci = (process.env['CI'] ?? '') !== '';

/**
 * End here when a binary stamped `inputs` is in place, or in another worktree.
 * CI lays its binaries down itself, and has no other worktree to ask.
 */
function keep(inputs) {
  const held = current(inputs);
  const from = held || ci || !plain || inputs === undefined ? undefined : borrowed(resolve(here, '../../..'), into, artifact, inputs);
  if (!held && from === undefined) return;
  if (cli) installCli();
  console.log(
    held
      ? `sense: ${artifact} at ${join(into, artifact)} was built from inputs ${inputs}, which is unchanged — not rebuilt`
      : `sense: ${artifact} taken from ${from}, which built it from inputs ${inputs}`,
  );
  process.exit(0);
}

keep(identity);

/**
 * `cargo`, from `PATH` first and from rustup's own directory second.
 *
 * The second is what a `yarn build` in a shell that never sourced
 * `~/.cargo/env` needs, and the first is what a CI runner with rustup already
 * on `PATH` has — including Windows, where `HOME` is not the variable holding
 * the home directory and the constructed path is not one.
 *
 * Without one, a host build is skipped: a prebuilt package may hold the binary.
 */
const cargo = [process.env['CARGO'], 'cargo', join(process.env['HOME'] ?? '', '.cargo', 'bin', 'cargo')]
  .filter((candidate) => candidate !== undefined && candidate !== '')
  .find((candidate) => spawnSync(candidate, ['--version'], { stdio: 'ignore' }).status === 0);

if (cargo === undefined) {
  if (asked !== undefined) {
    console.error(`sense: no cargo, so ${asked} cannot be built`);
    process.exit(1);
  }
  console.log('sense: no cargo on PATH, skipping the native scanner');
  process.exit(0);
}

/**
 * The subcommand and triple a target is built with: the one named, or on a
 * glibc Linux the host's own, so the binary CI loads is the one we publish.
 *
 * A target with a glibc floor is linked against that glibc's symbol versions
 * rather than the runner's, which `cargo zigbuild` does from the triple's
 * suffix and writes under the plain triple. Asked for and missing is a failure
 * like a missing target: the binary it would have produced loads on fewer
 * machines than the one we publish, and nothing would say so until a `dlopen`.
 * So is a host build without it in CI, which loads and tests the binary we
 * publish. Elsewhere it links against this machine's glibc, says so, and
 * stamps this host's, which no other glibc's build takes for its own.
 */
const linkable =
  wanted === undefined || spawnSync(cargo, ['zigbuild', '--help'], { stdio: 'ignore' }).status === 0;
if (!linkable && (asked !== undefined || ci)) {
  console.error(
    `sense: ${asked ?? host.triple} links against glibc ${wanted} through \`cargo zigbuild\`, which is not installed`,
  );
  process.exit(1);
}
if (!linkable) {
  keep(identityAt(undefined));
  console.error(
    `sense: no \`cargo zigbuild\`, so this scanner links against this machine's glibc, not the ${wanted} floor we publish`,
  );
}
const floor = linkable ? wanted : undefined;

// The linker the stamp names is the pinned one; a different one builds, says
// so and leaves no stamp, and in CI, which installs the pins, it is a failure.
// Only the binary answers `--version`: `cargo zigbuild --version` is refused
// as an unknown argument. Cargo finds it on `PATH` or beside itself.
const zigbuildVersion = () =>
  ['cargo-zigbuild', join(dirname(cargo), 'cargo-zigbuild')]
    .map((candidate) => spawnSync(candidate, ['--version'], { encoding: 'utf8' }))
    .find((run) => run.status === 0)
    ?.stdout.trim()
    .split(' ')
    .at(-1);
const installed =
  floor === undefined
    ? undefined
    : [
        zigbuildVersion(),
        spawnSync('zig', ['version'], { encoding: 'utf8' }).stdout?.trim(),
      ];
const pinned = installed === undefined || (installed[0] === LINKER.zigbuild && installed[1] === LINKER.zig);
if (!pinned) {
  console.error(
    `sense: linking with cargo-zigbuild ${installed[0]} and zig ${installed[1]}, not the pinned ${LINKER.zigbuild} and ${LINKER.zig}`,
  );
  if (ci) process.exit(1);
}
const target = asked ?? (floor === undefined ? undefined : host.triple);
const subcommand = floor === undefined ? 'build' : 'zigbuild';
const triple = floor === undefined ? target : `${target}.${floor}`;

if (target === undefined && HOST_ARTIFACT === undefined) {
  console.log(`sense: no native scanner for ${process.platform}, skipping`);
  process.exit(0);
}

/** What Cargo is asked for: both artifacts, so that one compile of the crate serves both, or the published one alone. */
const ARTIFACTS = !asPublished
  ? ['--lib', '--bin', 'variance']
  : cli
    ? ['--bin', 'variance', '--features', 'published-cli']
    : ['--lib'];

/**
 * Where Cargo writes. It names an artifact the same whatever it was compiled
 * with, so another build in this checkout could replace ours between Cargo's
 * exit and the copy, and it does not link again for a changed libc or zig. Only
 * builds that would be stamped alike share a directory; CI makes one per job.
 */
const output = join(
  here,
  'target',
  ...(!plain || !pinned
    ? ['custom']
    : ci || process.platform !== 'linux'
      ? []
      : [(floor === undefined ? linkedHere() : linkedAt(floor)).replaceAll(' ', '-')]),
);

/** CI starts with none of this crate's earlier compile, so it would only write the state an incremental build reads. */
const profile = ci || asPublished ? {} : { CARGO_INCREMENTAL: '1' };

/**
 * One `cargo build --release`, optionally narrowed to a microarchitecture.
 *
 * A `target-cpu` changes the code for every crate in the graph, so cargo treats
 * it as a different build and the two do not share artifacts. That is what a
 * measurement of one costs: a full build, not a relink. `SENSE_TARGET_CPU`
 * asks for one, and `scripts/tuned-cost.mjs` drives it.
 */
function build(cpu, extra = []) {
  const flags = [process.env['RUSTFLAGS'] ?? '', cpu === undefined ? '' : `-C target-cpu=${cpu}`]
    .filter((part) => part !== '')
    .join(' ');
  const run = spawnSync(
    cargo,
    [subcommand, '--release', '--target-dir', output, ...ARTIFACTS, ...(triple === undefined ? [] : ['--target', triple]), ...extra],
    { cwd: here, stdio: 'inherit', env: { ...profile, ...process.env, CARGO_BUILD_TARGET: undefined, ...(asPublished ? PUBLISHED : {}), ...(flags === '' ? {} : { RUSTFLAGS: flags }) } },
  );

  return run.status ?? 1;
}

/**
 * Build the scanner, and if the grammars are what stopped it, build it without them.
 *
 * The five tree-sitter grammars are the one part of this crate compiled from C
 * generated by somebody else, by whatever `cc` the machine has. That is a
 * failure mode the rest of the crate does not have, and it is not one to answer
 * by losing the scanner: oxc reads the languages this product is about, and the
 * grammars are a second reader for five more. So a failed build is attempted
 * once again with `--no-default-features`, which drops the grammars and nothing
 * else.
 *
 * What that costs is exactly those five languages: the batch records every
 * Python, Rust, Java, Kotlin and Swift file as unknown, naming the missing
 * grammars as the reason (`read/src/language.rs`). Nothing is
 * skipped silently, and every other answer is the same.
 *
 * It is said loudly, because a binary that is quietly a smaller binary is the
 * thing this repository has already been bitten by once. A second failure is a
 * failure: the grammars were not what was wrong.
 */
function buildScanner(cpu) {
  if (build(cpu) === 0) return true;

  console.error('sense: the build failed — trying again without the tree-sitter grammars');
  const status = build(cpu, ['--no-default-features']);
  if (status !== 0) process.exit(status);

  console.error(
    'sense: built WITHOUT the tree-sitter grammars. Python, Rust, Java, Kotlin and Swift files',
  );
  console.error('sense: will be recorded as unknown: no reader here can parse them.');
  return false;
}

/**
 * Lay `compiled` down, and answer how to stamp it with what it was built from.
 *
 * Copied beside and renamed over, never written in place: macOS keeps the code
 * signature of a binary it has loaded by inode, and a process that loads a
 * Mach-O rewritten under the same inode is killed at `require`.
 *
 * The stamp names the bytes as well as the inputs, so one left beside a binary
 * that replaced them is no claim about it. Git is asked again: an edit or a
 * checkout during the compile may be in the binary.
 */
function place(compiled) {
  mkdirSync(into, { recursive: true });
  const staging = join(into, `${artifact}.${process.pid}`);
  copyFileSync(compiled, staging);
  const claim = plain && pinned && tree !== undefined ? stampOf(staging, identityAt(floor)) : undefined;
  rmSync(stamp, { force: true });
  renameSync(staging, join(into, artifact));
  return () => {
    if (claim !== undefined && builtFrom() === tree) writeFileSync(stamp, `${claim}\n`);
  };
}

function installCli() {
  const installed = join(here, '..', '..', 'cli', 'dist');
  const staging = join(installed, `variance.${process.pid}`);
  mkdirSync(installed, { recursive: true });
  copyFileSync(join(into, artifact), staging);
  chmodSync(staging, 0o755);
  renameSync(staging, join(installed, 'variance'));
}

if (cli) {
  const status = build(undefined, ['--locked']);
  if (status !== 0) process.exit(status);

  const executable = (target === undefined ? process.platform === 'win32' : target.includes('-windows-'))
    ? 'variance.exe'
    : 'variance';
  const compiled = join(output, ...(target === undefined ? [] : [target]), 'release', executable);
  place(compiled)();
  if (asked === undefined) installCli();
  console.log(`variance: native CLI at ${join(into, artifact)}`);
  process.exit(0);
}

const full = buildScanner(process.env['SENSE_TARGET_CPU']);

const from = join(
  output,
  ...(target === undefined ? [] : [target]),
  'release',
  target === undefined ? HOST_ARTIFACT : TARGETS[target].artifact,
);

const vouch = place(from);

if (!existsSync(join(into, 'scan.node'))) process.exit(1);
// The refusal `prepack` makes at publish, made where the binary was built, so a
// binary over its floor fails the build that produced it, in CI as at release.
if (floor !== undefined) {
  const verify = join(here, '..', 'scripts', 'verify-native-pack.mjs');
  const checked = spawnSync(process.execPath, [verify, into, 'scan.node'], { stdio: 'inherit' });
  if (checked.status !== 0) process.exit(checked.status ?? 1);
}
if (full) vouch();
console.log(`sense: native scanner at ${join(into, 'scan.node')}`);
