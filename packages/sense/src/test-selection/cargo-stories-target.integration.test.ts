import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

// The source's `.cts` modules load only as built.
const { tapeFlags } = (await import('../../dist/test-selection/cargo-stories.js')) as typeof import('./cargo-stories.js');

// A compiler that says its version, writes the object it is asked for, and keeps each call's arguments.
const fake = `#!/bin/sh
if [ "$1" = "-vV" ]; then echo "rustc 1.0.0"; exit 0; fi
echo "$@" >> "$(dirname "$0")/calls"
while [ $# -gt 0 ]; do if [ "$1" = "-o" ]; then : > "$2"; fi; shift; done
`;

describe.skipIf(process.platform === 'win32')('the tape runtime a Cargo build links', () => {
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

  it('is compiled for the target Cargo is given, apart from the host\'s', () => {
    const host = tapeFlags(join(directory, 'target'), directory, []);
    const crossed = tapeFlags(join(directory, 'target'), directory, ['--target', 'x86_64-unknown-linux-gnu']);
    const calls = readFileSync(join(directory, 'calls'), 'utf8').trim().split('\n');
    expect(calls).toHaveLength(2);
    expect(calls[0]).not.toContain('--target');
    expect(calls[1]).toContain('--target x86_64-unknown-linux-gnu');
    expect(crossed.at(-1)).not.toBe(host.at(-1));
  });
});
