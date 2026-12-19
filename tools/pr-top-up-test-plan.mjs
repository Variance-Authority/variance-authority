// Run the inline carry contract with Java 21+ and a TLA+ tools JAR.
// node tools/pr-top-up-test-plan.mjs java /path/to/tla2tools.jar
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const contract = new URL('../packages/cli/src/commands/carry-top-up.integration.test.ts', import.meta.url);
const policies = [
  ['retain-held', 'PreserveObservation NoMissedTest NoRepeatedTest MixedSelection'],
  ['drop-on-repin', 'NoRepeatedTest'],
  ['drop-on-repin', 'NoMissedTest'],
  ['trust-missing', 'NoMissedTest'],
  ['keep-old-ancestor', 'PreserveObservation'],
  ['drop-on-one-old-row', 'MixedSelection'],
];

const [java, jar] = process.argv.slice(2);
if (java === undefined || jar === undefined) throw new Error('Usage: node tools/pr-top-up-test-plan.mjs <java> <tla2tools.jar>');
const source = readFileSync(contract, 'utf8');
const model = source.match(/^export const TOP_UP_PLAN = String\.raw`([\s\S]+?)^`;$/m)?.[1];
if (model === undefined) throw new Error('The TopUp module is missing from the carry integration test.');
const work = mkdtempSync(join(tmpdir(), 'variance-pr-top-up-tla-'));
try {
  writeFileSync(join(work, 'TopUp.tla'), `${model}\n`);
  for (const [index, [policy, invariants]] of policies.entries()) {
    const retained = policy === 'retain-held';
    writeFileSync(join(work, 'TopUp.cfg'), `SPECIFICATION Spec\nCONSTANT Policy = "${policy}"\nINVARIANTS ${invariants}\n`);
    const result = spawnSync(java, ['-XX:+UseParallelGC', '-Xmx512m', '-cp', resolve(jar), 'tlc2.TLC', '-workers', '1', '-metadir', join(work, String(index)), 'TopUp.tla'], { cwd: work, encoding: 'utf8' });
    const expected = retained ? 'Model checking completed. No error has been found.' : `Invariant ${invariants} is violated.`;
    if (result.status !== (retained ? 0 : 12) || !result.stdout?.includes(expected)) {
      throw new Error(`${policy}: expected ${expected}\n${result.error ?? ''}\n${result.stdout ?? ''}${result.stderr ?? ''}`);
    }
    const states = retained ? result.stdout.match(/^\d+ states generated, .*$/m)?.[0] : undefined;
    console.log(`${policy}: ${states ?? expected}`);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
