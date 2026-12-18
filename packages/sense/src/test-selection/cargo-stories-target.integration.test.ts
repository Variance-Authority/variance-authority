import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

// The source's `.cts` modules load only as built.
const { hostOnly, tapeFlags } = (await import('../../dist/test-selection/cargo-stories.js')) as typeof import('./cargo-stories.js');

// A compiler that says its version and host, writes the object it is asked for, and keeps each call's arguments.
const fake = `#!/bin/sh
if [ "$1" = "-vV" ]; then printf 'rustc 1.0.0\\nhost: aarch64-apple-darwin\\n'; exit 0; fi
echo "$@" >> "$(dirname "$0")/calls"
while [ $# -gt 0 ]; do if [ "$1" = "-o" ]; then : > "$2"; fi; shift; done
`;

describe.skipIf(process.platform === 'win32')('a taped Cargo build', () => {
  let directory: string;
  let rustc: string | undefined;
  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'variance-tape-'));
    writeFileSync(join(directory, 'rustc'), fake);
    chmodSync(join(directory, 'rustc'), 0o755);
    rustc = process.env['RUSTC'];
    process.env['RUSTC'] = join(directory, 'rustc');
  });
  afterEach(() => {
    if (rustc === undefined) delete process.env['RUSTC'];
    else process.env['RUSTC'] = rustc;
  });

  it('compiles its runtime for the host alone, once', () => {
    const tape = tapeFlags(join(directory, 'target'), directory);
    tapeFlags(join(directory, 'target'), directory);
    const calls = readFileSync(join(directory, 'calls'), 'utf8').trim().split('\n');
    expect(calls).toHaveLength(1);
    expect(calls[0]).not.toContain('--target');
    expect(tape.prelude).toBe(hostOnly('aarch64-apple-darwin'));
  });

  it('refuses a compile for another platform, however it is named, and runs one for the host or none', () => {
    const wrapper = join(directory, 'wrapper');
    writeFileSync(wrapper, `#!/bin/sh\n${hostOnly('aarch64-apple-darwin')}exec "$@"\n`, { mode: 0o755 });
    const run = (...args: string[]) => spawnSync(wrapper, ['true', '--crate-name', 'a', ...args], { encoding: 'utf8' });
    for (const foreign of [['--target', 'x86_64-unknown-linux-gnu'], ['--target=x86_64-unknown-linux-gnu']]) {
      const refused = run(...foreign);
      expect(refused.status).toBe(1);
      expect(refused.stderr).toContain('taped on the machine that runs it, aarch64-apple-darwin, and Cargo builds for x86_64-unknown-linux-gnu');
    }
    expect(run('--target', 'aarch64-apple-darwin').status).toBe(0);
    expect(run('--target=aarch64-apple-darwin').status).toBe(0);
    expect(run().status).toBe(0);
  });
});
