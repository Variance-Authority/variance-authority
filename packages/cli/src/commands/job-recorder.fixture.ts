import { chmodSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { vi } from 'vitest';

/** A recorder that copies `FAKE_TRACE` to where it was told to write, then runs the command. */
const RECORDER = `#!/bin/sh
out=
while [ $# -gt 0 ]; do
  case "$1" in
    -o) out=$2; shift 2 ;;
    --) shift; break ;;
    *) shift ;;
  esac
done
cp "$FAKE_TRACE" "$out"
exec "$@"
`;

/** Put `script` on the PATH as `strace`, until the test unstubs it. */
export function recorder(script: string): void {
  const bin = mkdtempSync(join(tmpdir(), 'va-job-bin-'));
  writeFileSync(join(bin, 'strace'), script);
  chmodSync(join(bin, 'strace'), 0o755);
  vi.stubEnv('PATH', `${bin}${delimiter}${process.env.PATH ?? ''}`);
}

/** The next command is recorded as having made the calls of `lines`. */
export function traced(...lines: string[]): void {
  const trace = join(mkdtempSync(join(tmpdir(), 'va-job-trace-')), 'trace');
  writeFileSync(trace, `${lines.join('\n')}\n`);
  vi.stubEnv('FAKE_TRACE', trace);
  recorder(RECORDER);
}
