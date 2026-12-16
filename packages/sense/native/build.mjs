#!/usr/bin/env node

/**
 * Build the native scanner, and put it where the loader looks.
 *
 * `cargo` produces a `cdylib` under its own name and extension; Node loads a
 * `.node`, which is the same Mach-O, ELF or PE object under a different suffix.
 * The copy is the whole build step — there is no bundler here and no generated
 * bindings.
 *
 * Where the copy lands is the one decision this script makes. A platform we
 * publish for has a package under `npm/`, and the binary goes into it: that is
 * the same directory a consumer's package manager unpacks, so this checkout and
 * an install resolve the addon by the identical path and there is no
 * development-only loading path to keep working. A platform we do not publish
 * for has nowhere like that to write, so the binary goes to `dist/native/`,
 * which is the loader's second attempt and this script's only reason to have
 * one: somebody on a musl Linux who compiles gets the addon without a package
 * existing for them.
 *
 * `--target <triple>` cross-compiles, which is how the release matrix fills one
 * package per runner.
 *
 * One binary per platform, built for the floor of it: `rustc` builds
 * `aarch64-apple-darwin` for `apple-m1`, which every Apple Silicon Mac runs.
 * Narrowing that to a later core was measured and did not pay — what a newer
 * machine wants is a different number of workers, which is a runtime decision.
 *
 * `SENSE_TARGET_CPU` appends a `-C target-cpu`, which is the knob that says so
 * again when a generation lands; `scripts/tuned-cost.mjs` is what drives it.
 *
 * A missing toolchain is not a failure of the build: the TypeScript half compiles
 * without it, and a prebuilt package under `npm/` may already hold the binary.
 * What a checkout with neither cannot do is read: seeding, reading, scanning and
 * recording all need this addon, and each fails by name, quoting the loader's
 * refusal, until a toolchain or a prebuilt package provides it. A missing
 * toolchain for a target that was *asked for* is a failure, because somebody
 * asking for one wanted it.
 *
 * The same argument, one level in: a build that fails on the tree-sitter
 * grammars is retried without them rather than given up on. They are five C
 * parsers this crate did not write, compiled by whatever `cc` is here, and
 * dropping them costs five languages while the scanner —
 * git identity, the path set, the oxc parse, resolution, the journey fold —
 * still ships. A build that fails again is a build that failed.
 *
 * The addon and the `variance` command are two artifacts of one crate, and a
 * build that is not `--published` asks Cargo for both at once, so the `--cli`
 * call after it finds its executable compiled. Outside CI it is incremental.
 * A published command is compiled alone, without napi's bindings.
 *
 * Another worktree of this repository that built the same inputs has the same
 * binary: a local build takes that one before it asks for a compiler
 * (`borrow.mjs`).
 *
 * A host build is skipped when the binary already in place was built from the
 * compiled inputs git holds: this directory's tree and the external
 * `record-layout.json` blob compiled by Rust's `include_str!`.
 * `nativeBuildInputs` owns that identity, and a full build writes it, with the
 * glibc floor it linked against, beside the binary as `scan.node.tree`. Git owns what the directory contains;
 * nothing here hashes it again. A directory with uncommitted changes has no
 * tree id that describes it, and neither does a build narrowed by
 * `SENSE_TARGET_CPU`, `RUSTFLAGS` or `CARGO_ENCODED_RUSTFLAGS` (which `cargo`
 * reads first), or one that lost the grammars: each of
 * those builds, and leaves no stamp. That is what lets CI restore a binary and
 * its stamp from a cache and pay nothing for a crate nobody changed, and it
 * says so when it skips.
 */

import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LINKER, PUBLISHED, TARGETS, hostTarget, linkedAt } from './targets.mjs';
import { borrowed } from './borrow.mjs';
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

// A host build lands in its own package when we publish one for this host, and
// in `dist/native/` when we do not.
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
 * answer is nothing rather than an id that describes something else.
 */
function builtFrom() {
  const inputs = nativeBuildInputs(resolve(here, '../../..'));
  return inputs?.clean ? inputs.identity : undefined;
}

/** The glibc a build links against when its subcommand can: the target's floor. */
const wanted = asked === undefined ? host?.glibc : TARGETS[asked].glibc;
const tree = builtFrom();
const identity = tree === undefined || wanted === undefined ? tree : `${tree} ${linkedAt(wanted)}`;
const plain =
  asked === undefined &&
  !asPublished &&
  (process.env['SENSE_TARGET_CPU'] ?? '') === '' &&
  (process.env['RUSTFLAGS'] ?? '') === '' &&
  (process.env['CARGO_ENCODED_RUSTFLAGS'] ?? '') === '';
const stamped = existsSync(stamp) ? readFileSync(stamp, 'utf8').trim() : undefined;
const current = plain && tree !== undefined && existsSync(join(into, artifact));
const fresh = current && stamped === identity;

/**
 * `--compiles` answers whether this build would run cargo, as `true` or
 * `false`, and builds nothing. CI asks it before installing the linker: the
 * stamp is this script's, and a binary left on disk by an earlier lookup is
 * not one this build keeps.
 */
if (process.argv.includes('--compiles')) {
  process.stdout.write(`${!fresh}\n`);
  process.exit(0);
}

if (fresh) {
  if (cli) installCli();
  console.log(
    `sense: ${artifact} at ${join(into, artifact)} was built from inputs ${identity}, ` +
      'which is unchanged — not rebuilt',
  );
  process.exit(0);
}

const ci = (process.env['CI'] ?? '') !== '';
if (plain && !ci && identity !== undefined) {
  const from = borrowed(resolve(here, '../../..'), into, artifact, identity);
  if (from !== undefined) {
    if (cli) installCli();
    console.log(`sense: ${artifact} taken from ${from}, which built it from inputs ${identity}`);
    process.exit(0);
  }
}

/**
 * `cargo`, from `PATH` first and from rustup's own directory second.
 *
 * The second is what a `yarn build` in a shell that never sourced
 * `~/.cargo/env` needs, and the first is what a CI runner with rustup already
 * on `PATH` has — including Windows, where `HOME` is not the variable holding
 * the home directory and the constructed path is not one.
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
 * stamps the bare tree, which a floored build never takes for its own.
 */
const linkable =
  wanted === undefined || spawnSync(cargo, ['zigbuild', '--help'], { stdio: 'ignore' }).status === 0;
if (!linkable && (asked !== undefined || ci)) {
  console.error(
    `sense: ${asked ?? host.triple} links against glibc ${wanted} through \`cargo zigbuild\`, which is not installed`,
  );
  process.exit(1);
}
if (!linkable && current && stamped === tree) {
  console.log(
    `sense: native scanner at ${join(into, 'scan.node')} was built from inputs ${tree} ` +
      "on this machine's glibc, which is unchanged — not rebuilt",
  );
  process.exit(0);
}
if (!linkable) {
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

/** CI starts with none of this crate's earlier compile, so it would only write the state an incremental build reads. */
const profile = ci || asPublished ? {} : { CARGO_INCREMENTAL: '1' };

/**
 * One `cargo build --release`, optionally narrowed to a microarchitecture.
 *
 * A `target-cpu` changes the code for every crate in the graph, so cargo treats
 * it as a different build and the two do not share artifacts. That is what a
 * measurement of one costs: a full build, not a relink.
 */
function build(cpu, extra = []) {
  const flags = [process.env['RUSTFLAGS'] ?? '', cpu === undefined ? '' : `-C target-cpu=${cpu}`]
    .filter((part) => part !== '')
    .join(' ');
  const run = spawnSync(
    cargo,
    [subcommand, '--release', ...ARTIFACTS, ...(triple === undefined ? [] : ['--target', triple]), ...extra],
    { cwd: here, stdio: 'inherit', env: { ...profile, ...process.env, ...(asPublished ? PUBLISHED : {}), ...(flags === '' ? {} : { RUSTFLAGS: flags }) } },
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
 * grammars as the reason (`read_any.rs`). Nothing is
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

function installCli() {
  const installed = join(here, '..', '..', 'cli', 'dist');
  const staging = join(installed, `variance.${process.pid}`);
  mkdirSync(installed, { recursive: true });
  copyFileSync(join(into, artifact), staging);
  chmodSync(staging, 0o755);
  renameSync(staging, join(installed, 'variance'));
}

if (cli) {
  rmSync(stamp, { force: true });
  const status = build(undefined, ['--locked']);
  if (status !== 0) process.exit(status);

  const executable = (target === undefined ? process.platform === 'win32' : target.includes('-windows-'))
    ? 'variance.exe'
    : 'variance';
  const compiled = join(here, 'target', ...(target === undefined ? [] : [target]), 'release', executable);
  mkdirSync(into, { recursive: true });
  const staging = join(into, `${artifact}.${process.pid}`);
  copyFileSync(compiled, staging);
  renameSync(staging, join(into, artifact));
  if (plain && identity !== undefined) writeFileSync(stamp, `${identity}\n`);
  if (asked === undefined) installCli();
  console.log(`variance: native CLI at ${join(into, artifact)}`);
  process.exit(0);
}

// Removed before building, so a build that fails or narrows leaves no claim
// about what the binary in place was built from.
rmSync(stamp, { force: true });
const full = buildScanner(process.env['SENSE_TARGET_CPU']);

const from = join(
  here,
  'target',
  ...(target === undefined ? [] : [target]),
  'release',
  target === undefined ? HOST_ARTIFACT : TARGETS[target].artifact,
);

mkdirSync(into, { recursive: true });
// Copied beside and renamed over, never written in place: macOS keeps the code
// signature of a binary it has loaded by inode, and a process that loads a
// Mach-O rewritten under the same inode is killed at `require`.
const staging = join(into, `scan.node.${process.pid}`);
copyFileSync(from, staging);
renameSync(staging, join(into, 'scan.node'));

if (!existsSync(join(into, 'scan.node'))) process.exit(1);
// The refusal `prepack` makes at publish, made where the binary was built, so a
// binary over its floor fails the build that produced it, in CI as at release.
if (floor !== undefined) {
  const verify = join(here, '..', 'scripts', 'verify-native-pack.mjs');
  const checked = spawnSync(process.execPath, [verify, into, 'scan.node'], { stdio: 'inherit' });
  if (checked.status !== 0) process.exit(checked.status ?? 1);
}
if (plain && full && pinned && tree !== undefined) writeFileSync(stamp, `${floor === undefined ? tree : identity}\n`);
console.log(`sense: native scanner at ${join(into, 'scan.node')}`);
