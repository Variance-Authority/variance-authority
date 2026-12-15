// A command whose run on new text starts as slowly as a cold one on a loaded machine: served the source as the
// checkout holds it, it runs the rest of its arguments and notes how long that took; served any other text, it first
// waits six times the slowest run it noted, and two seconds more, so a deadline of five times that run has passed.
// Usage: node cold-start.mjs <file to note runs in> <source> <sha-256 of the source as the checkout holds it> <command...>
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';

const [noted, source, digest, program, ...args] = process.argv.slice(2);
// Read through the served files, as every process the run starts reads them.
const unchanged = createHash('sha256').update(readFileSync(source)).digest('hex') === digest;
if (!unchanged) {
  const slowest = existsSync(noted) ? Math.max(0, ...readFileSync(noted, 'utf8').split('\n').filter(Boolean).map(Number)) : 0;
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 6 * slowest + 2_000);
}
const begun = performance.now();
const { status } = spawnSync(program, args, { stdio: 'inherit' });
if (unchanged) appendFileSync(noted, `${Math.ceil(performance.now() - begun)}\n`);
process.exit(status ?? 1);
