// compass: variance-authority.reach.story
/**
 * A Cargo suite's stories, asked for by `VARIANCE_AUTHORITY_STORY` as every
 * runner's are.
 *
 * rustc places a guard on every basic block of the workspace's crates
 * (SanitizerCoverage, on stable rustc), and `rust/variance_tape.rs`, linked
 * into each executable, appends each guard hit to its process's tape. The addon's
 * `rustStories` places each guard by the executable's line tables onto the
 * regions the Rust cut names, and answers each test's story in the format
 * every reader of stories reads. Only the test's own process is told: a process
 * it starts writes a tape of its own, which is not read.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync } from 'node:fs';
import { endianness } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { native } from '../addon.js';
import { digestString } from '../digest.js';
import format from '../story/format.cjs';
import storyBytes from '../story/story-bytes.cjs';
import caseOwner from './case-owner.cjs';
import { whyAbsent } from './native-modules.js';

/** Where a test's process writes its tape, as `rust/variance_tape.rs` reads it. */
const TAPE_VARIABLE = 'VARIANCE_AUTHORITY_TAPE';

/** The flags that tape a build, and the lines that run before the compiler to keep it on the host. */
export interface Tape {
  readonly flags: string[];
  readonly prelude: string;
}

/**
 * The rustc flags that tape every basic block, the tape's runtime compiled into
 * `target` by the workspace's own rustc, run where Cargo runs, for its host:
 * a test is taped as it runs, and only the host runs it.
 */
export function tapeFlags(target: string, cwd: string): Tape {
  if (process.platform === 'win32') throw new Error('variance cargo: a Rust test\'s story is taped through the C library, which Windows builds do not link');
  if (endianness() !== 'LE') throw new Error('variance cargo: a Rust test\'s tape is read as little-endian words, which this machine does not write');
  const runtime = fileURLToPath(new URL('../../rust/variance_tape.rs', import.meta.url));
  // The compiler Cargo runs, `RUSTC` where it is set, so the object links with what it compiles.
  const compiler = process.env['RUSTC'] || 'rustc';
  // The object is the runtime's and the compiler's: another toolchain compiles it again.
  const rustc = execFileSync(compiler, ['-vV'], { cwd, encoding: 'utf8' });
  const host = /^host: (\S+)$/m.exec(rustc)?.[1];
  if (host === undefined) throw new Error(`variance cargo: ${compiler} -vV names no host to tape a build for`);
  const object = join(target, `variance-tape-${digestString(readFileSync(runtime, 'utf8') + rustc).split(':')[1]!.slice(0, 8)}.o`);
  if (!existsSync(object)) {
    mkdirSync(target, { recursive: true });
    // Compiled beside it and moved in whole, so a compile cut short leaves no object to link.
    const compiling = `${object}.${process.pid}`;
    execFileSync(compiler, ['--edition', '2021', '--crate-type', 'lib', '--emit', 'obj', '-O', '-C', 'panic=abort', '-o', compiling, runtime], { cwd, stdio: ['ignore', 'ignore', 'inherit'] });
    renameSync(compiling, object);
  }
  const flags = [
    '-C passes=sancov-module',
    '-C llvm-args=-sanitizer-coverage-level=3',
    '-C llvm-args=-sanitizer-coverage-trace-pc-guard',
    '-C llvm-args=-sanitizer-coverage-pc-table',
    // Every block, not those the blocks around it leave no doubt of: a loop's body is often one of those.
    '-C llvm-args=-sanitizer-coverage-prune-blocks=0',
    // A guard is placed by its line, which a profile without debug information does not keep.
    '-C debuginfo=line-tables-only',
    `-C link-arg=${object}`,
  ];
  return { flags, prelude: hostOnly(host) };
}

/**
 * Shell lines that refuse a rustc call for any platform but `host`, however Cargo
 * was told of it, by `--target`, `CARGO_BUILD_TARGET` or its config: the object
 * the build links is the host's, and a test built for another is not run here.
 */
export function hostOnly(host: string): string {
  const refuse = `{ echo "variance cargo: a Rust test's story is taped on the machine that runs it, ${host}, and Cargo builds for $target" >&2; exit 1; }`;
  return [
    'at=',
    'for arg in "$@"; do',
    '  target=',
    '  case "$at" in --target) target=$arg ;; esac',
    '  case "$arg" in --target=*) target=${arg#--target=} ;; esac',
    `  [ -z "$target" ] || [ "$target" = '${host}' ] || ${refuse}`,
    '  at=$arg',
    'done',
    '',
  ].join('\n');
}

/** What a test process is told beside its counters: where its tape goes. */
export function taping(directory: string): NodeJS.ProcessEnv {
  return { [TAPE_VARIABLE]: directory };
}

/** One test as it ran: its name, its crate, where its process wrote, and that process's id. */
export interface Taped {
  readonly name: string;
  readonly crate: string;
  readonly directory: string;
  readonly pid: number | undefined;
}

/** Each test's story of `testFile`, written to `directory` under the key its journal is written under. */
export function writeStories(directory: string, root: string, testFile: string, ran: readonly Taped[]): void {
  const rustStories = native()?.rustStories;
  if (rustStories === undefined) throw new Error(`writing a Rust test's story requires the Sense native addon: ${whyAbsent('rustStories')}`);
  const stories = rustStories(root, testFile, ran.map((test) => ({ name: test.name, directory: test.directory, pid: test.pid ?? 0, crateName: test.crate })));
  const write = format.storyWriter(directory);
  const untold: string[] = [];
  stories.forEach((story, at) => {
    if (story === null) untold.push(ran[at]!.name);
    else write(caseOwner.packCase(testFile, ran[at]!.name, String(at)), storyBytes.laid(Buffer.from(story.header), story.visits));
  });
  if (untold.length > 0) process.stderr.write(`variance cargo: ${untold.length} of ${ran.length} tests of ${testFile} left no tape to tell their story: ${untold.slice(0, 3).join(', ')}${untold.length > 3 ? ', …' : ''}\n`);
}
